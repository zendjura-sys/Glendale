<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityLog;
use App\Models\CommunityTopic;
use App\Models\CommunityTopicReply;
use App\Services\Communities\CommunityChannels;
use App\Services\Communities\CommunityForum;
use App\Services\Moderation\ContentFilter;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Форум-канал спільноти: список тем, тема з відповідями, закріплення й закриття (сайт і застосунок). */
class CommunityForumController extends Controller
{
    public function __construct(private readonly CommunityForum $forum, private readonly CommunityChannels $channels) {}

    public function index(Request $request, Community $community, CommunityChannel $channel): JsonResponse
    {
        $this->guard($request, $community, $channel);
        $data = $request->validate(['sort' => ['nullable', Rule::in(['active', 'new'])], 'q' => ['nullable', 'string', 'max:80']]);

        return response()->json([
            'topics' => $this->forum->topics($channel, $request->user(), $data['sort'] ?? 'active', isset($data['q']) ? trim($data['q']) : null),
            'channel' => ['id' => $channel->id, 'name' => $channel->name, 'topic' => $channel->topic, 'is_private' => $channel->is_private],
            'can_create' => $this->channels->canPost($channel, $request->user()),
        ]);
    }

    public function show(Request $request, Community $community, CommunityChannel $channel, CommunityTopic $topic): JsonResponse
    {
        $this->guard($request, $community, $channel, $topic);

        return response()->json($this->forum->topic($channel, $topic, $request->user()));
    }

    public function store(Request $request, Community $community, CommunityChannel $channel): JsonResponse
    {
        $this->guard($request, $community, $channel);
        $data = $request->validate(['title' => ['required', 'string', 'min:4', 'max:160'], 'body' => ['nullable', 'string', 'max:10000']], [], ['title' => 'назва теми', 'body' => 'текст']);
        $topic = $this->forum->create($channel, $request->user(), $data['title'], $data['body'] ?? null);

        return response()->json(['id' => $topic->id, 'message' => 'Тему створено.'], 201);
    }

    public function reply(Request $request, Community $community, CommunityChannel $channel, CommunityTopic $topic): JsonResponse
    {
        $this->guard($request, $community, $channel, $topic);
        $data = $request->validate(['body' => ['required', 'string', 'max:5000'], 'parent_id' => ['nullable', 'integer']], [], ['body' => 'відповідь']);
        $reply = $this->forum->reply($channel, $topic, $request->user(), $data['body'], isset($data['parent_id']) ? (int) $data['parent_id'] : null);

        return response()->json(['id' => $reply->id], 201);
    }

    /** Автор править назву й текст; ті, хто керує каналами, закріплюють і закривають. */
    public function update(Request $request, Community $community, CommunityChannel $channel, CommunityTopic $topic): JsonResponse
    {
        $this->guard($request, $community, $channel, $topic);
        $user = $request->user();
        $data = $request->validate([
            'title' => ['sometimes', 'string', 'min:4', 'max:160'], 'body' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'pinned' => ['sometimes', 'boolean'], 'locked' => ['sometimes', 'boolean'],
        ], [], ['title' => 'назва теми', 'body' => 'текст']);
        $manage = $this->channels->canManage($community, $user);
        $filter = app(ContentFilter::class);
        if (isset($data['title']) || array_key_exists('body', $data)) {
            abort_unless($topic->user_id === $user->id, 403);
            abort_if($topic->is_locked && ! $manage, 403, 'Тему закрито.');
            if (isset($data['title'])) {
                $topic->title = (string) $filter->clean(trim($data['title']));
            }
            if (array_key_exists('body', $data)) {
                $topic->body = filled($data['body']) ? $filter->clean(trim((string) $data['body'])) : null;
            }
        }
        foreach (['pinned' => 'topic.pin', 'locked' => 'topic.lock'] as $key => $action) {
            if (isset($data[$key])) {
                abort_unless($manage, 403);
                $topic->setAttribute('is_'.$key, (bool) $data[$key]);
                CommunityLog::record($community, $user, $action, null, ($data[$key] ? '+ ' : '− ').$topic->title);
            }
        }
        $topic->save();

        return response()->json(['message' => 'Збережено.']);
    }

    public function destroy(Request $request, Community $community, CommunityChannel $channel, CommunityTopic $topic): JsonResponse
    {
        $this->guard($request, $community, $channel, $topic);
        $user = $request->user();
        $own = $topic->user_id === $user->id;
        abort_unless($own || $this->channels->canManage($community, $user), 403);
        $topic->delete();
        if (! $own) {
            CommunityLog::record($community, $user, 'topic.delete', $topic->user, $topic->title);
        }

        return response()->json(['message' => 'Тему видалено.']);
    }

    public function destroyReply(Request $request, Community $community, CommunityChannel $channel, CommunityTopic $topic, CommunityTopicReply $reply): JsonResponse
    {
        $this->guard($request, $community, $channel, $topic);
        abort_unless($reply->topic_id === $topic->id, 404);
        $reply->load('user');
        $user = $request->user();
        $own = $reply->user_id === $user->id;
        abort_unless($own || $this->channels->canManage($community, $user), 403);
        $this->forum->removeReply($topic, $reply);
        if (! $own) {
            CommunityLog::record($community, $user, 'topic.reply_delete', $reply->user, $topic->title);
        }

        return response()->json(['message' => 'Відповідь видалено.']);
    }

    private function guard(Request $request, Community $community, CommunityChannel $channel, ?CommunityTopic $topic = null): void
    {
        app(Plugins::class)->ensure('community_channels');
        app(Plugins::class)->ensure('community_forums');
        abort_unless($channel->community_id === $community->id && $channel->isForum(), 404);
        abort_if($topic !== null && $topic->channel_id !== $channel->id, 404);
        $channel->setRelation('community', $community);
        abort_unless($this->channels->canView($channel, $request->user()), 403, 'Цей канал приватний.');
        $topic?->load('user');
    }
}
