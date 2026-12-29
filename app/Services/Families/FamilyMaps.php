<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyEvent;
use App\Models\FamilyMap;
use App\Models\FamilyMapMark;
use App\Models\FamilyMapMarkLog;
use App\Models\FamilyMember;
use App\Models\Message;
use App\Models\User;
use App\Services\ImageStorage;
use App\Services\Messenger;
use App\Services\Moderation\ContentFilter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Мапа сім’ї: своя картинка мапи сервера й мітки — збір, майно, територія, робота, небезпека.
 * Мапи додає керівництво (map.manage), мітки ставлять ранги з map.marks; чужу мітку змінює лише керівництво.
 */
class FamilyMaps
{
    public function __construct(
        private readonly FamilyGate $gate,
        private readonly FamilyAudit $audit,
        private readonly ImageStorage $images,
    ) {}

    /** @return list<array<string, mixed>> */
    public function list(Family $family, FamilyMember $viewer): array
    {
        $manage = $this->gate->can($viewer, $family, 'map.manage');
        $maps = FamilyMap::query()->where('family_id', $family->id)->oldest('id')
            ->with(['marks' => fn ($q) => $q->oldest('id'), 'marks.member', 'marks.logs' => fn ($q) => $q->latest('id'), 'marks.logs.member',
                'marks.events' => fn ($q) => $q->where('status', FamilyEvent::STATUS_PLANNED)->orderBy('starts_at')])->get();

        return array_values($maps->map(fn (FamilyMap $map) => [
            'id' => $map->id,
            'name' => $map->name,
            'image' => "/f/{$family->slug}/map/{$map->id}/image?v=".substr(md5($map->image_path), 0, 8),
            'width' => $map->width,
            'height' => $map->height,
            'marks' => array_values($map->marks->whereNull('removed_at')->map(fn (FamilyMapMark $m) => $this->mark($m, $viewer, $manage))->all()),
            // Прибрані мітки бачить керівництво: повернути можна одним натисканням.
            'removed' => $manage ? array_values($map->marks->whereNotNull('removed_at')->sortByDesc('removed_at')->take(20)->map(fn (FamilyMapMark $m) => $this->mark($m, $viewer, true))->all()) : [],
        ])->all());
    }

    /**
     * Для лобі: найсвіжіша чужа мітка за добу.
     *
     * @return list<array{id: int, kind: string, kind_label: string, title: string, family: string, author: string|null, href: string}>
     */
    public function freshFor(User $user): array
    {
        $member = FamilyMember::query()->with('family')->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->first();
        $family = $member?->family;
        if ($member === null || $family === null) {
            return [];
        }

        return array_values(FamilyMapMark::query()->with('member')->whereNull('removed_at')->where('created_at', '>=', now()->subDay())
            ->where(fn ($q) => $q->whereNull('member_id')->orWhere('member_id', '!=', $member->id))
            ->whereHas('map', fn ($q) => $q->where('family_id', $family->id))->latest('id')->limit(1)->get()
            ->map(fn (FamilyMapMark $m) => ['id' => $m->id, 'kind' => $m->kind, 'kind_label' => FamilyMapMark::KINDS[$m->kind], 'title' => $m->title,
                'family' => $family->name, 'author' => $m->member?->displayName(), 'href' => self::href($family, $m)])->all());
    }

    public function addMap(Family $family, FamilyMember $member, string $name, UploadedFile $image): FamilyMap
    {
        abort_if(FamilyMap::query()->where('family_id', $family->id)->count() >= FamilyMap::MAX, 422, 'Мап може бути не більше '.FamilyMap::MAX.'.');
        $name = $this->clean($member, $name);
        $map = FamilyMap::query()->create(['family_id' => $family->id, 'name' => $name, 'created_by' => $member->id, ...$this->store($image)]);
        $this->audit->log($family, 'MAP_CREATE', $member, null, ['map' => $map->name]);

        return $map;
    }

    /** Нова картинка — ті самі мітки: вони записані частками, а не точками. */
    public function updateMap(Family $family, FamilyMember $member, FamilyMap $map, string $name, ?UploadedFile $image): void
    {
        $old = $image === null ? null : $map->image_path;
        $map->update(['name' => $this->clean($member, $name), ...($image === null ? [] : $this->store($image))]);
        if ($old !== null) {
            Storage::disk('local')->delete($old);
        }
        $this->audit->log($family, 'MAP_UPDATE', $member, null, ['map' => $map->name]);
    }

    public function removeMap(Family $family, FamilyMember $member, FamilyMap $map): void
    {
        $map->delete();
        Storage::disk('local')->delete($map->image_path);
        $this->audit->log($family, 'MAP_DELETE', $member, null, ['map' => $map->name]);
    }

    /** @param  array{kind: string, title: string, note?: string|null, x: float|int|string, y: float|int|string}  $data */
    public function addMark(FamilyMember $member, FamilyMap $map, array $data): FamilyMapMark
    {
        abort_if($map->marks()->whereNull('removed_at')->count() >= FamilyMapMark::MAX, 422, 'Міток забагато — приберіть непотрібні.');

        return DB::transaction(function () use ($member, $map, $data) {
            $mark = $map->marks()->create(['member_id' => $member->id, ...$this->fields($member, $data)]);
            $this->log($mark, $member, 'create');

            return $mark;
        });
    }

