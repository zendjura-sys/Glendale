<?php

namespace App\Services\Profile;

use App\Models\ClanMember;
use App\Models\FamilyMember;
use App\Models\GameBacklog;
use App\Models\Post;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Cache;

/**
 * Хронологія гравця за роками: прихід на GameCon, ігри (коли почав, години зі Steam),
 * клани й сім’ї, найкращі моменти (найпопулярніші записи з медіа).
 */
class PlayerTimeline
{
    /** @return list<array{year: int, events: list<array<string, mixed>>}> */
    public function of(User $user): array
    {
        $events = [];
        if ($user->created_at !== null) {
            $events[] = ['kind' => 'joined', 'label' => 'Прийшов на GameCon', 'at' => $user->created_at];
        }
        $hours = $this->steamHours($user);
        foreach (GameBacklog::query()->with('game')->where('user_id', $user->id)->whereIn('status', [GameBacklog::PLAYING, GameBacklog::DONE])->oldest()->limit(200)->get() as $b) {
            if ($b->game === null || $b->created_at === null) {
                continue;
            }
            $h = $hours[mb_strtolower($b->game->name)] ?? null;
            $events[] = ['kind' => 'game', 'label' => $b->status === GameBacklog::DONE ? 'Пройшов '.$b->game->name : 'Почав грати в '.$b->game->name,
                'at' => $b->created_at, 'hours' => $h, 'image' => $b->game->cover, 'url' => '/games/'.$b->game->slug];
        }
        foreach (ClanMember::query()->with('clan')->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->get() as $m) {
            if ($m->clan !== null) {
                $events[] = ['kind' => 'clan', 'label' => 'Вступив у «'.$m->clan->name.'»', 'at' => $m->joined_at ?? $m->created_at, 'image' => $m->clan->logo_url, 'url' => '/clans/'.$m->clan->slug];
            }
        }
        foreach (FamilyMember::query()->with('family')->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->get() as $m) {
            if ($m->family !== null) {
                $events[] = ['kind' => 'family', 'label' => 'Став частиною сім’ї «'.$m->family->name.'»', 'at' => $m->joined_at ?? $m->created_at, 'image' => $m->family->logo_url, 'url' => null];
            }
        }
        // Найкращі моменти: топ-3 записи з фото чи відео за кожен рік.
        $moments = Post::query()->where('author_id', $user->id)->where('visibility', Post::VISIBILITY_PUBLIC)->where('is_draft', false)
            ->whereHas('attachments')->orderByDesc('likes_count')->limit(60)->get(['id', 'body', 'likes_count', 'created_at']);
        foreach ($moments->groupBy(fn (Post $p) => $p->created_at?->year) as $group) {
            foreach ($group->take(3) as $p) {
                $events[] = ['kind' => 'moment', 'label' => mb_strimwidth(trim((string) $p->body), 0, 80, '…') ?: 'Момент', 'at' => $p->created_at, 'likes' => $p->likes_count, 'url' => '/posts/'.$p->id];
            }
        }

        $byYear = [];
        foreach ($events as $e) {
            if (! $e['at'] instanceof CarbonInterface) {
                continue;
            }
            $year = $e['at']->year;
            $e['at'] = $e['at']->toIso8601String();
            $byYear[$year][] = $e;
        }
        krsort($byYear);
        $out = [];
        foreach ($byYear as $year => $list) {
            usort($list, fn (array $a, array $b) => strcmp((string) $b['at'], (string) $a['at']));
            $out[] = ['year' => (int) $year, 'events' => $list];
        }

        return $out;
    }

    /**
     * Години з кешу бібліотеки Steam (без запиту до Steam).
     *
     * @return array<string, int>
     */
    private function steamHours(User $user): array
    {
        if ($user->steam_id === null) {
            return [];
        }
        $out = [];
        foreach ((array) Cache::get('steam.library.'.$user->steam_id, []) as $g) {
            if (is_array($g) && is_string($g['name'] ?? null)) {
                $out[mb_strtolower($g['name'])] = (int) ($g['hours'] ?? 0);
            }
        }

        return $out;
    }
}
