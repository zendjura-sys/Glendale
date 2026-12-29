<?php

namespace App\Services\Communities;

use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityMember;
use App\Models\CommunityRole;
use App\Models\User;
use App\Notifications\Mention;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;

/**
 * Згадка @ролі в каналах спільноти: сповіщення отримують усі з цією роллю, хто бачить канал.
 * Роль пишуть після @ з дефісами замість пробілів: «Рейд 25» → @рейд-25.
 * Кликати можна роль із позначкою «можна згадувати»; керівники з правом «Оголошення» — будь-яку.
 */
class RoleMentions
{
    /** Скільки людей щонайбільше сповіщає одна згадка. */
    public const MAX_PEOPLE = 500;

    /** Згадок ролей від однієї людини в спільноті за 10 хвилин. */
    public const LIMIT = 5;

    public function __construct(private readonly CommunityPermissions $permissions, private readonly Plugins $plugins) {}

    public static function slug(string $name): string
    {
        $name = (string) preg_replace('/\s+/u', '-', mb_strtolower(trim($name)));

        return (string) preg_replace('/[^\p{L}\p{N}_-]/u', '', $name);
    }

    /**
     * Ролі спільноти для підказок після @ і підсвічування в тексті.
     *
     * @return list<array{id: int, name: string, slug: string, color: string|null, can: bool}>
     */
    public function options(Community $community, User $viewer): array
    {
        if (! $this->plugins->on('community_roles')) {
            return [];
        }
        $any = $this->permissions->has($community, $viewer, CommunityPermissions::ANNOUNCE);

        return array_values(CommunityRole::query()->where('community_id', $community->id)->orderBy('position')->orderBy('id')->get()
            ->map(fn (CommunityRole $role) => [
                'id' => $role->id, 'name' => $role->name, 'slug' => self::slug($role->name), 'color' => $role->color,
                'can' => $any || $role->mentionable,
            ])->filter(fn (array $role) => $role['slug'] !== '')->all());
    }

    public function notify(Community $community, CommunityChannel $channel, User $sender, string $body, string $url): int
    {
        if (preg_match_all('/@([\p{L}\p{N}][\p{L}\p{N}_-]{0,60})/u', $body, $match) < 1) {
            return 0;
        }
        $wanted = array_unique(array_map(fn (string $s) => rtrim(mb_strtolower($s), '-_'), $match[1]));
        $roles = array_values(array_filter($this->options($community, $sender), fn (array $role) => $role['can'] && in_array(rtrim($role['slug'], '-_'), $wanted, true)));
        if ($roles === [] || ! RateLimiter::attempt("role-mention:{$community->id}:{$sender->id}", self::LIMIT, fn () => true, 600)) {
            return 0;
        }
        $names = array_column($roles, 'name', 'id');
        $people = DB::table('community_role_user as r')
            ->join('community_members as m', fn ($join) => $join->on('m.user_id', '=', 'r.user_id')->where('m.community_id', $community->id)->where('m.status', CommunityMember::STATUS_ACTIVE))
            ->whereIn('r.community_role_id', array_keys($names))->where('r.user_id', '!=', $sender->id)
            ->orderBy('r.user_id')->limit(self::MAX_PEOPLE)->pluck('r.community_role_id', 'r.user_id')->all();
        $channels = app(CommunityChannels::class);
        $sent = 0;
        foreach (User::query()->whereIn('id', array_keys($people))->whereNull('banned_at')->whereNull('frozen_at')->get() as $user) {
            if ($channels->canView($channel, $user)) {
                $user->notify(new Mention($sender, $url, mb_substr($body, 0, 80), $names[$people[$user->id]]));
                $sent++;
            }
        }

        return $sent;
    }
}
