<?php

namespace App\Http\Controllers\Bots;

use App\Http\Controllers\Controller;
use App\Models\BotCommand;
use App\Models\BotInstall;
use App\Models\BotInteraction;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\DeveloperApp;
use App\Models\Message;
use App\Models\User;
use App\Services\Bots\BotCommandRegistry;
use App\Services\Bots\BotGateway;
use App\Services\Bots\BotHub;
use App\Services\Bots\BotInteractions;
use App\Services\Bots\BotMessages;
use App\Services\Bots\BotModeration;
use App\Services\Bots\BotObjects;
use App\Services\Bots\BotPermissions;
use App\Services\Messenger;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;

/**
 * REST API ботів GameCon — ті самі шляхи й об’єкти, що в Discord API v10 (/api/bot/v10/…).
 * Авторизація: «Authorization: Bot gcb_…». Відповіді на взаємодії — за токеном взаємодії, без токена бота.
 */
class BotApiController extends Controller
{
    public function __construct(
        private readonly BotHub $hub,
        private readonly BotMessages $messages,
        private readonly BotCommandRegistry $registry,
        private readonly BotInteractions $interactions,
        private readonly Messenger $messenger,
        private readonly BotModeration $moderation,
    ) {}

    public function me(Request $request): JsonResponse
    {
        $app = $this->app($request);

        return response()->json([...BotObjects::botUser($app), 'application_id' => (string) $app->id, 'verified' => false]);
    }

    /** GET /gateway/bot — адреса WebSocket, канал і останній номер події. */
    public function gateway(Request $request, BotGateway $gateway): JsonResponse
    {
        return response()->json($gateway->info($this->app($request)));
    }

    /** POST /gateway/auth — підпис підписки на приватний канал бота (socket_id, channel_name). */
    public function gatewayAuth(Request $request, BotGateway $gateway): JsonResponse
    {
        $app = $this->app($request);
        $data = $request->validate(['socket_id' => ['required', 'string', 'max:50'], 'channel_name' => ['required', 'string', 'max:100']]);
        $auth = $gateway->authorize($app, $data['socket_id'], $data['channel_name']);
        abort_if($auth === null, 403, 'Бот може слухати лише власний канал.');

        return response()->json($auth);
    }

    /** GET /gateway/events?after=s — події після номера s (до 100 за раз, тримаємо добу). */
    public function gatewayEvents(Request $request, BotGateway $gateway): JsonResponse
    {
        $app = $this->app($request);
        $data = $request->validate(['after' => ['nullable', 'integer', 'min:0'], 'limit' => ['nullable', 'integer', 'min:1', 'max:100']]);

        return response()->json($gateway->since($app, (int) ($data['after'] ?? 0), (int) ($data['limit'] ?? 100)));
    }

    public function application(Request $request): JsonResponse
    {
        $app = $this->app($request);
        app(BotInteractions::class)->ensureKeys($app);

        return response()->json([
            'id' => (string) $app->id,
            'name' => $app->name,
            'description' => (string) $app->description,
            'icon' => $app->bot_avatar_url,
            'bot_public' => $app->bot_public,
            'verify_key' => $app->bot_public_key,
            'interactions_endpoint_url' => $app->interactions_url,
            'approximate_guild_count' => $app->botInstalls()->where('target_type', '!=', 'user')->count(),
            'bot' => BotObjects::botUser($app),
        ]);
    }

    /** Групи, куди встановлено бота (GET /users/@me/guilds). */
    public function guilds(Request $request): JsonResponse
    {
        $app = $this->app($request);
        $installs = $app->botInstalls()->where('target_type', '!=', 'user')->orderBy('id')->limit(200)->get();

        return response()->json($installs->map(function (BotInstall $install) {
            $guild = BotObjects::guild($install, $this->hub);
            unset($guild['channels']);

            return $guild;
        })->values());
    }

    public function guild(Request $request, string $guild): JsonResponse
    {
        return response()->json(BotObjects::guild($this->install($request, $guild), $this->hub));
    }

    public function guildChannels(Request $request, string $guild): JsonResponse
    {
        $install = $this->install($request, $guild);

        return response()->json($this->hub->channels($install)->map(fn (Conversation $c) => BotObjects::channel($c, $this->hub))->values());
    }

