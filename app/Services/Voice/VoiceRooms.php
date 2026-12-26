<?php

namespace App\Services\Voice;

use App\Events\VoiceRoomsChanged;
use App\Models\Clan;
use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\PartyPost;
use App\Models\User;
use App\Models\VoiceParticipant;
use App\Models\VoiceRoom;
use App\Models\VoiceRoomTemplate;
use App\Services\Clans\ClanService;
use App\Services\Communities\CommunityChannels;
use App\Services\Families\FamilyGate;
use App\Services\Plus\Plus;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Голосові кімнати сімей і спільнот: хто може зайти й керувати, список із присутніми, вхід через LiveKit.
 * Права сім’ї — з матриці рангів (voice.manage), спільноти — керівні ролі; адміністратор сайту може все.
 * Кімнати з шаблонів адмінки з’являються в кожній сім’ї; хто може зайти — ранги кімнати (права сім’ї).
 */
class VoiceRooms
{
    public function __construct(
        private readonly FamilyGate $gate,
        private readonly LiveKit $livekit,
        private readonly ClanService $clans,
        private readonly JoinSounds $joinSounds,
    ) {}

    public function owner(string $type, int $id): Family|Community|Clan|GtaServer|PartyPost
    {
        return match ($type) {
            VoiceRoom::OWNER_FAMILY => Family::query()->findOrFail($id),
            VoiceRoom::OWNER_COMMUNITY => Community::query()->findOrFail($id),
            VoiceRoom::OWNER_CLAN => Clan::query()->findOrFail($id),
            VoiceRoom::OWNER_SERVER => GtaServer::query()->findOrFail($id),
            VoiceRoom::OWNER_PARTY => PartyPost::query()->findOrFail($id),
            default => abort(404),
        };
    }

    public function ownerOf(VoiceRoom $room): Family|Community|Clan|GtaServer|PartyPost
    {
        return $this->owner($room->owner_type, $room->owner_id);
    }

    public function canJoin(?User $user, Family|Community|Clan|GtaServer|PartyPost $owner): bool
    {
        if (! $user || $user->banned_at !== null) {
            return false;
        }

        return match (true) {
            $owner instanceof Family => $this->gate->member($owner, $user) !== null,
            $owner instanceof Clan => $owner->hasFeature('voice') && $this->clans->member($owner, $user) !== null,
            $owner instanceof GtaServer => $owner->status === GtaServer::STATUS_PUBLISHED || $user->isAdmin(),
            // Кімната паті — для автора й тих, хто приєднався, поки оголошення відкрите.
            $owner instanceof PartyPost => $owner->isOpen() && $owner->hasMember($user),
            default => (bool) $owner->membershipFor($user)?->isActive(),
        };
    }

    /** Чи може людина зайти саме в цю кімнату: у сім’ї — за рангами кімнати. */
    public function canEnter(?User $user, VoiceRoom $room, Family|Community|Clan|GtaServer|PartyPost|null $owner = null): bool
    {
        $owner ??= $this->ownerOf($room);
        if (! $this->canJoin($user, $owner)) {
            return false;
        }
        // Голосовий канал спільноти: приватний — лише для вибраних учасників і адміністраторів.
        if ($owner instanceof Community) {
            $channel = CommunityChannel::query()->with('community')->where('voice_room_id', $room->id)->first();

            return $channel === null || app(CommunityChannels::class)->canView($channel, $user);
        }
        if (! $owner instanceof Family) {
            return true;
        }
        $member = $this->gate->member($owner, $user);

        return $member !== null && ($member->user_id === $owner->owner_id || $room->allowsRank($member->rank));
    }

    public function canManage(?User $user, Family|Community|Clan|GtaServer|PartyPost $owner): bool
    {
        if (! $user) {
            return false;
        }
        if ($user->isAdmin()) {
            return true;
        }

        return match (true) {
            $owner instanceof Family => $this->gate->can($this->gate->member($owner, $user), $owner, 'voice.manage'),
            $owner instanceof Clan => $this->clans->can($this->clans->member($owner, $user), $owner, 'voice.manage'),
            $owner instanceof GtaServer => $this->leadsServer($owner, $user),
            $owner instanceof PartyPost => $owner->user_id === $user->id,
            default => (bool) $owner->membershipFor($user)?->isManager(),
        };
    }

