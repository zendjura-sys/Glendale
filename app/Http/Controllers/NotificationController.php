<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\Family;
use App\Models\User;
use App\Services\Notify\NotifyActions;
use App\Services\Notify\NotifySounds;
use App\Services\Notify\SmartNotify;
use App\Services\Push\PushNotifier;
use App\Support\NetworkModes;
use App\Support\NotifyPrefs;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Notifications\DatabaseNotification;
use Inertia\Inertia;
use Inertia\Response;

class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse|Response
    {
        // Браузер (посилання, палітра команд, розділений екран) — сторінка; дзвіночок і застосунки — JSON.
        if (! $request->expectsJson()) {
            return Inertia::render('notifications/index');
        }

        return $this->list($request);
    }

    /** Список для дзвіночка й застосунків — завжди JSON. */
    public function list(Request $request): JsonResponse
    {
        $user = $request->user();
        // Фільтр за розділом («Близькі», «Соціальне», розділи режиму); непрочитане від близьких — нагорі.
        $section = (string) $request->query('section', '');
        $notifications = NotifyPrefs::visible($user->notifications())->latest()->limit($section === '' ? 30 : 200)->get()
            ->filter(fn (DatabaseNotification $n) => $section === '' || self::inSection($n, $section))
            ->take(30)
            ->sortBy(fn (DatabaseNotification $n) => ($n->read_at === null && ($n->data['priority'] ?? false)) ? 0 : 1, SORT_REGULAR)
            ->values();
        $actors = User::query()
            ->whereIn('id', $notifications->pluck('data.actor_id')->merge($notifications->pluck('data.actor_ids')->flatten())->filter()->unique())
            ->get()
            ->keyBy('id');
        $communities = Community::query()
            ->whereIn('id', $notifications->pluck('data.community_id')->filter()->unique())
            ->get()
            ->keyBy('id');
        $families = Family::query()
            ->whereIn('id', $notifications->pluck('data.family_id')->filter()->unique())
            ->get()
            ->keyBy('id');

        return response()->json([
            'notifications' => $notifications->map(fn (DatabaseNotification $n) => [
                'id' => $n->id,
                'kind' => $n->data['kind'] ?? 'generic',
                'text' => $n->data['text'] ?? '',
                'excerpt' => $n->data['excerpt'] ?? null,
                'url' => $n->data['url'] ?? null,
                'actor' => match (true) {
                    isset($n->data['actor_id'], $actors[$n->data['actor_id']]) => $actors[$n->data['actor_id']]->toCard(),
                    isset($n->data['family_id'], $families[$n->data['family_id']]) => [
                        'id' => $families[$n->data['family_id']]->id,
                        'name' => '['.$families[$n->data['family_id']]->tag.']',
                        'avatar_url' => $families[$n->data['family_id']]->logo_url,
                    ],
                    isset($n->data['community_id'], $communities[$n->data['community_id']]) => [
                        'id' => $communities[$n->data['community_id']]->id,
                        'name' => '',
                        'avatar_url' => $communities[$n->data['community_id']]->avatar_url,
                    ],
                    default => null,
                },
                // Згруповане сповіщення: скільки людей і до трьох аватарок («Олена, Петро та ще 3»).
                'count' => (int) ($n->data['count'] ?? 1),
                'actors' => collect((array) ($n->data['actor_ids'] ?? []))
                    ->map(fn ($id) => $actors[(int) $id] ?? null)->filter()->map(fn (User $u) => $u->toCard())->values()->all(),
                // Тривога: червона (в укриття) чи жовта (увага), тип API й час події — для окремої картки.
                'alert' => str_starts_with((string) ($n->data['kind'] ?? ''), 'air_alert') ? [
                    'severity' => $n->data['severity'] ?? 'red',
                    'type' => $n->data['alert_type'] ?? 'AIR',
                    'ended' => ($n->data['kind'] ?? '') === 'air_alert_end',
                    'region' => $n->data['region'] ?? null,
                    'accent' => $n->data['accent'] ?? null,
                    'striped' => (bool) ($n->data['striped'] ?? false),
                ] : null,
                'read' => $n->read_at !== null,
                'section' => SmartNotify::section((string) ($n->data['kind'] ?? '')),
                'priority' => (bool) ($n->data['priority'] ?? false),
                // Дії просто зі сповіщення («Відповісти», «Піду», «Підмінити») і категорія звуку.
                'actions' => $n->read_at === null ? NotifyActions::for($n->data) : [],
                'sound' => NotifySounds::category((string) ($n->data['kind'] ?? '')),
                // Час події тривоги — коли її побачило опитування API, а не коли спрацювала черга.
                'created_at' => (string) ($n->data['event_at'] ?? $n->created_at->toIso8601String()),
            ])->values(),
            'unread' => NotifyPrefs::unreadCount($user),
            'filters' => SmartNotify::filters($user, app(NetworkModes::class)->modulesFor($user)),
            'digest' => $user->pref('notify_digest') === true,
            // Тиша людини («Не турбувати» чи пауза): програма для ПК не показує спливаючих вікон.
            'silent' => $user->silenced(),
        ]);
    }

    /** «Прочитати все в розділі». */
    public function markSectionRead(Request $request): JsonResponse
    {
        $data = $request->validate(['section' => ['required', 'string', 'max:32']]);
        $user = $request->user();
        $ids = $user->unreadNotifications()->get()
            ->filter(fn (DatabaseNotification $n) => self::inSection($n, $data['section']))
            ->pluck('id');
        if ($ids->isNotEmpty()) {
            $user->unreadNotifications()->whereIn('id', $ids)->update(['read_at' => now()]);
        }

        return response()->json(['unread' => NotifyPrefs::unreadCount($user)]);
    }

    private static function inSection(DatabaseNotification $n, string $section): bool
    {
        return $section === SmartNotify::CLOSE
            ? (bool) ($n->data['priority'] ?? false)
            : SmartNotify::section((string) ($n->data['kind'] ?? '')) === $section;
    }

    public function markAllRead(Request $request): JsonResponse
    {
        $request->user()->unreadNotifications()->update(['read_at' => now()]);
        app(PushNotifier::class)->read($request->user()->id);

        return response()->json(['unread' => 0]);
    }

    /** Одне сповіщення прочитане — після дії з шторки чи годинника. */
    public function markOneRead(Request $request, string $notification): JsonResponse
    {
        $request->user()->unreadNotifications()->whereKey($notification)->update(['read_at' => now()]);

        return response()->json(['unread' => NotifyPrefs::unreadCount($request->user())]);
    }
}
