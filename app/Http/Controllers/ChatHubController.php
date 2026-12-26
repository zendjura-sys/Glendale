<?php

namespace App\Http\Controllers;

use App\Models\CommunityChannel;
use App\Models\Conversation;
use App\Models\User;
use App\Services\ChatCatchUp;
use App\Services\Communities\CommunityChannels;
use App\Services\FriendshipService;
use App\Services\Hub\ChatSections;
use App\Services\Hub\HubSpaces;
use App\Services\Messenger;
use App\Services\MessengerPresenter;
use App\Services\Voice\Calls;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * «Хаб»: рейка просторів (сім’ї, клани, гільдії, спільноти) + кімнати всередині + особисті чати.
 * Сторінка на сайті й JSON для застосунку/ПК (`hub/data`, `hub/spaces/{space}`).
 */
class ChatHubController extends Controller
{
    public function __construct(
        private readonly HubSpaces $spaces,
        private readonly Messenger $messenger,
        private readonly MessengerPresenter $presenter,
    ) {}

    public function show(Request $request, Calls $calls, ?string $space = null): Response|RedirectResponse
    {
        app(Plugins::class)->ensure('hub');
        $user = $request->user();
        $tree = null;
        if ($space !== null && $space !== 'dm') {
            [$kind, $id] = $this->parse($space);
            $tree = $this->spaces->tree($user, $kind, $id);
            if ($tree === null) {
                return redirect('/hub');
            }
        }

        $active = null;
        $history = null;
        $roomId = $request->integer('room') ?: null;
        if ($roomId === null && $tree !== null) {
            foreach ($tree['categories'] as $category) {
                foreach ($category['rooms'] as $room) {
                    if (! in_array($room['type'], ['voice', 'forum'], true) && $room['id']) {
                        $roomId = (int) $room['id'];
                        break 2;
                    }
                }
            }
        }
        if ($roomId !== null) {
            $conversation = Conversation::query()->find($roomId);
            // Текстовий канал спільноти: людина стає учасником його бесіди, як на сторінці каналу.
            if ($conversation?->community_channel_id && ($channel = CommunityChannel::query()->find($conversation->community_channel_id))) {
                app(CommunityChannels::class)->open($channel, $user);
            }
            $me = $conversation?->participantFor($user);
            if ($conversation !== null && $me !== null) {
                $details = $this->presenter->details($conversation, $user, $me, $this->messenger);
                $active = [
                    ...$details,
                    ...$calls->forViewer($conversation, $user),
                    'catch_up' => app(ChatCatchUp::class)->for($conversation, $user, $me->last_read_message_id),
                ];
                $history = $this->presenter->opening($conversation, $user, $details['unread_mark']);
            }
        }

        return Inertia::render('hub/index', [
            'rail' => $this->spaces->rail($user),
            'space' => $tree,
            'conversations' => $tree === null ? $this->direct($user, $roomId) : [],
            'requests' => $tree === null ? $this->presenter->requests($user, $this->messenger) : [],
            'friends' => $tree === null ? $this->friends($user) : [],
            'active' => $active,
            'history' => $history,
        ]);
    }

    /** Рейка й особисті чати (застосунок, ПК). */
    public function data(Request $request): JsonResponse
    {
        app(Plugins::class)->ensure('hub');
        $user = $request->user();

        return response()->json([
            'rail' => $this->spaces->rail($user),
            'conversations' => $this->direct($user),
            'requests' => $this->presenter->requests($user, $this->messenger),
            'friends' => $this->friends($user),
        ]);
    }

    /** Розділи й підрозділи для # у будь-якому чаті (у режимі людини). */
    public function sections(Request $request, ChatSections $sections): JsonResponse
    {
        return response()->json(['sections' => $sections->for($request->user())]);
    }

    public function space(Request $request, string $space): JsonResponse
    {
        app(Plugins::class)->ensure('hub');
        [$kind, $id] = $this->parse($space);
        $tree = $this->spaces->tree($request->user(), $kind, $id);
        abort_if($tree === null, 404);

        return response()->json(['space' => $tree]);
    }

    /**
     * @return array{0: string, 1: int}
     */
    private function parse(string $space): array
    {
        abort_unless(preg_match('/^('.implode('|', HubSpaces::KINDS).')-(\d+)$/', $space, $m) === 1, 404);

        return [$m[1], (int) $m[2]];
    }

    /**
     * Особисті й звичайні групові чати — без чатів сімей, кланів, гільдій і каналів спільнот.
     *
     * @return list<array<string, mixed>>
     */
    private function direct(User $user, ?int $include = null): array
    {
        $skip = $this->spaces->spaceConversationIds($user);

        return array_values(array_filter(
            $this->presenter->inbox($user, $this->messenger, $include),
            fn (array $c) => ! in_array((int) $c['id'], $skip, true),
        ));
    }

    /**
     * Друзі онлайн і в грі — стрічка вгорі особистих чатів.
     *
     * @return list<array<string, mixed>>
     */
    private function friends(User $user): array
    {
        $ids = app(FriendshipService::class)->friendIds($user);
        if ($ids === []) {
            return [];
        }
        $out = [];
        $people = User::query()->whereIn('id', $ids)->where('last_seen_at', '>=', now()->subMinutes(5))->orderByDesc('playing_until')->limit(20)->get();
        foreach ($people as $friend) {
            if ($friend->hiddenFrom($user)) {
                continue;
            }
            $out[] = [...$friend->toCard(), 'playing' => $friend->playing()];
        }

        return $out;
    }
}
