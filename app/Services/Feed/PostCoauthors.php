<?php

namespace App\Services\Feed;

use App\Models\Post;
use App\Models\PostCoauthorInvite;
use App\Models\User;
use App\Models\UserBlock;
use App\Notifications\PostInteraction;
use App\Services\FriendshipService;
use App\Services\ReactionDigest;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Спільний пост: автор кличе одного друга, той погоджується — запис стоїть на обох сторінках і його бачать друзі обох.
 * Редагує й видаляє лише автор; співавтор може вийти будь-коли.
 */
class PostCoauthors
{
    public const PLUGIN = 'post_coauthors';

    public function __construct(private readonly Plugins $plugins, private readonly FriendshipService $friends) {}

    /** Чи може автор покликати когось: опублікований запис на своїй стіні, який бачать усі або друзі. */
    public function invitable(Post $post, ?User $viewer): bool
    {
        return $viewer !== null && $viewer->id === $post->author_id && $this->plugins->on(self::PLUGIN) && $post->coauthor_id === null
            && $post->wall_type === $viewer->getMorphClass() && (int) $post->wall_id === $viewer->id
            && ! $post->is_draft && ! $post->is_pending && ! $post->publish_at?->isFuture() && $post->archived_at === null && ! $post->subscribers_only
            && in_array($post->visibility, [Post::VISIBILITY_PUBLIC, Post::VISIBILITY_FRIENDS], true);
    }

    /**
     * Друзі, яких можна покликати.
     *
     * @return Collection<int, User>
     */
    public function candidates(User $author, string $q): Collection
    {
        return $this->friends->friendsQuery($author)->whereNull('banned_at')->whereNull('frozen_at')
            ->when($q !== '', fn ($query) => $query->where(fn ($w) => $w->where('name', 'like', '%'.addcslashes($q, '%_\\').'%')->orWhere('username', 'like', '%'.addcslashes($q, '%_\\').'%')))
            ->orderBy('name')->limit(30)->get();
    }

    public function invite(Post $post, User $author, User $friend): void
    {
        abort_unless($this->invitable($post, $author), 422, 'До цього запису покликати співавтора не можна.');
        abort_unless($this->canJoin($author, $friend), 422, 'Покликати можна лише друга.');
        $invite = PostCoauthorInvite::query()->where('post_id', $post->id)->first();
        if ($invite?->user_id === $friend->id) {
            return;
        }
        PostCoauthorInvite::query()->updateOrCreate(['post_id' => $post->id], ['user_id' => $friend->id]);
        $friend->notify(new PostInteraction(PostInteraction::COAUTHOR, $author, $post, $post->spoiler ? 'Спойлер' : str((string) $post->body)->limit(80)->value()));
    }

    public function accept(Post $post, User $user): void
    {
        DB::transaction(function () use ($post, $user) {
            $invite = PostCoauthorInvite::query()->where('post_id', $post->id)->where('user_id', $user->id)->lockForUpdate()->first();
            abort_if($invite === null, 404, 'Запрошення вже скасовано.');
            $invite->delete();
            // Поки людина думала, автор міг закрити запис, сховати його в архів або видалити її з друзів.
            abort_unless($post->author !== null && $this->invitable($post->refresh(), $post->author) && $this->canJoin($post->author, $user), 422, 'Автор змінив запис, тож приєднатися вже не можна.');
            $post->forceFill(['coauthor_id' => $user->id])->save();
        });
        $post->author->notify(new PostInteraction(PostInteraction::COAUTHOR_YES, $user, $post));
    }

    /** Автор скасовує запрошення чи прибирає співавтора; співавтор виходить або відмовляється. */
    public function remove(Post $post, User $user): void
    {
        $author = $post->author_id === $user->id;
        abort_unless($author || $post->coauthor_id === $user->id || $this->invited($post, $user), 403);
        PostCoauthorInvite::query()->where('post_id', $post->id)->delete();
        $post->forceFill(['coauthor_id' => null])->save();
    }

    public function invited(Post $post, User $user): bool
    {
        return PostCoauthorInvite::query()->where('post_id', $post->id)->where('user_id', $user->id)->exists();
    }

    /** Реакції й коментарі спільні, тож і сповіщення про них — обом. */
    public function tell(Post $post, PostInteraction $notification): void
    {
        $user = $post->coauthor_id !== null && $this->plugins->on(self::PLUGIN) ? $post->coauthor : null;
        if ($user !== null && $user->isNot($notification->actor)) {
            app(ReactionDigest::class)->record($user, $notification);
        }
    }

    /** Одна людина заблокувала другу — спільних записів у них більше немає. */
    public static function split(int $a, int $b): void
    {
        $pair = fn ($query, string $second) => $query->where(fn ($q) => $q->where(fn ($w) => $w->where('author_id', $a)->where($second, $b))->orWhere(fn ($w) => $w->where('author_id', $b)->where($second, $a)));
        $pair(Post::query()->withTrashed(), 'coauthor_id')->update(['coauthor_id' => null]);
        PostCoauthorInvite::query()->where(fn ($q) => $q
            ->where(fn ($w) => $w->where('user_id', $b)->whereIn('post_id', Post::query()->withTrashed()->where('author_id', $a)->select('id')))
            ->orWhere(fn ($w) => $w->where('user_id', $a)->whereIn('post_id', Post::query()->withTrashed()->where('author_id', $b)->select('id'))))->delete();
    }

    private function canJoin(User $author, User $friend): bool
    {
        return $this->friends->status($author, $friend) === FriendshipService::FRIENDS && ! UserBlock::either($author, $friend) && ! $friend->isBanned() && ! $friend->isFrozen();
    }
}