    /**
     * Кімнати з присутніми; першого разу створює «Загальну». Закриті для людини кімнати
     * показуємо із замком і без списку присутніх (керівники бачать усіх).
     *
     * @return list<array<string, mixed>>
     */
    public function list(Family|Community|Clan|GtaServer|PartyPost $owner, ?User $viewer = null): array
    {
        [$type, $id] = $this->key($owner);
        if ($owner instanceof Family) {
            $this->syncTemplates($owner);
        }
        $rooms = VoiceRoom::query()->where('owner_type', $type)->where('owner_id', $id)
            ->orderBy('position')->orderBy('id')
            ->with(['participants' => fn ($q) => $q->orderBy('joined_at'), 'participants.user'])
            ->get();

        if ($rooms->isEmpty()) {
            VoiceRoom::query()->create(['owner_type' => $type, 'owner_id' => $id, 'name' => 'Загальна', 'position' => 0]);

            return $this->list($owner, $viewer);
        }
        $manager = $this->canManage($viewer, $owner);

        $userIds = [];
        foreach ($rooms as $room) {
            foreach ($room->participants as $participant) {
                $userIds[] = $participant->user_id;
            }
        }
        $names = $owner instanceof Family ? $this->familyNames($owner, $userIds) : [];
        $sounds = $this->joinSounds->reportable($userIds);

        $list = [];
        foreach ($rooms as $room) {
            $locked = ! $this->canEnter($viewer, $room, $owner);
            $people = [];
            foreach ($room->participants as $participant) {
                $user = $participant->user;
                if (! $user instanceof User) {
                    continue;
                }
                $leads = $this->canManage($user, $owner);
                $people[] = [
                    ...$user->toCard(),
                    'name' => $names[$user->id] ?? $user->name,
                    'muted' => $participant->muted,
                    // На сцені говорять спікери й керівники. Керівника не «повертають у слухачі».
                    'speaker' => ! $room->is_stage || $participant->speaker || $leads,
                    'manager' => $leads,
                    'hand' => $room->is_stage && $participant->hand_raised_at !== null,
                    'joined_at' => $participant->joined_at->toIso8601String(),
                    // Власний звук входу: на нього можна поскаржитися.
                    'join_sound_id' => $sounds[$user->id] ?? null,
                ];
            }
            $list[] = [
                'id' => $room->id,
                'name' => $room->name,
                'locked' => $locked,
                'system' => $room->template_id !== null,
                'ranks' => $room->ranks,
                'stage' => $room->is_stage,
                'quiet' => (bool) $room->is_quiet,
                'join_sounds' => ! $room->join_sounds_off,
                'count' => count($people),
                'participants' => $locked && ! $manager ? [] : $people,
                // Гості без акаунта — окремо: у них немає ні профілю, ні ніка.
                ...app(VoiceGuests::class)->state($room, $viewer, ! $locked || $manager),
            ];
        }

        return $list;
    }

    /**
     * Повний стан для сторінки: кімнати, чи налаштовано голос і що дозволено користувачу.
     *
     * @return array<string, mixed>
     */
    public function state(Family|Community|Clan|GtaServer|PartyPost $owner, ?User $user): array
    {
        [$type, $id] = $this->key($owner);

        return [
            'owner' => ['type' => $type, 'id' => $id],
            'enabled' => $this->livekit->configured(),
            'can_manage' => $this->canManage($user, $owner),
            'rooms' => $this->list($owner, $user),
        ];
    }

    public function create(Family|Community|Clan|GtaServer|PartyPost $owner, User $user, string $name): VoiceRoom
    {
        // Спершу стандартні кімнати («Загальна», шаблони адмінки), щоб нова не зайняла їхнє місце.
        $this->list($owner);
        [$type, $id] = $this->key($owner);
        $count = VoiceRoom::query()->where('owner_type', $type)->where('owner_id', $id)->count();
        // Сім'ї з GameCon+ можуть мати вдвічі більше кімнат.
        $max = $owner instanceof Family ? (int) app(Plus::class)->familyLimit($owner, 'family_voice_rooms') : VoiceRoom::MAX_ROOMS;
        if ($count >= $max) {
            throw ValidationException::withMessages(['name' => 'Не більше '.$max.' голосових кімнат.']);
        }

        $room = VoiceRoom::query()->create([
            'owner_type' => $type,
            'owner_id' => $id,
            'name' => $name,
            'position' => $count,
            'created_by' => $user->id,
        ]);
        $this->changed($owner);

        return $room;
    }

