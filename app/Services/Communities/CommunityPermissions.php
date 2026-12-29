<?php

namespace App\Services\Communities;

use App\Models\Community;
use App\Models\CommunityMember;
use App\Models\User;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\DB;

/**
 * Права в спільноті. Власник і адміністратори мають усі; редактори — усе, крім розгляду заявок
 * (як і раніше); звичайний учасник — те, що дають його ролі (плагін «community_roles»).
 * Результат запам'ятовується на один запит (scoped).
 */
class CommunityPermissions
{
    /** Писати в канали «Оголошення». */
    public const ANNOUNCE = 1;

    /** Довірений автор: без премодерації, повільного режиму й фільтра слів. */
    public const TRUSTED = 2;

    /** Бачить приватні канали. */
    public const PRIVATE_CHANNELS = 4;

    /** Створює й змінює канали та категорії. */
    public const MANAGE_CHANNELS = 8;

    /** Розглядає заявки на вступ. */
    public const REVIEW_REQUESTS = 16;

    /** Керує розділом «Файли»: приймає, закриває, забирає доступ. */
    public const FILES = 32;

    public const ALL = self::ANNOUNCE | self::TRUSTED | self::PRIVATE_CHANNELS | self::MANAGE_CHANNELS | self::REVIEW_REQUESTS | self::FILES;

    /** Редактор (керівник без прав адміна): як було до ролей із правами. */
    public const EDITOR = self::ANNOUNCE | self::TRUSTED | self::PRIVATE_CHANNELS | self::MANAGE_CHANNELS | self::FILES;

    /** Назви для інтерфейсу (сайт, застосунок). */
    public const LABELS = [
        self::ANNOUNCE => ['key' => 'announce', 'label' => 'Писати в «Оголошення»'],
        self::TRUSTED => ['key' => 'trusted', 'label' => 'Довірений автор: без премодерації й повільного режиму'],
        self::PRIVATE_CHANNELS => ['key' => 'private_channels', 'label' => 'Бачить приватні канали'],
        self::MANAGE_CHANNELS => ['key' => 'manage_channels', 'label' => 'Керує каналами й категоріями'],
        self::REVIEW_REQUESTS => ['key' => 'review_requests', 'label' => 'Розглядає заявки на вступ'],
        self::FILES => ['key' => 'files', 'label' => 'Керує файлами: додає, закриває, забирає доступ'],
    ];

    /** @var array<string, int> */
    private array $cache = [];

    public function __construct(private readonly Plugins $plugins) {}

    public function has(Community $community, ?User $user, int $permission, ?CommunityMember $membership = null): bool
    {
        if ($user === null) {
            return false;
        }
        if ($user->isStaff()) {
            return true;
        }

        return ($this->mask($community, $user, $membership) & $permission) === $permission;
    }

    /** Усі права людини в спільноті (бітова маска). */
    public function mask(Community $community, User $user, ?CommunityMember $membership = null): int
    {
        $key = $community->id.':'.$user->id;
        if (isset($this->cache[$key])) {
            return $this->cache[$key];
        }
        $membership ??= $community->membershipFor($user);
        if ($membership === null || ! $membership->isActive()) {
            return $this->cache[$key] = 0;
        }
        if ($membership->isAdmin()) {
            return $this->cache[$key] = self::ALL;
        }
        $mask = $membership->isManager() ? self::EDITOR : 0;
        if ($this->plugins->on('community_roles')) {
            $roles = DB::table('community_role_user')
                ->join('community_roles', 'community_roles.id', '=', 'community_role_user.community_role_id')
                ->where('community_roles.community_id', $community->id)
                ->where('community_role_user.user_id', $user->id)
                ->pluck('community_roles.permissions');
            foreach ($roles as $bits) {
                $mask |= (int) $bits;
            }
        }

        return $this->cache[$key] = $mask & self::ALL;
    }

    /**
     * Маска з назв прав (з форми), невідомі назви відкидаються.
     *
     * @param  list<string>  $keys
     */
    public static function fromKeys(array $keys): int
    {
        $mask = 0;
        foreach (self::LABELS as $bit => $meta) {
            if (in_array($meta['key'], $keys, true)) {
                $mask |= $bit;
            }
        }

        return $mask;
    }

    /** @return list<string> */
    public static function keys(int $mask): array
    {
        $out = [];
        foreach (self::LABELS as $bit => $meta) {
            if (($mask & $bit) === $bit) {
                $out[] = $meta['key'];
            }
        }

        return $out;
    }

    /** @return list<array{key: string, label: string}> */
    public static function catalog(): array
    {
        return array_values(self::LABELS);
    }

    /** Права змінились (видали/забрали роль, змінили роль) — скинути запам'ятоване. */
    public function forget(): void
    {
        $this->cache = [];
    }
}
