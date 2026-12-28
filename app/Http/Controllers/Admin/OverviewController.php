<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Post;
use App\Models\User;
use App\Support\Staff\StaffRoles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Перший екран адмінки в застосунку: доступні людині розділи, черги й числа за сьогодні. */
class OverviewController extends Controller
{
    /** Розділи, які вміє застосунок; решта — на сайті. */
    private const SECTIONS = ['moderation', 'verification', 'users', 'posts', 'system'];

    public function __invoke(Request $request, DashboardController $dashboard): JsonResponse
    {
        $user = $request->user();
        abort_unless((bool) $user?->isStaff(), 403);
        $sections = array_values(array_filter(self::SECTIONS, fn (string $s) => StaffRoles::allows($user, $s)));
        $open = ['support', ...$sections];

        return response()->json([
            'sections' => $open,
            // Модератор бачить лише черги своїх розділів.
            'waiting' => array_values(array_filter($dashboard->waiting(), fn (array $row) => in_array(self::sectionOf($row['key']), $open, true))),
            'stats' => $user->isAdmin() ? [
                'users' => User::query()->count(),
                'users_today' => User::query()->where('created_at', '>=', today())->count(),
                'online' => User::query()->where('last_seen_at', '>=', now()->subMinutes(5))->count(),
                'active_week' => User::query()->where('last_seen_at', '>=', now()->subWeek())->count(),
                'posts_today' => Post::query()->where('created_at', '>=', today())->count(),
                'banned' => User::query()->whereNotNull('banned_at')->count(),
            ] : null,
        ]);
    }

    private static function sectionOf(string $queue): string
    {
        return match ($queue) {
            'child_safety', 'reports', 'appeals' => 'moderation',
            'errors', 'app_errors' => 'system',
            default => $queue,
        };
    }
}