    public function rename(VoiceRoom $room, string $name): void
    {
        $room->update(['name' => $name]);
        $this->changed($this->ownerOf($room));
    }

    public function delete(VoiceRoom $room): void
    {
        $owner = $this->ownerOf($room);
        [$type, $id] = $this->key($owner);
        if ($room->template_id !== null) {
            throw ValidationException::withMessages(['room' => 'Цю кімнату додала адміністрація сайту — її можна лише перейменувати.']);
        }
        if (VoiceRoom::query()->where('owner_type', $type)->where('owner_id', $id)->count() <= 1) {
            throw ValidationException::withMessages(['room' => 'Остання кімната лишається — її можна лише перейменувати.']);
        }

        $this->livekit->deleteRoom($room->livekitName());
        $room->delete();
        $this->changed($owner);
    }

    /**
     * Кімнати сім’ї для матриці прав: ключ voice.room.{id} → ранги, яким відкрита.
     *
     * @return array{labels: array<string, string>, matrix: array<string, list<int>>}
     */
    public function familyAccess(Family $family): array
    {
        $this->syncTemplates($family);
        $labels = [];
        $matrix = [];
        foreach (VoiceRoom::query()->where('owner_type', VoiceRoom::OWNER_FAMILY)->where('owner_id', $family->id)->orderBy('position')->orderBy('id')->get() as $room) {
            $labels[$room->permissionKey()] = 'Голосова кімната «'.$room->name.'»: заходити';
            $matrix[$room->permissionKey()] = $room->ranks ?? range(1, 9);
        }

        return ['labels' => $labels, 'matrix' => $matrix];
    }

    /**
     * Зберігає доступ до кімнат із матриці прав. Повертає [було, стало] для аудиту.
     *
     * @param  array<string, list<int>>  $matrix  ключі voice.room.{id}
     * @return array{0: array<string, list<int>|null>, 1: array<string, list<int>|null>}
     */
    public function saveFamilyAccess(Family $family, array $matrix): array
    {
        $before = [];
        $after = [];
        $rooms = VoiceRoom::query()->where('owner_type', VoiceRoom::OWNER_FAMILY)->where('owner_id', $family->id)->get();
        foreach ($rooms as $room) {
            if (! array_key_exists($room->permissionKey(), $matrix)) {
                continue;
            }
            $ranks = VoiceRoomTemplate::normalizeRanks($matrix[$room->permissionKey()]);
            if ($ranks !== $room->ranks) {
                $before[$room->name] = $room->ranks;
                $after[$room->name] = $ranks;
                $room->update(['ranks' => $ranks]);
            }
        }
        if ($after !== []) {
            $this->changed($family);
        }

        return [$before, $after];
    }

    /** Додає в сім’ю кімнати з шаблонів адмінки, яких у неї ще немає. */
    public function syncTemplates(Family $family): void
    {
        $have = VoiceRoom::query()->where('owner_type', VoiceRoom::OWNER_FAMILY)->where('owner_id', $family->id)
            ->whereNotNull('template_id')->pluck('template_id')->all();

        foreach (VoiceRoomTemplate::query()->whereNotIn('id', $have)->orderBy('position')->orderBy('id')->get() as $template) {
            VoiceRoom::query()->create([
                'owner_type' => VoiceRoom::OWNER_FAMILY,
                'owner_id' => $family->id,
                'name' => $template->name,
                'position' => $template->position,
                'ranks' => $template->ranks,
                'template_id' => $template->id,
            ]);
        }
    }

    /**
     * Адмінка змінила шаблон: назва — в усіх сім’ях, доступ — лише якщо просили застосувати.
     *
     * @param  list<int>|null  $ranks
     */
    public function updateTemplate(VoiceRoomTemplate $template, string $name, ?array $ranks, bool $applyRanks): void
    {
        $template->update(['name' => $name, 'ranks' => VoiceRoomTemplate::normalizeRanks($ranks)]);
        $template->rooms()->update(['name' => $name]);
        if ($applyRanks) {
            $template->rooms()->update(['ranks' => $template->ranks === null ? null : json_encode($template->ranks)]);
        }
        $this->templateChanged($template);
    }

