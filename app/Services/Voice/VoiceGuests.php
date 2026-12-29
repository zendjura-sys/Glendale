<?php

namespace App\Services\Voice;

use App\Events\VoiceRoomsChanged;
use App\Models\Community;
use App\Models\User;
use App\Models\VoiceGuest;
use App\Models\VoiceGuestLink;
use App\Models\VoiceParticipant;
use App\Models\VoiceRoom;
use App\Services\Antispam\IpBans;
use App\Support\Plugins\Plugins;
use App\Support\TeenMode;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Гість у голосовій (T118): людина без акаунта говорить у кімнаті за посиланням на дві години.
 *
 * Гість лише говорить і слухає: без чату, профілів, інших кімнат, камери й показу екрана. Посилання дає той, хто
 * керує кімнатою; у сім’ї — з правом «Голосові кімнати». Поруч із підлітком гостей немає, і самих у кімнаті теж.
 */
class VoiceGuests
{
    public const PLUGIN = 'voice_guests';

    public const HOURS = 2;

    public const MAX = 3;

    /** Токен лише для під’єднання: далі з’єднання тримає сервер голосу. */
    private const TOKEN_SECONDS = 120;

    public function __construct(
        private readonly VoiceRooms $rooms,
        private readonly LiveKit $livekit,
        private readonly IpBans $bans,
        private readonly Plugins $plugins,
    ) {}

    /** Чи може ця людина кликати гостей у кімнату. */
    public function canInvite(?User $user, VoiceRoom $room): bool
    {
        return $user !== null && $user->banned_at === null && ! TeenMode::on($user)
            && $this->plugins->on(self::PLUGIN) && $this->rooms->canManage($user, $this->rooms->ownerOf($room));
    }

    /** Чинне посилання кімнати або нове. */
    public function open(VoiceRoom $room, User $by): VoiceGuestLink
    {
        $link = VoiceGuestLink::query()->where('voice_room_id', $room->id)->open()->latest('id')->first();
        if ($link === null) {
            $link = VoiceGuestLink::query()->create([
                'voice_room_id' => $room->id, 'user_id' => $by->id, 'token' => Str::random(40), 'expires_at' => now()->addHours(self::HOURS),
            ]);
            Log::info('voice: guest link opened', ['room' => $room->id, 'by' => $by->id]);
            $this->changed($room);
        }

        return $link;
    }

    /** Закрити посилання: нові не зайдуть, а ті, хто в кімнаті, виходять. */
    public function close(VoiceRoom $room, ?User $by): void
    {
        VoiceGuestLink::query()->where('voice_room_id', $room->id)->whereNull('closed_at')->update(['closed_at' => now()]);
        $this->removeAll($room);
        Log::info('voice: guest link closed', ['room' => $room->id, 'by' => $by?->id]);
        $this->changed($room);
    }

    public function kick(VoiceRoom $room, VoiceGuest $guest, User $by): void
    {
        $guest->update(['kicked_at' => now(), 'left_at' => now()]);
        $this->livekit->removeParticipant($room->livekitName(), $guest->identity());
        Log::info('voice: guest removed', ['room' => $room->id, 'guest' => $guest->id, 'by' => $by->id]);
        $this->changed($room);
    }

    /** Чому зайти не можна; null — можна. Текст бачить гість. */
    public function refusal(?VoiceGuestLink $link, Request $request): ?string
    {
        if ($link === null || ! $link->isOpen() || ! $this->plugins->on(self::PLUGIN)) {
            return 'Посилання вже не діє. Попросіть господаря кімнати надіслати нове.';
        }
        $room = $link->room;
        $host = $link->host;
        // Господар утратив право керувати (вийшов зі спільноти, понизили, заблокували) — посилання теж утрачає силу.
        if (! $room instanceof VoiceRoom || ! $host instanceof User || ! $this->canInvite($host, $room)) {
            return 'Посилання вже не діє. Попросіть господаря кімнати надіслати нове.';
        }
        $owner = $this->rooms->ownerOf($room);
        $ip = (string) $request->ip();
        $kicked = VoiceGuest::query()->where('voice_room_id', $room->id)->whereNotNull('kicked_at')
            ->where(fn ($q) => $q->where('ip_hash', IpBans::hash($ip))->orWhere('browser', $this->browser($request)))->exists();
        if ($kicked || $request->user()?->banned_at !== null || $this->bans->banned($ip, $owner instanceof Community ? $owner->id : null) !== null) {
            return 'Господар кімнати закрив для вас вхід.';
        }
        $people = VoiceParticipant::query()->with('user')->where('voice_room_id', $room->id)->get();
        if ($people->isEmpty()) {
            return 'У кімнаті поки нікого немає. Зачекайте, доки господар зайде.';
        }
        if ($people->contains(fn (VoiceParticipant $p) => $p->user !== null && TeenMode::on($p->user))) {
            return 'Зараз гостям сюди не можна.';
        }
        if (VoiceGuest::query()->where('voice_room_id', $room->id)->here()->count() >= self::MAX) {
            return 'У кімнаті вже троє гостей. Спробуйте трохи пізніше.';
        }

        return $this->livekit->configured() ? null : 'Голосові кімнати ще не налаштовані адміністратором.';
    }