    /** Особисті повідомлення з людиною, що встановила бота собі (POST /users/@me/channels). */
    public function dm(Request $request): JsonResponse
    {
        $app = $this->app($request);
        $userId = (int) $request->validate(['recipient_id' => ['required', 'string', 'regex:/^\d+$/']])['recipient_id'];
        $install = $app->botInstalls()->where('target_type', 'user')->where('target_id', $userId)->first();
        $user = $install !== null ? User::query()->find($userId) : null;
        abort_if($user === null, 403, 'Cannot send messages to this user');

        return response()->json(BotObjects::channel($this->hub->directChannel($app, $user), $this->hub));
    }

    public function channel(Request $request, int $channel): JsonResponse
    {
        [, $conversation] = $this->channelFor($request, $channel);

        return response()->json(BotObjects::channel($conversation, $this->hub));
    }

    public function messages(Request $request, int $channel): JsonResponse
    {
        [, $conversation] = $this->channelFor($request, $channel, BotPermissions::READ_MESSAGE_HISTORY);
        $data = $request->validate([
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
            'before' => ['nullable', 'regex:/^\d+$/'],
            'after' => ['nullable', 'regex:/^\d+$/'],
        ]);
        $query = Message::query()->with('user')->where('conversation_id', $conversation->id)->whereNull('publish_at');
        if (isset($data['after'])) {
            $query->where('id', '>', (int) $data['after'])->orderBy('id');
        } else {
            $query->when(isset($data['before']), fn ($q) => $q->where('id', '<', (int) $data['before']))->orderByDesc('id');
        }
        $list = $query->limit((int) ($data['limit'] ?? 50))->get();
        $app = $this->app($request);
        $install = $this->hub->installFor($app, $conversation);

        return response()->json($list->map(fn (Message $m) => $this->visible($m, $app, $install))->values());
    }

    public function message(Request $request, int $channel, int $message): JsonResponse
    {
        [$install, $conversation] = $this->channelFor($request, $channel, BotPermissions::READ_MESSAGE_HISTORY);
        $found = Message::query()->with('user')->where('conversation_id', $conversation->id)->findOrFail($message);

        return response()->json($this->visible($found, $this->app($request), $install));
    }

    public function send(Request $request, int $channel): JsonResponse
    {
        [$install, $conversation] = $this->channelFor($request, $channel, BotPermissions::SEND_MESSAGES);
        $app = $this->app($request);
        $built = $this->messages->build($app, $request->all(), $install->permissions);
        $reply = $request->input('message_reference.message_id');
        $message = $this->messenger->sendFromBot($conversation, $built + ['reply_to_id' => is_numeric($reply) ? (int) $reply : null]);

        return response()->json(BotObjects::message($message, $this->hub));
    }

    public function edit(Request $request, int $channel, int $message): JsonResponse
    {
        [$install, $conversation] = $this->channelFor($request, $channel);
        $found = Message::query()->where('conversation_id', $conversation->id)->findOrFail($message);
        $edited = $this->interactions->editOwn($this->app($request), $found, $request->only(['content', 'embeds', 'components']), $install->permissions);

        return response()->json(BotObjects::message($edited, $this->hub));
    }

    public function destroy(Request $request, int $channel, int $message): Response
    {
        [$install, $conversation] = $this->channelFor($request, $channel);
        $found = Message::query()->where('conversation_id', $conversation->id)->findOrFail($message);
        $own = (int) ($found->meta['bot']['app_id'] ?? 0) === $this->app($request)->id;
        abort_unless($own || ($install->can(BotPermissions::MANAGE_MESSAGES) && $found->type !== Message::TYPE_SYSTEM), 403, 'Missing Permissions');
        $author = $own ? null : $found->user;
        $this->messenger->deleteByBot($found);
        if (! $own && $install->target_type !== 'user') {
            $this->moderation->log($install, 'message_delete', $author, 'видалив повідомлення'.($author !== null ? " {$author->name}" : ''), $this->moderation->reason($request->header('X-Audit-Log-Reason')));
        }

        return response()->noContent();
    }

    /** POST /channels/{id}/messages/bulk-delete — від 2 до 100 повідомлень (MANAGE_MESSAGES). */
    public function bulkDelete(Request $request, int $channel): Response
    {
        [$install, $conversation] = $this->channelFor($request, $channel, BotPermissions::MANAGE_MESSAGES);
        abort_if($install->target_type === 'user', 403, 'Missing Permissions');
        $ids = $request->validate(['messages' => ['required', 'array', 'min:2', 'max:'.BotModeration::BULK_MAX], 'messages.*' => ['required', 'regex:/^\d+$/']])['messages'];
        $this->moderation->bulkDelete($install, $conversation, array_values(array_map('intval', $ids)), $request->header('X-Audit-Log-Reason'));

        return response()->noContent();
    }

