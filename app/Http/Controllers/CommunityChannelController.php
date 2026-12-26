<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityChannelCategory;
use App\Models\CommunityLog;
use App\Models\MessageReaction;
use App\Services\ChatCatchUp;
use App\Services\Communities\CommunityChannels;
use App\Services\Communities\ReactionRoles;
use App\Services\Messenger;
use App\Services\MessengerPresenter;
use App\Services\Moderation\ContentFilter;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Канали спільноти: бічна панель із категоріями, текстовий канал (месенджер), «Оголошення»
 * й голосовий канал (голосова кімната). Керують каналами власник і адміністратори спільноти.
 */
class CommunityChannelController extends Controller
{
    public function __construct(
        private readonly CommunityChannels $channels,
        private readonly Messenger $messenger,
        private readonly MessengerPresenter $presenter,
    ) {}

    /** Перший канал, який людина бачить. */
    public function index(Request $request, Community $community): RedirectResponse|Response
    {
        $this->ensure();
        $user = $request->user();
        if (! $community->membershipFor($user)?->isActive() && ! $user->isStaff()) {
            return $this->page($community, null, $request);
        }
        $tree = $this->channels->tree($community, $user);
        $all = array_merge(...array_column($tree['categories'], 'channels'), ...[$tree['uncategorized']]);
        $first = collect($all)->first(fn (array $c) => $c['type'] !== CommunityChannel::VOICE);

        return $first ? redirect("/c/{$community->slug}/channels/{$first['id']}") : $this->page($community, null, $request);
    }

    public function show(Request $request, Community $community, CommunityChannel $channel): Response
    {
        $this->ensure();
        abort_unless($channel->community_id === $community->id, 404);
        $channel->setRelation('community', $community);
        abort_unless($this->channels->canView($channel, $request->user()), 403, 'Цей канал приватний.');

        return $this->page($community, $channel, $request);
    }

    public function store(Request $request, Community $community): RedirectResponse
    {
        $this->authorizeManage($request, $community);
        /** @var array{name: string, type: string, category_id?: int|null, topic?: string|null, is_private?: bool, members?: list<int>} $data */
        $data = $request->validate([
            'name' => ['required', 'string', 'max:40'],
            'type' => ['required', Rule::in(app(Plugins::class)->on('community_forums') ? CommunityChannel::TYPES : array_diff(CommunityChannel::TYPES, [CommunityChannel::FORUM]))],
            'category_id' => ['nullable', 'integer'],
            'topic' => ['nullable', 'string', 'max:200'],
            'is_private' => ['boolean'],
            'members' => ['array', 'max:200'],
            'members.*' => ['integer'],
        ]);
        // Спершу стартові канали, щоб новий не став єдиним і «загальне» не загубилося.
        $this->channels->bootstrap($community);
        $channel = $this->channels->createChannel($community, $data, $request->user());
        CommunityLog::record($community, $request->user(), 'channel.create', null, '#'.$channel->name);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Канал створено.']);

        return redirect("/c/{$community->slug}/channels/{$channel->id}");
    }