    /** Шаблон видалено: кімнати зникають з усіх сімей, розмови в них завершуються. */
    public function deleteTemplate(VoiceRoomTemplate $template): void
    {
        $families = [];
        foreach ($template->rooms()->get() as $room) {
            $this->livekit->deleteRoom($room->livekitName());
            $families[$room->owner_id] = true;
        }
        $template->delete();
        foreach (Family::query()->whereIn('id', array_keys($families))->get() as $family) {
            $this->changed($family);
        }
    }

    private function templateChanged(VoiceRoomTemplate $template): void
    {
        $ids = $template->rooms()->distinct()->pluck('owner_id')->all();
        foreach (Family::query()->whereIn('id', $ids)->get() as $family) {
            $this->changed($family);
        }
    }

    /**
     * Токен входу для клієнта.
     *
     * @return array{url: string, token: string, room: string, identity: string}
     */
    public function join(VoiceRoom $room, User $user): array
    {
        $owner = $this->ownerOf($room);
        $name = $owner instanceof Family ? ($this->familyNames($owner, [$user->id])[$user->id] ?? $user->name) : $user->name;
        $row = VoiceParticipant::query()->where('voice_room_id', $room->id)->where('user_id', $user->id)->first();
        // На «сцені» говорять лише спікери й керівники; решта слухає.
        $muted = (bool) $row?->muted || ($room->is_stage && ! $row?->speaker && ! $this->canManage($user, $owner));

        return [
            'url' => (string) $this->livekit->url(),
            'token' => $this->livekit->token(
                $this->identity($user),
                $name,
                $room->livekitName(),
                // Голос, камера й демонстрація екрана (№235); вимкненим — нічого.
                $muted ? ['canPublish' => false, 'canPublishSources' => []] : ['canPublishSources' => LiveKit::ROOM_SOURCES],
                (string) json_encode(array_filter(['user_id' => $user->id, 'avatar_url' => $user->avatar_url, 'join_sound' => $this->joinSounds->announce($user, $room)])),
            ),
            'room' => $room->livekitName(),
            'identity' => $this->identity($user),
        ];
    }

    /** Модератор вимикає або дозволяє мікрофон учасникові. */
    public function mute(VoiceRoom $room, User $target, bool $muted): void
    {
        VoiceParticipant::query()->where('voice_room_id', $room->id)->where('user_id', $target->id)->update(['muted' => $muted]);
        $this->livekit->setCanPublish($room->livekitName(), $this->identity($target), ! $muted, LiveKit::ROOM_SOURCES);
        $this->changed($this->ownerOf($room));
    }

    /** Увімкнути чи вимкнути «сцену»: усім, крім керівників, — режим слухача. */
    public function setStage(VoiceRoom $room, bool $stage): void
    {
        $room->update(['is_stage' => $stage]);
        $owner = $this->ownerOf($room);
        VoiceParticipant::query()->where('voice_room_id', $room->id)->update(['speaker' => false, 'hand_raised_at' => null]);
        foreach (VoiceParticipant::query()->with('user')->where('voice_room_id', $room->id)->get() as $participant) {
            if ($participant->user && ! $this->canManage($participant->user, $owner)) {
                $this->livekit->setCanPublish($room->livekitName(), $this->identity($participant->user), ! $stage && ! $participant->muted, LiveKit::ROOM_SOURCES);
            }
        }
        app(VoiceGuests::class)->setStage($room, $stage);
        $this->changed($owner);
    }

    /** Слухач на «сцені» піднімає чи опускає руку. */
    public function hand(VoiceRoom $room, User $user, bool $raised): void
    {
        abort_unless($room->is_stage, 422, 'Рука піднімається лише на «сцені».');
        $updated = VoiceParticipant::query()->where('voice_room_id', $room->id)->where('user_id', $user->id)
            ->update(['hand_raised_at' => $raised ? now() : null]);
        abort_if($updated === 0, 422, 'Спершу зайдіть у кімнату.');
        $this->changed($this->ownerOf($room));
    }

    /** Керівник запрошує слухача на сцену або повертає в слухачі. */
    public function speaker(VoiceRoom $room, User $target, bool $speaker): void
    {
        $owner = $this->ownerOf($room);
        // Керівник і так може говорити: не забираємо в нього мікрофон дією «у слухачі».
        if ($this->canManage($target, $owner)) {
            return;
        }
        $muted = (bool) VoiceParticipant::query()->where('voice_room_id', $room->id)->where('user_id', $target->id)->value('muted');
        VoiceParticipant::query()->where('voice_room_id', $room->id)->where('user_id', $target->id)
            ->update(['speaker' => $speaker, 'hand_raised_at' => null]);
        $this->livekit->setCanPublish($room->livekitName(), $this->identity($target), $speaker && ! $muted, LiveKit::ROOM_SOURCES);
        $this->changed($owner);
    }