    /** @return array{url: string, token: string, room: string, identity: string} */
    public function join(VoiceGuestLink $link, string $name, Request $request): array
    {
        $guest = DB::transaction(function () use ($link, $name, $request) {
            // Рядок посилання — замок: четвертий гість не проскочить одночасно з третім.
            $locked = VoiceGuestLink::query()->with(['room', 'host'])->whereKey($link->id)->lockForUpdate()->first();
            $refusal = $this->refusal($locked, $request);
            abort_if($refusal !== null, 403, (string) $refusal);

            return VoiceGuest::query()->create([
                'voice_guest_link_id' => $link->id,
                'voice_room_id' => $link->voice_room_id,
                'name' => $name,
                'ip_hash' => IpBans::hash((string) $request->ip()),
                'browser' => $this->browser($request),
            ]);
        });
        $room = VoiceRoom::query()->findOrFail($link->voice_room_id);

        return [
            'url' => (string) $this->livekit->url(),
            // «(гість)» у самому імені: так його бачать і старі версії застосунку й ПК.
            'token' => $this->livekit->token($guest->identity(), $name.' (гість)', $room->livekitName(), [
                'canPublish' => ! $room->is_stage,
                'canPublishSources' => $room->is_stage ? [] : LiveKit::VOICE_SOURCES,
                'canPublishData' => false,
            ], null, self::TOKEN_SECONDS),
            'room' => $room->livekitName(),
            'identity' => $guest->identity(),
        ];
    }

    /**
     * Гості й посилання для списку кімнат.
     *
     * @return array{guests: list<array{id: int, name: string}>, guest_link: array{url: string, expires_at: string}|null, can_invite: bool}
     */
    public function state(VoiceRoom $room, ?User $viewer, bool $visible): array
    {
        if (! $this->plugins->on(self::PLUGIN)) {
            return ['guests' => [], 'guest_link' => null, 'can_invite' => false];
        }
        $can = $this->canInvite($viewer, $room);
        $link = $can ? VoiceGuestLink::query()->where('voice_room_id', $room->id)->open()->latest('id')->first() : null;
        $guests = ! $visible ? [] : array_values(VoiceGuest::query()->where('voice_room_id', $room->id)->here()->whereNotNull('joined_at')->orderBy('id')->get()
            ->map(fn (VoiceGuest $g) => ['id' => $g->id, 'name' => $g->name])->all());

        return [
            'guests' => $guests,
            'guest_link' => $link ? ['url' => self::url($link), 'expires_at' => $link->expires_at->toIso8601String()] : null,
            'can_invite' => $can,
        ];
    }

    public static function url(VoiceGuestLink $link): string
    {
        return url('/voice-guest/'.$link->token);
    }

    /** Подія LiveKit про гостя. */
    public function webhook(VoiceRoom $room, string $event, int $guestId): void
    {
        $guest = VoiceGuest::query()->with('link')->where('voice_room_id', $room->id)->find($guestId);
        if ($event === 'participant_joined') {
            // Прибраний або з чужим чи старим доступом: сервер голосу міг оновити йому токен.
            if ($guest === null || $guest->kicked_at !== null || $guest->link?->isOpen() !== true || ! $this->plugins->on(self::PLUGIN)) {
                $this->livekit->removeParticipant($room->livekitName(), 'g'.$guestId);

                return;
            }
            $guest->update(['joined_at' => now(), 'left_at' => null]);
            // Поки гість під’єднувався, у кімнаті міг з’явитися підліток або всі могли вийти.
            $this->settle($room);
        } elseif ($event === 'participant_left') {
            $guest?->update(['left_at' => now()]);
        }
    }

    /** Після входу чи виходу учасника: гості не лишаються самі й не лишаються з підлітком. */
    public function settle(VoiceRoom $room): void
    {
        if (! VoiceGuest::query()->where('voice_room_id', $room->id)->here()->exists()) {
            return;
        }
        $people = VoiceParticipant::query()->with('user')->where('voice_room_id', $room->id)->get();
        if ($people->isEmpty() || $people->contains(fn (VoiceParticipant $p) => $p->user !== null && TeenMode::on($p->user))) {
            $this->removeAll($room);
        }
    }

    /** «Сцена»: гості слухають, поки її не вимкнуть. */
    public function setStage(VoiceRoom $room, bool $stage): void
    {
        foreach (VoiceGuest::query()->where('voice_room_id', $room->id)->here()->get() as $guest) {
            $this->livekit->setCanPublish($room->livekitName(), $guest->identity(), ! $stage, LiveKit::VOICE_SOURCES);
        }
    }

    /** Щохвилини: дві години минули, посилання закрито чи плагін вимкнено — гості виходять. Записи старші за тиждень зникають. */
    public function sweep(): int
    {
        $removed = 0;
        $on = $this->plugins->on(self::PLUGIN);
        foreach (VoiceGuest::query()->with('link.room')->whereNull('left_at')->whereNotNull('joined_at')->get() as $guest) {
            $room = $guest->link?->room;
            if ($room instanceof VoiceRoom && (! $on || $guest->link->isOpen() !== true)) {
                $this->livekit->removeParticipant($room->livekitName(), $guest->identity());
                $guest->update(['left_at' => now()]);
                $this->changed($room);
                $removed++;
            }
        }
        VoiceGuestLink::query()->where('expires_at', '<', now()->subWeek())->delete();

        return $removed;
    }

    private function removeAll(VoiceRoom $room): void
    {
        foreach (VoiceGuest::query()->where('voice_room_id', $room->id)->whereNull('left_at')->get() as $guest) {
            $this->livekit->removeParticipant($room->livekitName(), $guest->identity());
            $guest->update(['left_at' => now()]);
        }
    }

    private function browser(Request $request): string
    {
        return hash('sha256', 'voice-guest|'.($request->hasSession() ? $request->session()->getId() : Str::random(20)));
    }

    private function changed(VoiceRoom $room): void
    {
        rescue(fn () => broadcast(new VoiceRoomsChanged($room->owner_type, $room->owner_id)), report: false);
    }
}
