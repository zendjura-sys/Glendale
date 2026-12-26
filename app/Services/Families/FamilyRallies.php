<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyMap;
use App\Models\FamilyMapMark;
use App\Models\FamilyMember;
use App\Models\FamilyRally;
use App\Models\User;
use App\Models\VoiceParticipant;
use App\Services\Leadership\Absences;
use App\Services\Moderation\ContentFilter;
use App\Services\Pc\GameFocus;
use App\Support\NotifyPrefs;
use App\Support\Plugins\Plugins;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Relations\Pivot;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Терміновий збір: ранг з правом rally.call називає місце, і ті, хто зараз у грі чи в голосовій, одразу знають,
 * куди їхати. Решту не будимо: вони побачать збір, лише якщо самі відкриють сім’ю чи її чат.
 */
class FamilyRallies
{
    public const PERMISSION = 'rally.call';

    public function __construct(
        private readonly FamilyGate $gate,
        private readonly FamilyAudit $audit,
        private readonly FamilyNotifier $notifier,
        private readonly GameFocus $focus,
    ) {}

    public static function on(): bool
    {
        return app(Plugins::class)->on('family_rally');
    }

    public function active(Family $family): ?FamilyRally
    {
        return FamilyRally::query()->with(['member.user', 'mark', 'replies.user'])
            ->where('family_id', $family->id)->where('expires_at', '>', now())->latest('id')->first();
    }

    /**
     * @return array{rally: array<string, mixed>|null, can_call: bool, wait_until: string|null, places: list<array{id: int, title: string}>}
     */
    public function state(Family $family, FamilyMember $viewer): array
    {
        $can = $this->gate->can($viewer, $family, self::PERMISSION) && ! $family->isSuspended();
        $rally = $this->active($family);
        if ($rally !== null) {
            $rally->setRelation('family', $family);
        }

        return [
            'rally' => $rally === null ? null : $this->present($rally, $viewer),
            'can_call' => $can,
            'wait_until' => $can ? $this->waitUntil($family)?->toIso8601String() : null,
            'places' => $can && $rally === null ? $this->places($family) : [],
        ];
    }

    /** @param  array{place?: string|null, note?: string|null, mark?: int|string|null}  $data */
    public function call(Family $family, FamilyMember $member, array $data): int
    {
        $this->gate->authorize($member, $family, self::PERMISSION);
        abort_if($member->user === null, 403);
        app(ContentFilter::class)->ensureCanPost($member->user);
        $mark = isset($data['mark'])
            ? FamilyMapMark::query()->whereNull('removed_at')->whereHas('map', fn ($q) => $q->where('family_id', $family->id))->find((int) $data['mark'])
            : null;
        abort_if(isset($data['mark']) && $mark === null, 422, 'Цю мітку прибрали з мапи.');
        $place = trim((string) ($data['place'] ?? '')) ?: ($mark->title ?? '');
        abort_if($place === '', 422, 'Напишіть, куди їхати.');
        $note = trim((string) ($data['note'] ?? ''));

        // Двоє натиснули разом — збір один: рядок сім’ї тримає чергу.
        $rally = DB::transaction(function () use ($family, $member, $mark, $place, $note) {
            Family::query()->whereKey($family->id)->lockForUpdate()->first();
            abort_if($this->active($family) !== null, 422, 'Збір уже триває — натисніть «Їду».');
            $wait = $this->waitUntil($family);
            abort_if($wait !== null, 422, 'Щойно був збір. Новий можна буде за кілька хвилин.');
            $rally = FamilyRally::query()->create([
                'family_id' => $family->id, 'member_id' => $member->id, 'mark_id' => $mark?->id,
                'place' => mb_substr($this->clean($place), 0, 60),
                'note' => $note === '' ? null : mb_substr($this->clean($note), 0, 160),
                'expires_at' => now()->addMinutes(FamilyRally::MINUTES),
            ]);
            $rally->replies()->attach($member->id, ['going' => true]);

            return $rally;
        });

        $members = $this->audience($family, $member);
        $this->audit->log($family, 'RALLY_CALL', $member, null, ['place' => $rally->place, 'called' => $members->count()]);
        $text = "{$member->displayName()} кличе на терміновий збір: {$rally->place}".($rally->note !== null ? " — {$rally->note}" : '');
        $this->notifier->members($members, $family, 'rally', $text, self::href($family, $rally), ['rally_id' => $rally->id]);
        $this->notifier->refresh($family, 'rally');

        return $members->count();
    }

    public function reply(Family $family, FamilyMember $member, FamilyRally $rally, bool $going): void
    {
        abort_if($rally->expires_at->isPast(), 422, 'Цей збір уже закрито.');
        $rally->replies()->syncWithoutDetaching([$member->id => ['going' => $going]]);
        $this->notifier->refresh($family, 'rally');
    }

    /** Закрити раніше може той, хто покликав, і керівництво мапи. */
    public function close(Family $family, FamilyMember $member, FamilyRally $rally): void
    {
        abort_unless($this->canClose($family, $member, $rally), 403, 'Недостатньо прав у сім’ї для цієї дії.');
        if ($rally->expires_at->isPast()) {
            return;
        }
        $rally->update(['expires_at' => now()]);
        $this->audit->log($family, 'RALLY_CLOSE', $member, null, ['place' => $rally->place, 'going' => $rally->replies()->wherePivot('going', true)->count()]);
        $this->notifier->refresh($family, 'rally');
    }