    /** @param  array{kind: string, title: string, note?: string|null, x: float|int|string, y: float|int|string}  $data */
    public function updateMark(Family $family, FamilyMember $member, FamilyMapMark $mark, array $data): void
    {
        $this->ensureOwn($family, $member, $mark);
        $before = $mark->title;
        $mark->fill($this->fields($member, $data));
        $moved = $mark->isDirty(['x', 'y']);
        $edited = $mark->isDirty(['kind', 'title', 'note']);
        DB::transaction(function () use ($mark, $member, $moved, $edited, $before) {
            $mark->save();
            if ($moved) {
                $this->log($mark, $member, 'move');
            }
            if ($edited) {
                $this->log($mark, $member, 'update', $before !== $mark->title ? $before.' → '.$mark->title : null);
            }
        });
    }

    public function removeMark(Family $family, FamilyMember $member, FamilyMapMark $mark): void
    {
        $this->ensureOwn($family, $member, $mark);
        if ($mark->removed_at !== null) {
            return;
        }
        DB::transaction(function () use ($family, $member, $mark) {
            $mark->update(['removed_at' => now()]);
            FamilyEvent::query()->where('map_mark_id', $mark->id)->update(['map_mark_id' => null]);
            $this->log($mark, $member, 'remove');
            $this->audit->log($family, 'MAP_MARK_DELETE', $member, null, ['map' => $mark->map->name, 'mark' => $mark->title]);
        });
    }

    public function restoreMark(Family $family, FamilyMember $member, FamilyMapMark $mark): void
    {
        $this->gate->authorize($member, $family, 'map.manage');
        if ($mark->removed_at !== null) {
            $mark->update(['removed_at' => null]);
            $this->log($mark, $member, 'restore');
        }
    }

    /** Місце події: null — відкріпити. */
    public function pinToEvent(Family $family, FamilyMember $member, FamilyEvent $event, ?FamilyMapMark $mark): void
    {
        $this->gate->authorize($member, $family, 'events.manage');
        abort_if($mark?->removed_at !== null, 422, 'Цю мітку прибрали з мапи.');
        $event->forceFill(['map_mark_id' => $mark?->id])->save();
        if ($mark !== null) {
            $this->log($mark, $member, 'event', $event->title);
        }
    }

    /** Мітка в чат сім’ї — від імені того, хто надсилає. */
    public function toChat(Family $family, FamilyMember $member, FamilyMapMark $mark): Message
    {
        abort_if($mark->removed_at !== null, 422, 'Цю мітку прибрали з мапи.');
        $conversation = app(FamilyChat::class)->ensure($family);
        abort_if($conversation === null || $member->user === null, 422, 'Чат сім’ї зараз недоступний.');
        app(ContentFilter::class)->ensureCanPost($member->user);

        return app(Messenger::class)->send($conversation, $member->user, $mark->note, card: [
            'kind' => 'family', 'id' => $family->id, 'title' => '📍 '.$mark->title,
            'hint' => FamilyMapMark::KINDS[$mark->kind].' · '.$mark->map->name, 'href' => self::href($family, $mark), 'image' => $family->logo_url,
        ]);
    }

    public static function href(Family $family, FamilyMapMark $mark): string
    {
        return "/f/{$family->slug}/map?mark={$mark->id}";
    }

    /** @return array<string, mixed> */
    private function mark(FamilyMapMark $mark, FamilyMember $viewer, bool $manage): array
    {
        return [
            'id' => $mark->id,
            'kind' => $mark->kind,
            'title' => $mark->title,
            'note' => $mark->note,
            'x' => $mark->x,
            'y' => $mark->y,
            'author' => $mark->member?->displayName(),
            'can_edit' => $manage || $mark->member_id === $viewer->id,
            'events' => array_values($mark->events->map(fn (FamilyEvent $e) => ['id' => $e->id, 'title' => $e->title, 'starts_at' => $e->starts_at->toIso8601String()])->all()),
            'history' => array_values($mark->logs->take(10)->map(fn (FamilyMapMarkLog $l) => [
                'label' => FamilyMapMarkLog::ACTIONS[$l->action] ?? $l->action,
                'who' => $l->member?->displayName(),
                'note' => $l->note,
                'at' => $l->created_at?->toIso8601String(),
            ])->all()),
        ];
    }

    /**
     * @param  array{kind: string, title: string, note?: string|null, x: float|int|string, y: float|int|string}  $data
     * @return array{kind: string, title: string, note: string|null, x: float, y: float}
     */
    private function fields(FamilyMember $member, array $data): array
    {
        return [
            'kind' => $data['kind'],
            'title' => $this->clean($member, $data['title']),
            'note' => filled($data['note'] ?? null) ? $this->clean($member, (string) $data['note']) : null,
            'x' => round((float) $data['x'], 5),
            'y' => round((float) $data['y'], 5),
        ];
    }

    private function ensureOwn(Family $family, FamilyMember $member, FamilyMapMark $mark): void
    {
        abort_unless($mark->member_id === $member->id || $this->gate->can($member, $family, 'map.manage'), 403, 'Чужу мітку може змінити лише керівництво.');
    }

    private function clean(FamilyMember $member, string $text): string
    {
        $filter = app(ContentFilter::class);
        if ($member->user !== null) {
            $filter->ensureCanPost($member->user);
        }

        return (string) $filter->clean(trim($text));
    }

    /** @return array{image_path: string, width: int, height: int} */
    private function store(UploadedFile $image): array
    {
        $saved = $this->images->storePrivate($image, 'family-maps', 3000);

        return ['image_path' => $saved['path'], 'width' => $saved['width'], 'height' => $saved['height']];
    }

    private function log(FamilyMapMark $mark, FamilyMember $member, string $action, ?string $note = null): void
    {
        FamilyMapMarkLog::query()->create(['mark_id' => $mark->id, 'member_id' => $member->id, 'action' => $action, 'note' => $note === null ? null : mb_substr($note, 0, 200), 'created_at' => now()]);
    }
}
