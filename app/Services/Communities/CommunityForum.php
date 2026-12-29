<?php

namespace App\Services\Communities;

use App\Models\CommunityChannel;
use App\Models\CommunityTopic;
use App\Models\CommunityTopicReply;
use App\Models\User;
use App\Notifications\AccountNotice;
use App\Notifications\Mention;
use App\Services\Mentions;
use App\Services\Moderation\ContentFilter;
use Illuminate\Support\Facades\DB;

/**
 * Форум-канал спільноти: теми з відповідями. Хто бачить канал — читає й пише;
 * закріплюють, закривають і прибирають чуже ті, хто керує каналами.
 */
class CommunityForum
{
    public function __construct(
        private readonly CommunityChannels $channels,
        private readonly ContentFilter $filter,
        private readonly Mentions $mentions,
        private readonly RoleMentions $roles,
    ) {}

    /**
     * @return array{data: list<array<string, mixed>>, page: int, last: int, total: int}
     */
    public function topics(CommunityChannel $channel, User $viewer, string $sort = 'active', ?string $q = null): array
    {
        $manage = $this->channels->canManage($channel->community, $viewer);
        $page = CommunityTopic::query()->with('user')->where('channel_id', $channel->id)
            ->when($q !== null && $q !== '', fn ($query) => $query->where('title', 'like', '%'.str_replace(['%', '_'], ['\%', '\_'], (string) $q).'%'))
            ->orderByDesc('is_pinned')
            ->when($sort === 'new', fn ($query) => $query->orderByDesc('id'), fn ($query) => $query->orderByDesc('active_at')->orderByDesc('id'))
            ->paginate(20);

        return [
            'data' => array_values($page->getCollection()->map(fn (CommunityTopic $t) => $this->card($t, $viewer, $manage))->all()),
            'page' => $page->currentPage(), 'last' => $page->lastPage(), 'total' => $page->total(),
        ];
    }

    /**
     * @return array{topic: array<string, mixed>, replies: array{data: list<array<string, mixed>>, page: int, last: int, total: int}, can_reply: bool}
     */
    public function topic(CommunityChannel $channel, CommunityTopic $topic, User $viewer): array
    {
        $manage = $this->channels->canManage($channel->community, $viewer);
        $topic->loadMissing('user');
        $page = $topic->replies()->with('user')->orderBy('id')->paginate(50);
        $parents = CommunityTopicReply::query()->with('user')->whereIn('id', $page->getCollection()->pluck('parent_id')->filter()->unique()->all())->get()->keyBy('id');

        return [
            'topic' => [...$this->card($topic, $viewer, $manage), 'body' => $topic->body],
            'replies' => [
                'data' => array_values($page->getCollection()->map(fn (CommunityTopicReply $r) => [
                    'id' => $r->id,
                    'body' => $r->body,
                    'user' => $r->user?->toCard(),
                    'created_at' => $r->created_at->toIso8601String(),
                    'parent' => ($p = $parents->get($r->parent_id)) !== null ? ['id' => $p->id, 'author' => $p->user?->name, 'body' => mb_substr($p->body, 0, 140)] : null,
                    'can_delete' => $r->user_id === $viewer->id || $manage,
                ])->all()),
                'page' => $page->currentPage(), 'last' => $page->lastPage(), 'total' => $page->total(),
            ],
            'can_reply' => $this->channels->canPost($channel, $viewer) && (! $topic->is_locked || $manage),
        ];
    }

    public function create(CommunityChannel $channel, User $author, string $title, ?string $body): CommunityTopic
    {
        abort_unless($this->channels->canPost($channel, $author), 403);
        $this->filter->ensureCanPost($author);
        $topic = CommunityTopic::query()->create([
            'community_id' => $channel->community_id,
            'channel_id' => $channel->id,
            'user_id' => $author->id,
            'title' => (string) $this->filter->clean(trim($title)),
            'body' => filled($body) ? $this->filter->clean(trim((string) $body)) : null,
            'active_at' => now(),
        ]);
        $this->notifyMentions($channel, $topic, $author, $topic->title.' '.$topic->body);

        return $topic->load('user');
    }

