<?php

namespace App\Http\Controllers;

use App\Models\GtaServer;
use App\Models\RpCharacter;
use App\Models\ServerQuest;
use App\Models\ServerWhitelistApp;
use App\Models\User;
use App\Services\Ai\AiException;
use App\Services\Servers\ServerAnalytics;
use App\Services\Servers\ServerBackstory;
use App\Services\Servers\ServerCommunity;
use App\Services\Servers\ServerPartnerships;
use App\Services\Servers\ServerQuests;
use App\Services\Servers\ServerSchedules;
use App\Services\Servers\ServerWhitelist;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Кабінет власника сервера (заявки, баги, петиції, квести, аналітика), вайтлист, квести й ШІ-квента. */
class ServerOwnerController extends Controller
{
    public function __construct(
        private readonly ServerCommunity $community,
        private readonly ServerWhitelist $whitelist,
        private readonly ServerQuests $quests,
    ) {}

    public function manage(Request $request, GtaServer $server): Response
    {
        $user = $this->user($request);
        abort_unless($this->community->manages($server, $user), 403);
        $plugins = app(Plugins::class);

        return Inertia::render('servers/manage', [
            'server' => ['id' => $server->id, 'name' => $server->name, 'slug' => $server->slug, 'icon_url' => $server->icon_url, 'status' => $server->status],
            'hub' => $this->community->hub($server, $user),
            'whitelist' => $plugins->on('server_whitelist') ? $this->whitelist->forManage($server) : null,
            'quests' => $plugins->on('server_quests') ? $this->quests->forManage($server) : null,
            'kinds' => ServerQuest::KINDS,
            'partnership' => app(ServerPartnerships::class)->card($server, $user),
            'schedule' => $server->owner_id === $user->id ? app(ServerSchedules::class)->card($server, $user) : null,
            'analytics' => app(ServerAnalytics::class)->summary($server),
            'tab' => $request->string('tab')->toString() ?: 'overview',
        ]);
    }

    public function whitelistSettings(Request $request, GtaServer $server): JsonResponse
    {
        $data = $request->validate([
            'open' => ['required', 'boolean'],
            'questions' => ['present', 'array', 'max:'.ServerWhitelist::MAX_QUESTIONS],
            'questions.*' => ['nullable', 'string', 'max:200'],
        ]);
        $this->whitelist->configure($server, $this->user($request), (bool) $data['open'], array_values(array_map('strval', array_filter($data['questions'], 'is_string'))));

        return response()->json(['ok' => true]);
    }

    public function whitelistApply(Request $request, GtaServer $server): JsonResponse
    {
        $data = $request->validate([
            'character_name' => ['required', 'string', 'max:60'],
            'answers' => ['present', 'array', 'max:'.ServerWhitelist::MAX_QUESTIONS],
            'answers.*' => ['nullable', 'string', 'max:1500'],
        ]);
        $app = $this->whitelist->apply($server, $this->user($request), $data['character_name'], array_values(array_map(fn ($a) => (string) $a, $data['answers'])));

        return response()->json(['id' => $app->id, 'status' => $app->status], 201);
    }

    public function whitelistDecide(Request $request, GtaServer $server, ServerWhitelistApp $app): JsonResponse
    {
        abort_unless($app->gta_server_id === $server->id, 404);
        $data = $request->validate(['approve' => ['required', 'boolean'], 'note' => ['nullable', 'string', 'max:300']]);
        $app->setRelation('server', $server);
        $this->whitelist->decide($app, $this->user($request), (bool) $data['approve'], $data['note'] ?? null);

        return response()->json(['ok' => true]);
    }

    public function questStore(Request $request, GtaServer $server): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:600'],
            'kind' => ['required', Rule::in(array_keys(ServerQuest::KINDS))],
            'target' => ['nullable', 'integer', 'between:1,60'],
            'code' => ['nullable', 'required_if:kind,code', 'string', 'max:40'],
            'xp' => ['nullable', 'integer', 'between:5,'.ServerQuests::MAX_XP],
            'reward' => ['nullable', 'string', 'max:120'],
            'ends_at' => ['nullable', 'date', 'after_or_equal:today'],
        ]);
        /** @var array{title: string, description?: string|null, kind: string, target?: int|null, code?: string|null, xp?: int|null, reward?: string|null, ends_at?: string|null} $data */
        $quest = $this->quests->create($server, $this->user($request), $data);

        return response()->json(['id' => $quest->id], 201);
    }

    public function questToggle(Request $request, GtaServer $server, ServerQuest $quest): JsonResponse
    {
        abort_unless($quest->gta_server_id === $server->id, 404);
        $data = $request->validate(['active' => ['required', 'boolean']]);
        $quest->setRelation('server', $server);
        $this->quests->toggle($quest, $this->user($request), (bool) $data['active']);

        return response()->json(['ok' => true]);
    }

    public function questCode(Request $request, GtaServer $server, ServerQuest $quest): JsonResponse
    {
        abort_unless($quest->gta_server_id === $server->id, 404);
        $data = $request->validate(['code' => ['required', 'string', 'max:40']]);
        $quest->setRelation('server', $server);

        return response()->json(['ok' => $this->quests->enterCode($quest, $this->user($request), $data['code'])]);
    }

    public function backstory(Request $request, GtaServer $server, ServerBackstory $backstory): JsonResponse
    {
        app(Plugins::class)->ensure('server_backstory');
        $data = $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'age' => ['nullable', 'integer', 'between:14,120'],
            'occupation' => ['nullable', 'string', 'max:80'],
            'traits' => ['nullable', 'string', 'max:800'],
            'answers' => ['nullable', 'array', 'max:'.ServerWhitelist::MAX_QUESTIONS],
            'answers.*' => ['nullable', 'string', 'max:1500'],
        ]);
        try {
            /** @var array{name: string, age?: int|null, occupation?: string|null, traits?: string|null, answers?: list<string>} $data */
            return response()->json($backstory->write($server, $this->user($request), $data));
        } catch (AiException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }
    }

    public function backstorySave(Request $request, GtaServer $server, ServerBackstory $backstory): JsonResponse
    {
        $data = $request->validate([
            'character_id' => ['required', 'integer'],
            'bio' => ['nullable', 'string', 'max:600'],
            'story' => ['required', 'string', 'max:5000'],
        ]);
        $character = RpCharacter::query()->where('gta_server_id', $server->id)->findOrFail((int) $data['character_id']);
        $backstory->save($character, $this->user($request), $data['bio'] ?? null, $data['story']);

        return response()->json(['ok' => true, 'url' => '/characters/'.$character->id]);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_if($user === null, 401);

        return $user;
    }
}
