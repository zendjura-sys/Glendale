<?php

namespace App\Services\Broadcasts;

use App\Models\Livecast;
use App\Models\LivecastMessage;
use App\Models\LivecastSchedule;
use App\Models\LiveShow;
use App\Models\Moment;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Moments\ClipOfWeek;
use App\Support\Modules\ModuleManager;
use Illuminate\Support\Facades\DB;

/**
 * Медіакит стримера: аудиторія, ефіри й «Моменти» на одній сторінці для спонсорів — посиланням
 * (якщо власник відкрив його) чи PDF (друк сторінки). Лише цифри з GameCon, нічого приватного:
 * ні листування, ні пошти, ні доходів.
 */
class MediaKit
{
    /** Чи відкрив власник медіакит за посиланням. */
    public static function isPublic(User $user): bool
    {
        return $user->pref('media_kit_public') === true;
    }

    /**
     * @return array<string, mixed>
     */
    public function for(User $user): array
    {
        $since = now()->subDays(30);
        $streams = Livecast::query()->where('host_id', $user->id)->whereNotNull('started_at');
        $recent = (clone $streams)->where('started_at', '>=', $since);
        $minutes = (int) (clone $streams)->whereNotNull('ended_at')->get(['started_at', 'ended_at'])
            ->sum(fn (Livecast $l) => $l->started_at && $l->ended_at ? (int) floor($l->started_at->diffInSeconds($l->ended_at) / 60) : 0);
        $ids = (clone $streams)->pluck('id');
        $categories = (clone $streams)->whereNotNull('category')->groupBy('category')
            ->selectRaw('category, COUNT(*) as total')->orderByDesc('total')->limit(5)->pluck('total', 'category');
        $moments = app(ModuleManager::class)->enabled('moments');

        return [
            'user' => $user->toCard(),
            'about' => is_string($user->about) ? $user->about : null,
            'public' => self::isPublic($user),
            'url' => url('/media-kit/'.$user->username),
            'audience' => [
                'friends' => count(app(FriendshipService::class)->friendIds($user)),
                'subscribers' => DB::table('author_subscriptions')->where('author_id', $user->id)->where('expires_at', '>', now())->count(),
                'peak_viewers' => (int) (clone $streams)->max('peak_viewers'),
                'avg_viewers_30d' => (int) round((float) (clone $recent)->avg('peak_viewers')),
                'chatters' => $ids->isEmpty() ? 0 : LivecastMessage::query()->whereIn('livecast_id', $ids)->where('kind', LivecastMessage::CHAT)->distinct()->count('user_id'),
            ],
            'streams' => [
                'total' => (clone $streams)->count() + LiveShow::query()->where('host_id', $user->id)->whereNotNull('started_at')->count(),
                'last_30d' => (clone $recent)->count(),
                'hours' => round($minutes / 60, 1),
                'likes' => (int) (clone $streams)->sum('likes_count'),
                'messages' => $ids->isEmpty() ? 0 : LivecastMessage::query()->whereIn('livecast_id', $ids)->where('kind', LivecastMessage::CHAT)->count(),
                'categories' => array_values($categories->map(fn ($total, $name) => ['name' => (string) $name, 'streams' => (int) $total])->all()),
                'recent' => array_values((clone $streams)->latest('started_at')->limit(6)->get()->map(fn (Livecast $l) => [
                    'id' => $l->id,
                    'title' => $l->title,
                    'category' => $l->category,
                    'date' => $l->started_at?->toIso8601String(),
                    'minutes' => $l->started_at ? (int) floor($l->started_at->diffInSeconds($l->ended_at ?? now()) / 60) : 0,
                    'peak_viewers' => (int) $l->peak_viewers,
                    'cover' => $l->cover_path ? asset('storage/'.$l->cover_path) : null,
                ])->all()),
            ],
            'schedule' => array_values(LivecastSchedule::query()->where('host_id', $user->id)->whereNull('livecast_id')
                ->where('starts_at', '>', now())->orderBy('starts_at')->limit(3)->get()
                ->map(fn (LivecastSchedule $s) => ['title' => $s->title, 'category' => $s->category, 'starts_at' => $s->starts_at->toIso8601String()])->all()),
            'moments' => $moments ? [
                'total' => Moment::query()->open()->where('user_id', $user->id)->where('status', 'ready')->count(),
                'likes' => (int) Moment::query()->open()->where('user_id', $user->id)->sum('likes_count'),
                'clip_wins' => app(ClipOfWeek::class)->wins($user),
                'top' => array_values(Moment::query()->open()->with('game')->where('user_id', $user->id)->where('status', 'ready')
                    ->orderByDesc('likes_count')->latest('id')->limit(6)->get()->map(fn (Moment $m) => [
                        'id' => $m->id,
                        'title' => $m->title,
                        'thumbnail' => $m->thumbnail,
                        'likes' => $m->likes_count,
                        'game' => $m->game?->name,
                        'url' => $m->provider === 'upload' ? url('/moments?m='.$m->id) : $m->url,
                    ])->all()),
            ] : null,
            'generated_at' => now()->toIso8601String(),
        ];
    }
}