    /** GET /guilds/{guild}/members/{user} */
    public function member(Request $request, string $guild, int $user): JsonResponse
    {
        $install = $this->install($request, $guild);
        $target = User::query()->find($user);
        $row = $target !== null ? $this->moderation->member($install, $target) : null;
        abort_if($target === null || $row === null || $install->target_type === 'user', 404, 'Unknown Member');

        return response()->json($this->memberObject($target, $row));
    }

    /** PATCH /guilds/{guild}/members/{user} — тайм-аут: communication_disabled_until (ISO 8601 або null). */
    public function modifyMember(Request $request, string $guild, int $user): JsonResponse
    {
        $install = $this->install($request, $guild);
        $data = $request->validate(['communication_disabled_until' => ['present', 'nullable', 'date']]);
        $target = User::query()->find($user);
        abort_if($target === null, 404, 'Unknown Member');
        $until = $data['communication_disabled_until'] !== null ? Carbon::parse($data['communication_disabled_until']) : null;
        $this->moderation->timeout($install, $target, $until, $request->header('X-Audit-Log-Reason'));
        $row = $this->moderation->member($install, $target);
        abort_if($row === null, 404, 'Unknown Member');

        return response()->json($this->memberObject($target, $row));
    }

    /** @return array<string, mixed> */
    private function memberObject(User $user, ConversationParticipant $row): array
    {
        return [
            'user' => BotObjects::user($user),
            'nick' => null,
            'roles' => [],
            'joined_at' => $row->joined_at?->toIso8601String(),
            'communication_disabled_until' => $row->timedOut() ? $row->timeout_until?->toIso8601String() : null,
            'deaf' => false,
            'mute' => false,
            'flags' => 0,
        ];
    }

    public function commands(Request $request, int $application, ?string $guild = null): JsonResponse
    {
        [$app, $install] = $this->commandScope($request, $application, $guild);

        return response()->json(BotCommand::query()->where('developer_app_id', $app->id)->where('bot_install_id', $install?->id)->orderBy('name')->get()
            ->map(fn (BotCommand $c) => $this->command($c, $guild))->values());
    }

    public function overwriteCommands(Request $request, int $application, ?string $guild = null): JsonResponse
    {
        [$app, $install] = $this->commandScope($request, $application, $guild);
        $list = $this->registry->overwrite($app, $install, array_values((array) $request->json()->all()));

        return response()->json(array_map(fn (BotCommand $c) => $this->command($c, $guild), $list));
    }

    public function createCommand(Request $request, int $application, ?string $guild = null): JsonResponse
    {
        [$app, $install] = $this->commandScope($request, $application, $guild);
        $command = $this->registry->upsert($app, $install, $request->all());

        return response()->json($this->command($command, $guild), $command->wasRecentlyCreated ? 201 : 200);
    }

    public function deleteCommand(Request $request, int $application, int $command, ?string $guild = null): Response
    {
        [$app, $install] = $this->commandScope($request, $application, $guild);
        BotCommand::query()->where('developer_app_id', $app->id)->where('bot_install_id', $install?->id)->whereKey($command)->firstOrFail()->delete();

        return response()->noContent();
    }

    public function deleteGuildCommand(Request $request, int $application, string $guild, int $command): Response
    {
        return $this->deleteCommand($request, $application, $command, $guild);
    }

    /** Відповідь на взаємодію (POST /interactions/{id}/{token}/callback). */
    public function callback(Request $request, int $interaction, string $token): Response
    {
        $found = BotInteraction::query()->whereKey($interaction)->where('token_hash', hash('sha256', $token))->first();
        abort_if($found === null || $found->expired(), 404, 'Unknown interaction');
        $this->usable($found->app);
        $this->interactions->respond($found, $request->all());

        return response()->noContent();
    }

    /** Наступні повідомлення (POST /webhooks/{application}/{token}). */
    public function followup(Request $request, int $application, string $token): JsonResponse|Response
    {
        $message = $this->interactions->followup($this->byToken($application, $token), $request->all());

        return $message !== null ? response()->json(BotObjects::message($message, $this->hub)) : response()->noContent();
    }

