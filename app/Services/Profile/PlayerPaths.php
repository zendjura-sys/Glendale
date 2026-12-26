<?php

namespace App\Services\Profile;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\PlayerPath;
use App\Models\User;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Carbon\CarbonInterface;

/**
 * «Шлях гравця»: у яких сім’ях і кланах людина була, коли та з яким рангом. Блок вимкнено, доки людина сама його
 * не ввімкне, а кожен рядок можна сховати. Періоди пишуться завжди, щоб історія була повною з першого показу;
 * причини виходу, покарання й чорні списки сюди не потрапляють.
 *
 * @phpstan-type Row array{id: int, kind: string, name: string|null, closed: bool, url: string|null, logo: string|null, rank: string|null, from: string|null, to: string|null}
 */
class PlayerPaths
{
    public const PLUGIN = 'player_path';

    public const PREF = 'show_path';

    public const LIMIT = 40;

    public function __construct(private readonly Plugins $plugins, private readonly ModuleManager $modules) {}

    public static function shown(User $user): bool
    {
        return $user->pref(self::PREF, false) === true;
    }

    /** Членство змінилося: відкрити період, оновити ранг або закрити його. */
    public static function sync(FamilyMember|ClanMember $member): void
    {
        $family = $member instanceof FamilyMember;
        $kind = $family ? PlayerPath::FAMILY : PlayerPath::CLAN;
        $groupId = $family ? $member->family_id : $member->clan_id;
        $open = PlayerPath::query()->where('user_id', $member->user_id)->where('kind', $kind)->where('group_id', $groupId)->whereNull('left_at')->latest('id')->first();
        if (! $member->exists || $member->status !== ($family ? FamilyMember::STATUS_ACTIVE : ClanMember::STATUS_ACTIVE)) {
            $open?->update(['left_at' => now()]);

            return;
        }
        if ($open !== null && ! $member->wasChanged(['rank', 'status'])) {
            return;
        }
        $group = $family ? Family::query()->find($groupId) : Clan::query()->find($groupId);
        if ($group === null) {
            return;
        }
        // Щойно створений запис не знає типового рангу з бази, а форма може дати рядок.
        $rank = (int) ($member->rank ?? 1);
        $now = ['name' => mb_substr($group->name, 0, 120), 'rank' => $rank, 'rank_title' => mb_substr($group->rankTitle($rank), 0, 60)];
        $open !== null ? $open->update($now) : PlayerPath::query()->create([
            'user_id' => $member->user_id, 'kind' => $kind, 'group_id' => $groupId, 'joined_at' => $member->joined_at ?? now(), ...$now,
        ]);
    }

    /** Сім’ю чи клан видалено: членства закриває один запит, тож періоди — так само. */
    public static function closeGroup(string $kind, int $groupId): void
    {
        PlayerPath::query()->where('kind', $kind)->where('group_id', $groupId)->whereNull('left_at')->update(['left_at' => now()]);
    }

    /**
     * Блок профілю або null, якщо людина його не ввімкнула чи показати нічого.
     *
     * @return list<Row>|null
     */
    public function of(User $user, ?User $viewer): ?array
    {
        if (! $this->plugins->on(self::PLUGIN) || ! self::shown($user)) {
            return null;
        }
        $rows = $this->rows($user, $viewer, false);

        return $rows === [] ? null : array_map(function (array $row) {
            unset($row['hidden']);

            return $row;
        }, $rows);
    }

    /**
     * Для налаштувань: усі рядки разом зі схованими.
     *
     * @return array{on: bool, items: list<array<string, mixed>>}|null
     */
    public function settings(User $user): ?array
    {
        return $this->plugins->on(self::PLUGIN) ? ['on' => self::shown($user), 'items' => $this->rows($user, $user, true)] : null;
    }

    public function hide(User $user, PlayerPath $row, bool $hidden): void
    {
        $this->plugins->ensure(self::PLUGIN);
        abort_unless($row->user_id === $user->id, 404);
        $row->update(['hidden' => $hidden]);
    }

    /**
     * @return list<array{id: int, kind: string, name: string|null, closed: bool, url: string|null, logo: string|null, rank: string|null, from: string|null, to: string|null, hidden: bool}>
     */
    private function rows(User $user, ?User $viewer, bool $withHidden): array
    {
        $kinds = array_keys(array_filter([PlayerPath::FAMILY => $this->modules->enabled('families'), PlayerPath::CLAN => $this->modules->enabled('clans')]));
        $rows = PlayerPath::query()->where('user_id', $user->id)->whereIn('kind', $kinds)
            ->when(! $withHidden, fn ($q) => $q->where('hidden', false))
            ->orderByRaw('CASE WHEN left_at IS NULL THEN 0 ELSE 1 END')->orderByDesc('joined_at')->orderByDesc('id')->limit(self::LIMIT)->get();
        $families = Family::query()->whereIn('id', $rows->where('kind', PlayerPath::FAMILY)->pluck('group_id'))->get()->keyBy('id');
        $clans = Clan::query()->whereIn('id', $rows->where('kind', PlayerPath::CLAN)->pluck('group_id'))->get()->keyBy('id');
        // Свої сім’ї видно завжди: закритими вони є для сторонніх.
        $mine = $viewer === null ? [] : ($viewer->id === $user->id ? $families->keys()->all()
            : FamilyMember::query()->where('user_id', $viewer->id)->where('status', FamilyMember::STATUS_ACTIVE)->whereIn('family_id', $families->keys())->pluck('family_id')->all());
        $out = [];
        foreach ($rows as $row) {
            $family = $row->kind === PlayerPath::FAMILY ? $families->get($row->group_id) : null;
            $clan = $row->kind === PlayerPath::CLAN ? $clans->get($row->group_id) : null;
            $group = $family ?? $clan;
            // Те саме правило, що й на сторінці сім’ї: закрита й без набору — стороннім без назви.
            $closed = $family !== null && $viewer?->isStaff() !== true && ! in_array($family->id, $mine, true)
                && (! $family->isActive() || (! $family->setting('public.page', false) && ! $family->is_recruiting));
            $out[] = [
                'id' => $row->id,
                'kind' => $row->kind,
                'name' => $closed ? null : ($group->name ?? $row->name),
                'closed' => $closed,
                'url' => $closed || $group === null || ($family !== null && ! $family->isActive()) ? null : ($family !== null ? '/f/'.$family->slug : '/clans/'.$group->slug),
                'logo' => $closed ? null : $group?->logo_url,
                // Нинішній ранг — за сьогоднішніми назвами, колишній — як звався тоді.
                'rank' => $closed ? null : ($row->left_at === null && $group !== null ? $group->rankTitle($row->rank) : $row->rank_title ?? $group?->rankTitle($row->rank)),
                'from' => self::day($row->joined_at),
                'to' => self::day($row->left_at),
                'hidden' => $row->hidden,
            ];
        }

        return $out;
    }

    private static function day(?CarbonInterface $at): ?string
    {
        return $at?->toIso8601String();
    }
}