    /**
     * Кого кличемо: у грі або в голосовій. Не чіпаємо тих, у кого тихі години, відпустка чи «Не турбувати».
     *
     * @return Collection<int, FamilyMember>
     */
    public function audience(Family $family, FamilyMember $author): Collection
    {
        $members = $family->activeMembers()->with('user')->whereKeyNot($author->id)->get()->filter(fn (FamilyMember $m) => $m->user !== null);
        $voice = array_flip(VoiceParticipant::query()->whereIn('user_id', $members->pluck('user_id'))->pluck('user_id')->all());
        $away = array_flip(app(Absences::class)->awayIds($family));

        return $members->filter(function (FamilyMember $m) use ($voice, $away) {
            /** @var User $user */
            $user = $m->user;

            return (isset($voice[$user->id]) || $this->playing($user))
                && ! isset($away[$user->id])
                && $user->pref('presence') !== 'dnd'
                && ! $user->inQuietHours()
                && NotifyPrefs::allowsKind($user, 'family_rally');
        })->values();
    }

    /**
     * Збори сімей людини, на які вона ще не відповіла: для лобі й показу поверх гри.
     *
     * @return list<array<string, mixed>>
     */
    public function nowFor(User $user): array
    {
        $members = FamilyMember::query()->with('family')->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->get()->keyBy('family_id');
        if ($members->isEmpty()) {
            return [];
        }

        return array_values(FamilyRally::query()->with(['family', 'member.user', 'mark', 'replies.user'])
            ->whereIn('family_id', $members->keys())->where('expires_at', '>', now())->latest('id')->get()
            ->map(fn (FamilyRally $r) => $this->present($r, $members[$r->family_id]))
            ->filter(fn (array $r) => $r['my'] !== 'cant')->all());
    }

    public static function href(Family $family, FamilyRally $rally): string
    {
        return $rally->mark_id !== null && app(Plugins::class)->on('family_map')
            ? "/f/{$family->slug}/map?mark={$rally->mark_id}" : "/f/{$family->slug}";
    }

    /** @return array<string, mixed> */
    private function present(FamilyRally $rally, FamilyMember $viewer): array
    {
        $family = $rally->family;
        $mine = $rally->replies->firstWhere('id', $viewer->id);
        [$going, $cant] = $rally->replies->partition($this->going(...));

        return [
            'id' => $rally->id,
            'place' => $rally->place,
            'note' => $rally->note,
            'family' => ['id' => $family->id, 'slug' => $family->slug, 'name' => $family->name, 'tag' => $family->tag],
            'author' => $rally->member->displayName(),
            'href' => self::href($family, $rally),
            'on_map' => $rally->mark_id !== null && app(Plugins::class)->on('family_map'),
            'created_at' => $rally->created_at->toIso8601String(),
            'expires_at' => $rally->expires_at->toIso8601String(),
            'my' => $mine === null ? null : ($this->going($mine) ? 'going' : 'cant'),
            'own' => $rally->member_id === $viewer->id,
            'can_close' => $this->canClose($family, $viewer, $rally),
            'going' => array_values($going->map(fn (FamilyMember $m) => ['id' => $m->id, 'name' => $m->displayName(), 'avatar_url' => $m->user?->avatar_url])->all()),
            'cant' => $cant->count(),
        ];
    }

    private function going(FamilyMember $member): bool
    {
        $pivot = $member->getRelation('pivot');

        return $pivot instanceof Pivot && (bool) $pivot->getAttribute('going');
    }

    private function canClose(Family $family, FamilyMember $member, FamilyRally $rally): bool
    {
        return $rally->member_id === $member->id || $this->gate->can($member, $family, 'map.manage');
    }

    private function playing(User $user): bool
    {
        return $this->focus->active($user) || ($user->playing_kind !== null && $user->playing_until?->isFuture() === true);
    }

    private function waitUntil(Family $family): ?CarbonInterface
    {
        $last = FamilyRally::query()->where('family_id', $family->id)->latest('id')->value('created_at');
        $until = $last?->copy()->addMinutes(FamilyRally::PAUSE_MINUTES);

        return $until?->isFuture() ? $until : null;
    }

    /**
     * Місця з мапи, щоб не друкувати в бою: найсвіжіші мітки.
     *
     * @return list<array{id: int, title: string}>
     */
    private function places(Family $family): array
    {
        if (! app(Plugins::class)->on('family_map')) {
            return [];
        }

        return array_values(FamilyMapMark::query()->whereNull('removed_at')
            ->whereIn('map_id', FamilyMap::query()->where('family_id', $family->id)->select('id'))
            ->latest('updated_at')->limit(8)->get(['id', 'title'])
            ->map(fn (FamilyMapMark $m) => ['id' => $m->id, 'title' => $m->title])->all());
    }

    private function clean(string $text): string
    {
        return (string) app(ContentFilter::class)->clean($text);
    }
}
