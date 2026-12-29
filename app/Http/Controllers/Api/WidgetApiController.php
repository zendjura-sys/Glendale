<?php

namespace App\Http\Controllers\Api;

use App\Models\User;
use App\Services\EventCalendar;
use App\Services\Friends\FriendList;
use App\Services\FriendshipService;
use App\Services\Leadership\LeaderDesk;
use App\Services\Messenger;
use App\Services\Moments\ClipOfWeek;
use App\Services\Quests\DailyQuests;
use App\Services\Quests\SeasonPass;
use App\Support\Modules\ModuleManager;
use App\Support\NotifyPrefs;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * Віджет «Пульс GameCon» на головному екрані Android: непрочитане, друзі онлайн і в що грають,
 * завдання дня й рівень сезону. Один легкий запит раз на 30 хвилин (mobile/lib/pulse_widget.dart).
 */
class WidgetApiController extends ApiController
{
    public function pulse(Request $request, FriendshipService $friendships, ModuleManager $modules): JsonResponse
    {
        $user = $this->user($request);
        $zones = app(FriendList::class)->zones($user);
        $playing = User::query()->whereIn('id', $zones['playing'])->latest('last_seen_at')->limit(3)->get()
            ->map(fn (User $friend) => ['name' => $friend->first_name ?: $friend->name, 'label' => $friend->playing()['label'] ?? null])
            ->filter(fn (array $row) => $row['label'] !== null)->values();

        $quests = null;
        $season = null;
        if ($modules->enabled('quests')) {
            $board = app(DailyQuests::class)->board($user);
            $quests = ['done' => count(array_filter($board, fn (array $q) => $q['done'])), 'total' => count($board)];
            $pass = app(SeasonPass::class)->board($user);
            $season = ['level' => $pass['level'], 'max' => $pass['max_level']];
        }

        // Найближча подія з календаря людини (сім’я, клан, сервер, ігри) — спершу ті, куди записалась.
        $events = array_values(array_filter(app(EventCalendar::class)->upcoming($user), fn (array $e) => $e['kind'] !== 'cinema' && isset($e['starts_at']) && strtotime((string) $e['starts_at']) >= now()->subMinutes(30)->getTimestamp()));
        usort($events, fn (array $a, array $b) => [($a['status'] ?? null) === 'going' ? 0 : 1, strtotime((string) $a['starts_at'])] <=> [($b['status'] ?? null) === 'going' ? 0 : 1, strtotime((string) $b['starts_at'])]);
        $next = $events[0] ?? null;

        return response()->json([
            'next_event' => $next !== null ? [
                'title' => (string) ($next['title'] ?? ''),
                'starts_at' => (string) $next['starts_at'],
                'source' => (string) ($next['where']['name'] ?? ''),
                'going' => ($next['status'] ?? null) === 'going',
            ] : null,
            'name' => $user->first_name ?: $user->name,
            'messages' => $modules->enabled('messages') ? app(Messenger::class)->unreadConversations($user) : 0,
            'notifications' => NotifyPrefs::unreadCount($user),
            'friend_requests' => $friendships->incomingCount($user),
            'friends_online' => count($zones['playing']) + count($zones['online']),
            'playing' => $playing,
            'quests' => $quests,
            'season' => $season,
            'leader' => app(LeaderDesk::class)->waiting($user),
            // «Кліп тижня в іграх» — блок у лобі застосунку.
            'clip_games' => $modules->enabled('moments') && app(Plugins::class)->on('clip_of_week_games')
                ? Cache::remember('widgets:clip-games', 600, fn () => app(ClipOfWeek::class)->lobby()) : [],
        ]);
    }
}
