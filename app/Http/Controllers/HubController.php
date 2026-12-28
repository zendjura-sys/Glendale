<?php

namespace App\Http\Controllers;

use App\Enums\AlertType;
use App\Models\FamilyItem;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\User;
use App\Services\Achievements;
use App\Services\Alerts\AirAlertService;
use App\Services\Engagement\LoginRewards;
use App\Services\Engagement\Streaks;
use App\Services\EventCalendar;
use App\Services\FriendshipService;
use App\Services\Leadership\LeaderDesk;
use App\Services\Messenger;
use App\Services\Quests\DailyQuests;
use App\Support\Modules\ModuleManager;
use App\Support\NotifyPrefs;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Меню «Bento Hub» (телефон на сайті й застосунок): інформер тривог і штаб сім'ї —
 * казна, склад (що закінчується) й звіти на перевірці. Лише читання.
 */
class HubController extends Controller
{
    public function __invoke(Request $request, ModuleManager $modules): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'alerts' => $this->alerts($request),
            'family' => $modules->enabled('families') ? $this->family($user->id) : null,
            // «Мій центр» застосунку просить більше; меню сайту — лише два блоки вище.
            ...($request->boolean('center') ? ['center' => $this->center($user, $modules)] : []),
        ]);
    }

    /**
     * Усе особисте на одному екрані: рівень, що чекає на людину, найближчі події й завдання дня.
     * Блок, що впав, лишає порожнє місце, а не ламає весь екран.
     *
     * @return array<string, mixed>
     */
    private function center(User $user, ModuleManager $modules): array
    {
        $safe = function (\Closure $block, mixed $empty = null): mixed {
            try {
                return $block();
            } catch (\Throwable $e) {
                report($e);

                return $empty;
            }
        };
        $quests = $modules->enabled('quests');

        return [
            'level' => $safe(fn () => array_intersect_key(app(Achievements::class)->for($user), array_flip(['level', 'title', 'xp', 'level_xp', 'next_xp']))),
            'streak' => $safe(fn () => app(Streaks::class)->state($user)['days'] ?? null),
            'reward' => $quests && $safe(fn () => ! app(LoginRewards::class)->claimedToday($user), false),
            'messages' => $modules->enabled('messages') ? $safe(fn () => app(Messenger::class)->unreadConversations($user), 0) : 0,
            'notifications' => $safe(fn () => NotifyPrefs::unreadCount($user), 0),
            'friend_requests' => $modules->enabled('friends') ? $safe(fn () => app(FriendshipService::class)->incomingCount($user), 0) : 0,
            // Групи, якими людина керує й де на неї чекають заявки, звіти чи виплати.
            'leader' => $safe(fn () => app(LeaderDesk::class)->waiting($user), []),
            'events' => $modules->enabled('events') ? $safe(fn () => $this->events($user), []) : [],
            'quests' => $quests ? $safe(fn () => app(DailyQuests::class)->board($user), []) : [],
        ];
    }

    /**
     * Три найближчі події тижня; від яких людина відмовилась — не показуємо.
     *
     * @return list<array<string, mixed>>
     */
    private function events(User $user): array
    {
        return array_values(collect(app(EventCalendar::class)->upcoming($user))
            ->filter(fn (array $e) => $e['kind'] !== 'cinema' && ($e['status'] ?? null) !== 'declined' && isset($e['starts_at'])
                && now()->subMinutes(30)->lte($e['starts_at']) && now()->addWeek()->gte($e['starts_at']))
            ->sortBy(fn (array $e) => strtotime((string) $e['starts_at']))->take(3)
            ->map(fn (array $e) => [
                'key' => (string) $e['key'],
                'title' => (string) $e['title'],
                'where' => (string) ($e['where']['name'] ?? ''),
                'href' => (string) ($e['where']['url'] ?? '/events'),
                'starts_at' => (string) $e['starts_at'],
                'going' => ($e['status'] ?? null) === 'going',
            ])->all());
    }

    /**
     * @return array<string, mixed>|null
     */
    private function alerts(Request $request): ?array
    {
        $service = app(AirAlertService::class);
        if (! $service->isAvailableFor($request)) {
            return null;
        }
        try {
            $state = $service->state();
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
        $slug = $request->user()?->pref('alert_region');
        $region = null;
        foreach ((array) ($state['regions'] ?? []) as $row) {
            if (is_array($row) && ($row['slug'] ?? null) === $slug) {
                $region = $row;
                break;
            }
        }

        return [
            'active_count' => (int) ($state['active_count'] ?? 0),
            'region' => is_array($region) ? [
                'name' => $region['name'],
                'active' => (bool) $region['active'],
                // Головний вид тривоги (AlertType) і коли почалась — для таймера в стрічці.
                'alert' => $region['alert'] ?? null,
                'label' => is_string($region['alert'] ?? null) ? AlertType::tryFrom($region['alert'])?->label() : null,
                'started_at' => $region['started_at'] ?? null,
            ] : null,
            // Останнє повідомлення моніторингу (ПС ЗСУ / канали) — одним рядком.
            'latest' => is_array($state['feed'][0] ?? null) ? mb_substr((string) ($state['feed'][0]['text'] ?? ''), 0, 200) : null,
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function family(int $userId): ?array
    {
        $member = FamilyMember::query()->with('family.server')->where('user_id', $userId)
            ->where('status', FamilyMember::STATUS_ACTIVE)->first();
        $family = $member?->family;
        if ($member === null || $family === null) {
            return null;
        }

        return [
            'dossier' => $member->dossier(),
            'name' => $family->name,
            'slug' => $family->slug,
            'treasury' => (int) $family->treasury,
            'items' => FamilyItem::query()->where('family_id', $family->id)->count(),
            'low_stock' => FamilyItem::query()->where('family_id', $family->id)
                ->whereNotNull('min_stock')->whereColumn('quantity', '<', 'min_stock')->count(),
            'pending_reports' => FamilyReport::query()->where('family_id', $family->id)
                ->where('status', FamilyReport::STATUS_PENDING)->count(),
        ];
    }
}
