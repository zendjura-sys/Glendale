<?php

namespace App\Services\Chat;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\Sticker;
use App\Models\StickerPack;
use App\Models\User;
use App\Services\Voice\VoiceRooms;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;

/**
 * Власні стікери й емодзі сім'ї, клану чи сервера. Надсилати можуть учасники групи (у будь-якому чаті),
 * а бейдж «учасник …» під стікером бачать усі. Набір `user` — особистий: ним користується лише власник. Емодзі — стікер із кодом: `:код:` у тексті стає картинкою.
 */
class GroupStickers
{
    public const OWNERS = ['family', 'clan', 'server', 'user'];

    public const MAX = 60;

    public function __construct(private readonly Plugins $plugins) {}

    /**
     * Групи людини: [тип => [id, …]]. Сервер — той, де в людини активна сім'я.
     *
     * @return array{family: list<int>, clan: list<int>, server: list<int>, user: list<int>}
     */
    public function groupsOf(User $user): array
    {
        $groups = Cache::remember('group-stickers:groups:'.$user->id, 60, function () use ($user) {
            $families = array_values(array_map('intval', FamilyMember::query()->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->pluck('family_id')->all()));

            return [
                'family' => $families,
                'clan' => array_values(array_map('intval', ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->pluck('clan_id')->all())),
                'server' => array_values(array_unique(array_map('intval', Family::query()->whereIn('id', $families)->whereNotNull('server_id')->pluck('server_id')->all()))),
            ];
        });
        $on = $this->plugins->on('group_stickers');

        return [
            'family' => $on ? $groups['family'] : [],
            'clan' => $on ? $groups['clan'] : [],
            'server' => $on ? $groups['server'] : [],
            'user' => $this->plugins->on('personal_stickers') ? [$user->id] : [],
        ];
    }

    public function isMember(User $user, string $type, int $id): bool
    {
        return in_array($id, $this->groupsOf($user)[$type] ?? [], true);
    }

    /**
     * Набори груп людини для вибору стікерів у чаті.
     *
     * @return list<array<string, mixed>>
     */
    public function packsFor(User $user): array
    {
        $groups = $this->groupsOf($user);
        $packs = StickerPack::query()->active()->whereHas('stickers')->with('stickers')
            ->where(function ($q) use ($groups) {
                foreach ($groups as $type => $ids) {
                    $q->orWhere(fn ($w) => $w->where('owner_type', $type)->whereIn('owner_id', $ids === [] ? [0] : $ids));
                }
            })->orderBy('id')->get();

        return array_values($packs->map(fn (StickerPack $pack) => [
            'id' => $pack->id,
            'slug' => $pack->slug,
            'name' => $pack->name,
            'is_plus' => false,
            'community' => null,
            'group' => $pack->owner_type === 'user' ? null : $this->groupCard((string) $pack->owner_type, (int) $pack->owner_id),
            'stickers' => array_values($pack->stickers->map->toCard()->all()),
            'locked' => false,
        ])->all());
    }

    /**
     * Бейдж групи для стікера (у повідомленні).
     *
     * @return array{type: string, id: int, name: string, url: string}|null
     */
    public function badge(Sticker $sticker): ?array
    {
        $pack = $sticker->pack;

        return $pack?->owner_type === null || $pack->owner_type === 'user' ? null : $this->groupCard($pack->owner_type, (int) $pack->owner_id);
    }

    /**
     * Емодзі з тексту: `:код:` зі стікерів груп відправника → [код => адреса картинки].
     *
     * @return array<string, string>
     */
    public function emojiIn(User $user, string $body): array
    {
        if (preg_match_all('/:([a-z0-9_]{2,32}):/', $body, $m) === 0) {
            return [];
        }
        $groups = $this->groupsOf($user);
        $codes = array_values(array_unique($m[1]));
        $rows = Sticker::query()->whereIn('shortcode', $codes)->whereHas('pack', fn ($q) => $q->active()->where(function ($q) use ($groups) {
            foreach ($groups as $type => $ids) {
                $q->orWhere(fn ($w) => $w->where('owner_type', $type)->whereIn('owner_id', $ids === [] ? [0] : $ids));
            }
        }))->get(['shortcode', 'path']);
        $out = [];
        foreach ($rows as $row) {
            $out[(string) $row->shortcode] ??= Storage::disk('public')->url($row->path);
        }

        return $out;
    }

    /** @return array{type: string, id: int, name: string, url: string}|null */
    public function groupCard(string $type, int $id): ?array
    {
        return Cache::remember("group-stickers:card:$type:$id", 600, function () use ($type, $id) {
            $owner = $this->owner($type, $id);
            if ($owner === null) {
                return null;
            }

            return match (true) {
                $owner instanceof Family => ['type' => $type, 'id' => $id, 'name' => $owner->name, 'url' => '/families/'.$owner->slug],
                $owner instanceof User => ['type' => $type, 'id' => $id, 'name' => 'Мої стікери', 'url' => '/u/'.$owner->username],
                $owner instanceof Clan => ['type' => $type, 'id' => $id, 'name' => $owner->name, 'url' => '/clans/'.$owner->slug],
                default => ['type' => $type, 'id' => $id, 'name' => $owner->name, 'url' => '/servers/'.$owner->slug],
            };
        });
    }

    public function owner(string $type, int $id): Family|Clan|GtaServer|User|null
    {
        return match ($type) {
            'family' => Family::query()->find($id),
            'clan' => Clan::query()->find($id),
            'server' => GtaServer::query()->find($id),
            'user' => User::query()->find($id),
            default => null,
        };
    }

    /** Керує набором: лідер сім'ї / керівник клану (за правами голосових кімнат) або персонал. */
    public function canManage(User $user, string $type, int $id): bool
    {
        $owner = $this->owner($type, $id);
        if ($owner === null) {
            return false;
        }
        if ($user->isStaff()) {
            return true;
        }

        return $owner instanceof User ? $owner->is($user) : app(VoiceRooms::class)->canManage($user, $owner);
    }

    public function forget(User $user): void
    {
        Cache::forget('group-stickers:groups:'.$user->id);
    }
}