    public function update(Request $request, Community $community, CommunityChannel $channel): RedirectResponse
    {
        $this->authorizeManage($request, $community);
        abort_unless($channel->community_id === $community->id, 404);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:40'],
            'category_id' => ['sometimes', 'nullable', 'integer'],
            'topic' => ['sometimes', 'nullable', 'string', 'max:200'],
            'is_private' => ['sometimes', 'boolean'],
            'members' => ['sometimes', 'array', 'max:200'],
            'members.*' => ['integer'],
        ]);
        $this->channels->updateChannel($channel, $data);
        CommunityLog::record($community, $request->user(), 'channel.update', null, '#'.$channel->fresh()?->name);

        return back();
    }

    public function destroy(Request $request, Community $community, CommunityChannel $channel): RedirectResponse
    {
        $this->authorizeManage($request, $community);
        abort_unless($channel->community_id === $community->id, 404);
        abort_if($community->channels()->whereIn('type', CommunityChannel::CHATS)->count() <= 1 && in_array($channel->type, CommunityChannel::CHATS, true), 422, 'У спільноті має лишитися хоча б один текстовий канал.');
        $this->channels->deleteChannel($channel);
        CommunityLog::record($community, $request->user(), 'channel.delete', null, '#'.$channel->name);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Канал видалено.']);

        return redirect("/c/{$community->slug}/channels");
    }

    /** Повідомлення «реакція — роль» у текстовий канал чи «Оголошення» (керівники спільноти). */
    public function rolePick(Request $request, Community $community, CommunityChannel $channel, ReactionRoles $roles): JsonResponse
    {
        $this->ensure();
        app(Plugins::class)->ensure('community_roles');
        app(Plugins::class)->ensure('message_reactions');
        $user = $request->user();
        abort_unless($channel->community_id === $community->id && $channel->conversation !== null, 404);
        $channel->setRelation('community', $community);
        abort_unless(((bool) $community->membershipFor($user)?->isManager() || $user->isStaff()) && $this->channels->canPost($channel, $user), 403);
        $data = $request->validate([
            'text' => ['required', 'string', 'min:2', 'max:1000'],
            'items' => ['required', 'array', 'min:1', 'max:'.count(MessageReaction::EMOJI)],
            'items.*.emoji' => ['required', 'string', 'distinct', Rule::in(MessageReaction::EMOJI)],
            'items.*.role_id' => ['required', 'integer', 'distinct'],
        ], ['items.*.emoji.distinct' => 'Одна реакція — одна роль.', 'items.*.role_id.distinct' => 'Роль уже є в списку.'], ['text' => 'текст', 'items' => 'ролі']);
        $items = $roles->items($community, array_values(array_map(fn (array $i) => ['emoji' => (string) $i['emoji'], 'role_id' => (int) $i['role_id']], $data['items'])));
        $this->channels->open($channel, $user);
        $message = $this->messenger->sendRolePick($channel->conversation, $user, (string) app(ContentFilter::class)->clean(trim($data['text'])), $items);
        CommunityLog::record($community, $user, 'channel.role_pick', null, '#'.$channel->name);

        return response()->json(['message' => 'Вибір ролей надіслано в канал.', 'id' => $message->id], 201);
    }

    public function storeCategory(Request $request, Community $community): RedirectResponse
    {
        $this->authorizeManage($request, $community);
        $data = $request->validate(['name' => ['required', 'string', 'max:40']]);
        $this->channels->createCategory($community, $data['name']);
        CommunityLog::record($community, $request->user(), 'category.create', null, trim($data['name']));

        return back();
    }

    public function updateCategory(Request $request, Community $community, CommunityChannelCategory $category): RedirectResponse
    {
        $this->authorizeManage($request, $community);
        abort_unless($category->community_id === $community->id, 404);
        $data = $request->validate(['name' => ['required', 'string', 'max:40']]);
        $old = $category->name;
        $category->update(['name' => trim($data['name'])]);
        CommunityLog::record($community, $request->user(), 'category.update', null, $old.' → '.trim($data['name']));

        return back();
    }

    public function destroyCategory(Request $request, Community $community, CommunityChannelCategory $category): RedirectResponse
    {
        $this->authorizeManage($request, $community);
        abort_unless($category->community_id === $community->id, 404);
        $this->channels->deleteCategory($category);
        CommunityLog::record($community, $request->user(), 'category.delete', null, $category->name);

        return back();
    }

    /** Новий порядок після перетягування: категорії й канали в кожній. */
    public function reorder(Request $request, Community $community): RedirectResponse
    {
        $this->authorizeManage($request, $community);
        $data = $request->validate([
            'categories' => ['present', 'array'],
            'categories.*' => ['integer'],
            'groups' => ['present', 'array'],
            'groups.*.category_id' => ['nullable', 'integer'],
            'groups.*.channels' => ['present', 'array'],
            'groups.*.channels.*' => ['integer'],
        ]);
        $groups = array_values(array_map(fn (array $group) => [
            'category_id' => isset($group['category_id']) ? (int) $group['category_id'] : null,
            'channels' => array_values(array_map('intval', $group['channels'])),
        ], $data['groups']));
        $this->channels->reorder($community, array_values(array_map('intval', $data['categories'])), $groups);

        return back();
    }

    /** Учасники для вибору в приватний канал. */
    public function members(Request $request, Community $community): JsonResponse
    {
        $this->authorizeManage($request, $community);

        return response()->json(['members' => $this->channels->memberOptions($community, trim((string) $request->query('q', '')))]);
    }

    private function page(Community $community, ?CommunityChannel $channel, Request $request): Response
    {
        $user = $request->user();
        $membership = $community->membershipFor($user);
        $joined = (bool) $membership?->isActive() || $user->isStaff();
        $props = [
            'community' => [...$community->toCard(), 'members_count' => $community->members_count],
            'joined' => $joined,
            'can_manage' => $this->channels->canManage($community, $user),
            // Надіслати «роль за реакцією» може керівник там, де може писати.
            'can_pick_roles' => $channel?->conversation_id !== null && ((bool) $membership?->isManager() || $user->isStaff())
                && app(Plugins::class)->on('community_roles') && app(Plugins::class)->on('message_reactions') && $this->channels->canPost($channel, $user),
            'tree' => $joined ? $this->channels->tree($community, $user) : ['categories' => [], 'uncategorized' => []],
            'channel' => null,
            'active' => null,
            'history' => null,
        ];
        if ($channel !== null) {
            $channel->loadMissing('voiceRoom.participants.user');
            $props['channel'] = [
                ...$this->channels->card($channel),
                'members' => $channel->is_private ? array_values($channel->members()->get()->map->toCard()->all()) : [],
            ];
            $me = $this->channels->open($channel, $user);
            $conversation = $channel->conversation;
            if ($me !== null && $conversation !== null) {
                $details = $this->presenter->details($conversation, $user, $me, $this->messenger);
                $props['active'] = [
                    ...$details,
                    'title' => $channel->name,
                    'can_write' => $this->channels->canPost($channel, $user),
                    'locked_text' => $channel->type === CommunityChannel::ANNOUNCEMENT ? 'В оголошеннях пишуть лише адміністратори спільноти.' : null,
                    'catch_up' => app(ChatCatchUp::class)->for($conversation, $user, $me->last_read_message_id),
                ];
                $props['history'] = $this->presenter->opening($conversation, $user, $details['unread_mark']);
            }
        }

        return Inertia::render('communities/channels', $props);
    }

    private function authorizeManage(Request $request, Community $community): void
    {
        $this->ensure();
        abort_unless($this->channels->canManage($community, $request->user()), 403);
    }

    private function ensure(): void
    {
        app(Plugins::class)->ensure('community_channels');
    }
}