    public function reply(CommunityChannel $channel, CommunityTopic $topic, User $author, string $body, ?int $parentId): CommunityTopicReply
    {
        abort_unless($this->channels->canPost($channel, $author), 403);
        abort_if($topic->is_locked && ! $this->channels->canManage($channel->community, $author), 403, 'Тему закрито — нові відповіді не приймаються.');
        $this->filter->ensureCanPost($author);
        $parent = $parentId === null ? null : $topic->replies()->with('user')->whereKey($parentId)->first();
        $reply = DB::transaction(function () use ($topic, $author, $body, $parent) {
            $reply = $topic->replies()->create(['user_id' => $author->id, 'parent_id' => $parent?->id, 'body' => (string) $this->filter->clean(trim($body))]);
            $topic->increment('replies_count', 1, ['active_at' => now()]);

            return $reply;
        });
        $told = $this->notifyMentions($channel, $topic, $author, $reply->body);
        // Автор теми й той, кому відповіли (по одному разу, не самому собі й не тому, кого вже згадали).
        $watchers = collect([$topic->loadMissing('user')->user, $parent?->user])->filter()->unique('id');
        foreach ($watchers as $user) {
            if ($user->id !== $author->id && ! in_array($user->id, $told, true) && $this->channels->canView($channel, $user)) {
                $user->notify(new AccountNotice('community_topic', $author, 'Нова відповідь у темі «'.$topic->title.'»', mb_substr($reply->body, 0, 80), $this->url($channel, $topic)));
            }
        }

        return $reply;
    }

    public function removeReply(CommunityTopic $topic, CommunityTopicReply $reply): void
    {
        DB::transaction(function () use ($topic, $reply) {
            $reply->delete();
            $topic->forceFill(['replies_count' => $topic->replies()->count()])->save();
        });
    }

    public function url(CommunityChannel $channel, CommunityTopic $topic): string
    {
        return "/c/{$channel->community->slug}/channels/{$channel->id}?topic={$topic->id}";
    }

    /**
     * Найсвіжіші теми форумів моїх спільнот для лобі: відкриті канали, активність за добу.
     *
     * @return list<array<string, mixed>>
     */
    public function nowFor(User $user): array
    {
        return array_values(CommunityTopic::query()->with('user')
            ->join('community_channels as ch', 'ch.id', '=', 'community_topics.channel_id')
            ->join('communities as c', 'c.id', '=', 'community_topics.community_id')
            ->join('community_members as m', fn ($join) => $join->on('m.community_id', '=', 'c.id')->where('m.user_id', $user->id)->where('m.status', 'active'))
            ->whereNull('c.deleted_at')->where('ch.is_private', false)
            ->where('community_topics.is_locked', false)->where('community_topics.active_at', '>=', now()->subDay())
            ->orderByDesc('community_topics.active_at')->limit(2)
            ->get(['community_topics.*', 'c.name as community_name', 'c.slug as community_slug'])
            ->map(fn (CommunityTopic $t) => [
                'id' => $t->id,
                'title' => $t->title,
                'community' => (string) $t->getAttribute('community_name'),
                'replies' => $t->replies_count,
                'user' => $t->user?->toCard(),
                'href' => '/c/'.$t->getAttribute('community_slug').'/channels/'.$t->channel_id.'?topic='.$t->id,
            ])->all());
    }

    /**
     * @return list<int> кого сповістили
     */
    private function notifyMentions(CommunityChannel $channel, CommunityTopic $topic, User $author, string $text): array
    {
        if (! str_contains($text, '@')) {
            return [];
        }
        $url = $this->url($channel, $topic);
        $told = [];
        foreach ($this->mentions->people($text, $author) as $user) {
            if ($this->channels->canView($channel, $user)) {
                $user->notify(new Mention($author, $url, mb_substr($text, 0, 80)));
                $told[] = $user->id;
            }
        }
        $this->roles->notify($channel->community, $channel, $author, $text, $url);

        return $told;
    }

    /**
     * @return array<string, mixed>
     */
    private function card(CommunityTopic $topic, User $viewer, bool $manage): array
    {
        return [
            'id' => $topic->id,
            'title' => $topic->title,
            'excerpt' => $topic->body !== null ? mb_substr($topic->body, 0, 180) : null,
            'user' => $topic->user?->toCard(),
            'is_pinned' => $topic->is_pinned,
            'is_locked' => $topic->is_locked,
            'replies_count' => $topic->replies_count,
            'created_at' => $topic->created_at->toIso8601String(),
            'active_at' => $topic->active_at->toIso8601String(),
            'can_edit' => $topic->user_id === $viewer->id,
            'can_moderate' => $manage,
            'can_delete' => $topic->user_id === $viewer->id || $manage,
        ];
    }
}
