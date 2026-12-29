<?php

namespace App\Services;

use App\Models\Post;
use App\Models\PostHide;
use App\Models\User;
use App\Models\UserBlock;
use App\Models\UserMute;
use App\Services\Feed\FeedTaste;
use Illuminate\Database\Eloquent\Builder;

/** Приховує зі стрічки конкретні записи, заглушених людей і авторів, яких позначили «не цікаво». */
class FeedSignals
{
    /**
     * @param  Builder<Post>  $query
     */
    public function apply(Builder $query, User $viewer, bool $discover = false, bool $everywhere = false): void
    {
        $query->whereNotIn('id', PostHide::query()->where('user_id', $viewer->id)->select('post_id'));
        $blocked = UserBlock::query()->where('user_id', $viewer->id)->select('blocked_id');
        $query->whereNotIn('author_id', $blocked)->where(fn (Builder $q) => $q->whereNull('coauthor_id')->orWhereNotIn('coauthor_id', $blocked));
        $query->whereNotIn('author_id', UserMute::query()->where('user_id', $viewer->id)->select('muted_id'));
        if ($discover) {
            $query->whereNotIn('author_id', PostHide::query()->where('user_id', $viewer->id)->where('scope', 'author')->select('author_id'));
        }
        app(FeedTaste::class)->apply($query, $viewer, $everywhere);
    }
}