    public function editOriginal(Request $request, int $application, string $token): JsonResponse|Response
    {
        $message = $this->interactions->editOriginal($this->byToken($application, $token), $request->only(['content', 'embeds', 'components']));

        return $message !== null ? response()->json(BotObjects::message($message, $this->hub)) : response()->noContent();
    }

    public function deleteOriginal(int $application, string $token): Response
    {
        $interaction = $this->byToken($application, $token);
        $id = $interaction->response_message_id;
        abort_if($id === null, 404, 'Unknown Message');
        $message = Message::query()->findOrFail($id);
        $this->messenger->deleteByBot($message);

        return response()->noContent();
    }

    private function byToken(int $application, string $token): BotInteraction
    {
        $app = DeveloperApp::query()->findOrFail($application);
        $this->usable($app);

        return $this->interactions->findByToken($app, $token);
    }

    /**
     * @return array{0: DeveloperApp, 1: BotInstall|null}
     */
    private function commandScope(Request $request, int $application, ?string $guild): array
    {
        $app = $this->app($request);
        abort_unless($app->id === $application, 403, 'Missing Access');

        return [$app, $guild !== null ? $this->install($request, $guild) : null];
    }

    /** @return array<string, mixed> */
    private function command(BotCommand $command, ?string $guild): array
    {
        return array_filter([
            'id' => (string) $command->id,
            'application_id' => (string) $command->developer_app_id,
            'guild_id' => $guild,
            'type' => 1,
            'name' => $command->name,
            'description' => $command->description,
            'options' => $command->options ?? [],
            'version' => (string) $command->updated_at?->timestamp,
        ], fn ($v) => $v !== null);
    }

    /**
     * Текст повідомлень людей — лише з наміром MESSAGE_CONTENT (крім ЛС, згадок і власних повідомлень бота).
     *
     * @return array<string, mixed>
     */
    private function visible(Message $message, DeveloperApp $app, ?BotInstall $install): array
    {
        $object = BotObjects::message($message, $this->hub);
        $own = (int) ($message->meta['bot']['app_id'] ?? 0) === $app->id;
        $mentioned = str_contains(mb_strtolower((string) $message->body), '@'.mb_strtolower($app->botName()));
        if (! $own && ! $mentioned && ! $app->bot_message_content && $install?->target_type !== 'user') {
            $object['content'] = '';
            $object['embeds'] = [];
        }

        return $object;
    }

    private function app(Request $request): DeveloperApp
    {
        $app = $request->attributes->get('developer_app');
        abort_unless($app instanceof DeveloperApp && $request->attributes->get('developer_bot') === true, 401);
        $this->usable($app);

        return $app;
    }

    /** Бот працює, лише поки боти увімкнені на сайті, застосунок не заблоковано і бот увімкнений розробником. */
    private function usable(?DeveloperApp $app): void
    {
        abort_unless(app(Plugins::class)->onForSite('gc_bots'), 404, 'Боти вимкнені на сайті.');
        abort_if($app === null || $app->blocked(), 403, 'Застосунок заблоковано.');
        abort_unless($app->bot_enabled, 403, 'Увімкніть бота в порталі розробника.');
    }

    private function install(Request $request, string $guild): BotInstall
    {
        $app = $this->app($request);
        $parsed = BotObjects::parseGuild($guild);
        $install = $parsed !== null ? $app->botInstalls()->where('target_type', $parsed[0])->where('target_id', $parsed[1])->first() : null;
        abort_if($install === null, 404, 'Unknown Guild');

        return $install;
    }

    /**
     * Канал, у якому бота встановлено (і бачить його), з потрібним правом.
     *
     * @return array{0: BotInstall, 1: Conversation}
     */
    private function channelFor(Request $request, int $channel, int $permission = BotPermissions::VIEW_CHANNEL): array
    {
        $app = $this->app($request);
        $conversation = Conversation::query()->find($channel);
        abort_if($conversation === null || ! $this->hub->botSees($conversation), 404, 'Unknown Channel');
        $install = $this->hub->installFor($app, $conversation);
        abort_if($install === null, 404, 'Unknown Channel');
        abort_unless($install->can($permission), 403, 'Missing Permissions');

        return [$install, $conversation];
    }
}