    public function kick(VoiceRoom $room, User $target): void
    {
        $this->livekit->removeParticipant($room->livekitName(), $this->identity($target));
        VoiceParticipant::query()->where('voice_room_id', $room->id)->where('user_id', $target->id)->delete();
        $this->changed($this->ownerOf($room));
    }

    /**
     * Подія від LiveKit: хто зайшов і вийшов. Невідомі кімнати й учасників ігноруємо.
     *
     * @param  array<string, mixed>  $event
     */
    public function webhook(array $event): void
    {
        $roomName = (string) ($event['room']['name'] ?? '');
        $room = ($id = VoiceRoom::idFromLivekit($roomName)) ? VoiceRoom::query()->find($id) : null;
        if (! $room) {
            return;
        }

        $identity = (string) ($event['participant']['identity'] ?? '');
        $guests = app(VoiceGuests::class);
        if (preg_match('/^g(\d+)$/', $identity, $m) === 1) {
            $guests->webhook($room, (string) ($event['event'] ?? ''), (int) $m[1]);
            $this->changed($this->ownerOf($room));

            return;
        }
        $userId = $this->userIdFromIdentity($identity);

        match ($event['event'] ?? null) {
            'participant_joined' => $userId && User::query()->whereKey($userId)->exists()
                ? DB::transaction(function () use ($room, $userId) {
                    // Людина в одній кімнаті сім’ї чи спільноти одночасно — як у Discord.
                    VoiceParticipant::query()->where('user_id', $userId)->where('voice_room_id', '!=', $room->id)->delete();
                    VoiceParticipant::query()->updateOrCreate(
                        ['voice_room_id' => $room->id, 'user_id' => $userId],
                        ['joined_at' => now()],
                    );
                })
                : null,
            'participant_left' => $userId ? VoiceParticipant::query()->where('voice_room_id', $room->id)->where('user_id', $userId)->delete() : null,
            'room_finished' => VoiceParticipant::query()->where('voice_room_id', $room->id)->delete(),
            default => null,
        };
        $guests->settle($room);

        $this->changed($this->ownerOf($room));
    }

    public function identity(User $user): string
    {
        return 'u'.$user->id;
    }

    private function userIdFromIdentity(string $identity): ?int
    {
        return preg_match('/^u(\d+)$/', $identity, $m) === 1 ? (int) $m[1] : null;
    }

    private function changed(Family|Community|Clan|GtaServer|PartyPost $owner): void
    {
        [$type, $id] = $this->key($owner);
        rescue(fn () => broadcast(new VoiceRoomsChanged($type, $id)), report: false);
    }

    /**
     * @return array{0: string, 1: int}
     */
    private function key(Family|Community|Clan|GtaServer|PartyPost $owner): array
    {
        return match (true) {
            $owner instanceof Family => [VoiceRoom::OWNER_FAMILY, $owner->id],
            $owner instanceof Clan => [VoiceRoom::OWNER_CLAN, $owner->id],
            $owner instanceof GtaServer => [VoiceRoom::OWNER_SERVER, $owner->id],
            $owner instanceof PartyPost => [VoiceRoom::OWNER_PARTY, $owner->id],
            default => [VoiceRoom::OWNER_COMMUNITY, $owner->id],
        };
    }

    /** Кімнати сервера веде лідер верифікованої сім’ї цього сервера. */
    private function leadsServer(GtaServer $server, User $user): bool
    {
        return FamilyMember::query()
            ->where('user_id', $user->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)
            ->where('rank', '>=', Family::LEADER_RANK)
            ->whereHas('family', fn ($query) => $query->where('server_id', $server->id)->whereIn('status', Family::WORKING))
            ->exists();
    }

    /**
     * RP-нікнейми учасників сім’ї: у кімнатах сім’ї люди бачать одне одного як у грі.
     *
     * @param  list<int>  $userIds
     * @return array<int, string>
     */
    private function familyNames(Family $family, array $userIds): array
    {
        if ($userIds === []) {
            return [];
        }

        return $family->activeMembers()->whereIn('user_id', $userIds)->get()
            ->mapWithKeys(fn ($member) => [$member->user_id => $member->displayName()])
            ->all();
    }
}
