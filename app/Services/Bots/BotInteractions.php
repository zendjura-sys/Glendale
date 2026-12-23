<?php

namespace App\Services\Bots;

use App\Events\Messenger\BotEphemeral;
use App\Models\BotCommand;
use App\Models\BotInstall;
use App\Models\BotInteraction;
use App\Models\Conversation;
use App\Models\DeveloperApp;
use App\Models\Message;
use App\Models\User;
use App\Services\Messenger;
use App\Services\MessengerPresenter;
use App\Support\Net\PublicUrl;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Взаємодії (Interactions): команда через «/» чи натиск кнопки → підписаний POST на
 * Interactions Endpoint URL бота (Ed25519, X-Signature-Ed25519 / X-Signature-Timestamp) або подія
 * INTERACTION_CREATE на вебхук; бот без коду відповідає з конструктора. Відповіді — типи 1/4/5/6/7, приховані — flags 64.
 */
class BotInteractions
{
    public const PING = 1;

    public const PONG = 1;

    public const CHANNEL_MESSAGE = 4;

    public const DEFERRED_CHANNEL_MESSAGE = 5;

    public const DEFERRED_UPDATE_MESSAGE = 6;

    public const UPDATE_MESSAGE = 7;

    public const EPHEMERAL = 64;

    public function __construct(
        private readonly BotHub $hub,
        private readonly BotMessages $messages,
        private readonly BotCommandRegistry $registry,
        private readonly Messenger $messenger,
        private readonly PublicUrl $urls,
    ) {}

    /** Пара ключів Ed25519 бота: публічний — розробнику для перевірки підпису. */
    public function ensureKeys(DeveloperApp $app): void
    {
        if ($app->bot_public_key !== null && $app->bot_signing_key !== null) {
            return;
        }
        $pair = sodium_crypto_sign_keypair();
        $app->forceFill([
            'bot_public_key' => bin2hex(sodium_crypto_sign_publickey($pair)),
            'bot_signing_key' => bin2hex(sodium_crypto_sign_secretkey($pair)),
        ])->save();
    }

    /**
     * Перевірка Interactions Endpoint URL при збереженні: PING має повернути {"type":1}.
     */
    public function verifyEndpoint(DeveloperApp $app, string $url): bool
    {
        $this->ensureKeys($app);
        $response = $this->post($app, $url, ['id' => (string) Str::ulid(), 'application_id' => (string) $app->id, 'type' => self::PING, 'version' => 1]);

        return is_array($response) && (int) ($response['type'] ?? 0) === self::PONG;
    }

    /**
     * Людина викликала команду. Результат — що показати їй одразу (приховану відповідь) чи «бот думає».
     *
     * @param  array<string, mixed>  $values
     * @return array{ephemeral: array<string, mixed>|null, message_id: int|null, pending: bool}
     */
    public function command(User $user, Conversation $conversation, BotCommand $command, array $values): array
    {
        $app = $command->app;
        $install = $this->hub->installFor($app, $conversation, BotPermissions::USE_APPLICATION_COMMANDS);
        abort_if($install === null || ! $this->hub->botSees($conversation), 403, 'Цей бот тут недоступний.');
        abort_if($command->bot_install_id !== null && $command->bot_install_id !== $install->id, 404);
        $resolved = $this->registry->resolveOptions($command, $values);
        $data = array_filter([
            'id' => (string) $command->id,
            'name' => $command->name,
            'type' => 1,
            'options' => $resolved['options'] ?: null,
            'resolved' => $resolved['users'] !== [] ? ['users' => array_map(fn (User $u) => BotObjects::user($u), $resolved['users'])] : null,
        ], fn ($v) => $v !== null);

        return $this->dispatch($app, $install, $conversation, $user, BotInteraction::APPLICATION_COMMAND, $data, null);
    }

    /**
     * Натиск кнопки чи вибір у списку під повідомленням бота.
     *
     * @param  list<string>  $values
     * @return array{ephemeral: array<string, mixed>|null, message_id: int|null, pending: bool}
     */
    public function component(User $user, Message $message, string $customId, array $values = []): array
    {
        $appId = (int) ($message->meta['bot']['app_id'] ?? 0);
        $app = DeveloperApp::query()->find($appId);
        abort_if($app === null, 404);
        $conversation = $message->conversation;
        $install = $this->hub->installFor($app, $conversation);
        abort_if($install === null, 403, 'Цей бот тут недоступний.');
        $component = $this->findComponent($message->meta['components'] ?? [], $customId);
        abort_if($component === null || ($component['disabled'] ?? false), 422, 'Кнопка вже неактивна.');
        $data = ['custom_id' => $customId, 'component_type' => (int) $component['type']];
        if ((int) $component['type'] === 3) {
            $allowed = array_column($component['options'] ?? [], 'value');
            $values = array_values(array_intersect($values, $allowed));
            $min = (int) ($component['min_values'] ?? 1);
            $max = (int) ($component['max_values'] ?? 1);
            if (count($values) < $min || count($values) > $max) {
                throw ValidationException::withMessages(['values' => 'Оберіть варіант зі списку.']);
            }
            $data['values'] = $values;
        }

        return $this->dispatch($app, $install, $conversation, $user, BotInteraction::MESSAGE_COMPONENT, $data, $message);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array{ephemeral: array<string, mixed>|null, message_id: int|null, pending: bool}
     */
    private function dispatch(DeveloperApp $app, BotInstall $install, Conversation $conversation, User $user, int $type, array $data, ?Message $message): array
    {
        $token = 'gci_'.Str::random(60);
        $interaction = BotInteraction::query()->create([
            'developer_app_id' => $app->id,
            'bot_install_id' => $install->id,
            'conversation_id' => $conversation->id,
            'user_id' => $user->id,
            'type' => $type,
            'data' => $data,
            'token_hash' => hash('sha256', $token),
            'message_id' => $message?->id,
            'expires_at' => now()->addMinutes(BotInteraction::TTL_MINUTES),
        ]);
        $payload = $this->payload($interaction, $token, $install, $conversation, $user, $message);
        BotStats::hit($app->id, $type === 2 ? 'commands' : 'components', $type === 2 ? (string) ($data['name'] ?? '') : '');
        Log::info('bots: interaction', ['app' => $app->id, 'type' => $type, 'conversation' => $conversation->id, 'by' => $user->id]);

        $response = null;
        if ($app->interactions_url !== null) {
            $response = $this->post($app, $app->interactions_url, $payload);
            if ($response === null) {
                BotStats::hit($app->id, 'errors');

                return ['ephemeral' => $this->notice($app, $conversation, 'Бот не відповів. Спробуйте пізніше.'), 'message_id' => null, 'pending' => false];
            }
        } elseif (BotBuilder::active($app)) {
            $response = app(BotBuilder::class)->respond($app, $payload, $user);
        } else {
            // Код бота на власному сервері слухає подію INTERACTION_CREATE і відповідає через /callback.
            $this->hub->emit($app, 'INTERACTION_CREATE', $payload);

            return ['ephemeral' => null, 'message_id' => null, 'pending' => true];
        }
        if ($response === null) {
            return ['ephemeral' => $this->notice($app, $conversation, 'Бот не знає, що на це відповісти.'), 'message_id' => null, 'pending' => false];
        }

        return $this->respond($interaction, $response, sync: true);
    }

    /**
     * Відповідь бота на взаємодію (POST /interactions/{id}/{token}/callback або синхронна відповідь ендпоінта).
     *
     * @param  array<string, mixed>  $body
     * @return array{ephemeral: array<string, mixed>|null, message_id: int|null, pending: bool}
     */
    public function respond(BotInteraction $interaction, array $body, bool $sync = false): array
    {
        abort_if($interaction->responded_at !== null, 400, 'Interaction has already been acknowledged.');
        abort_if($interaction->expired(), 404, 'Unknown interaction');
        $type = (int) ($body['type'] ?? 0);
        $data = is_array($body['data'] ?? null) ? $body['data'] : [];
        $app = $interaction->app;
        $install = BotInstall::query()->find($interaction->bot_install_id);
        $permissions = $install->permissions ?? BotPermissions::DEFAULT;
        $conversation = $interaction->conversation;
        $ephemeral = ((int) ($data['flags'] ?? 0) & self::EPHEMERAL) === self::EPHEMERAL;
        $result = ['ephemeral' => null, 'message_id' => null, 'pending' => false];

        switch ($type) {
            case self::CHANNEL_MESSAGE:
            case self::DEFERRED_CHANNEL_MESSAGE:
                $loading = $type === self::DEFERRED_CHANNEL_MESSAGE;
                $built = $this->messages->build($app, $loading ? ['content' => ''] : $data, $permissions | BotPermissions::EMBED_LINKS, array_filter([
                    'interaction' => $this->metadata($interaction),
                    'loading' => $loading ?: null,
                ]));
                if ($ephemeral) {
                    $result['ephemeral'] = $this->ephemeral($interaction, $built);
                    $interaction->data = [...$interaction->data, 'ephemeral' => $built];
                } else {
                    $message = $this->messenger->sendFromBot($conversation, $built + ['reply_to_id' => $interaction->message_id]);
                    $interaction->response_message_id = $message->id;
                    $result['message_id'] = $message->id;
                }
                break;
            case self::DEFERRED_UPDATE_MESSAGE:
                abort_if($interaction->message_id === null, 400, 'Лише для кнопок і списків.');
                break;
            case self::UPDATE_MESSAGE:
                $original = $interaction->message_id !== null ? Message::query()->find($interaction->message_id) : null;
                abort_if($original === null, 400, 'Лише для кнопок і списків.');
                $this->editOwn($app, $original, $data, $permissions);
                $result['message_id'] = $original->id;
                break;
            default:
                throw ValidationException::withMessages(['type' => 'Невідомий тип відповіді.']);
        }
        $interaction->setAttribute('responded_at', now());
        $interaction->save();
        if (! $sync && $result['ephemeral'] !== null) {
            broadcast(new BotEphemeral((int) $interaction->user_id, $conversation->id, $result['ephemeral']));
        }

        return $result;
    }

    /**
     * Змінити першу відповідь (PATCH /webhooks/{app}/{token}/messages/@original).
     *
     * @param  array<string, mixed>  $data
     */
    public function editOriginal(BotInteraction $interaction, array $data): ?Message
    {
        abort_if($interaction->expired(), 404, 'Unknown interaction');
        $app = $interaction->app;
        $permissions = BotInstall::query()->whereKey($interaction->bot_install_id)->value('permissions') ?? BotPermissions::DEFAULT;
        if (isset($interaction->data['ephemeral'])) {
            $built = $this->messages->build($app, $data, (int) $permissions | BotPermissions::EMBED_LINKS, ['interaction' => $this->metadata($interaction)]);
            $interaction->data = [...$interaction->data, 'ephemeral' => $built];
            $interaction->save();
            broadcast(new BotEphemeral((int) $interaction->user_id, $interaction->conversation_id, $this->ephemeral($interaction, $built)));

            return null;
        }
        $id = $interaction->response_message_id ?? $interaction->message_id;
        $message = $id !== null ? Message::query()->find($id) : null;
        abort_if($message === null, 404, 'Unknown Message');

        return $this->editOwn($app, $message, $data, (int) $permissions, keepInteraction: true);
    }

    /**
     * Ще одне повідомлення після відповіді (POST /webhooks/{app}/{token}).
     *
     * @param  array<string, mixed>  $data
     */
    public function followup(BotInteraction $interaction, array $data): ?Message
    {
        abort_if($interaction->expired(), 404, 'Unknown interaction');
        $permissions = (int) (BotInstall::query()->whereKey($interaction->bot_install_id)->value('permissions') ?? BotPermissions::DEFAULT);
        $built = $this->messages->build($interaction->app, $data, $permissions, ['interaction' => $this->metadata($interaction)]);
        if (((int) ($data['flags'] ?? 0) & self::EPHEMERAL) === self::EPHEMERAL) {
            broadcast(new BotEphemeral((int) $interaction->user_id, $interaction->conversation_id, $this->ephemeral($interaction, $built)));

            return null;
        }

        return $this->messenger->sendFromBot($interaction->conversation, $built);
    }

    public function findByToken(DeveloperApp $app, string $token): BotInteraction
    {
        $interaction = BotInteraction::query()->where('developer_app_id', $app->id)->where('token_hash', hash('sha256', $token))->first();
        abort_if($interaction === null || $interaction->expired(), 404, 'Unknown interaction');

        return $interaction;
    }

    /**
     * Бот змінює своє повідомлення: лише власні (meta.bot.app_id).
     *
     * @param  array<string, mixed>  $data
     */
    public function editOwn(DeveloperApp $app, Message $message, array $data, int $permissions, bool $keepInteraction = false): Message
    {
        abort_unless((int) ($message->meta['bot']['app_id'] ?? 0) === $app->id, 403, 'Cannot edit a message authored by another user');
        $meta = $message->meta ?? [];
        $payload = [
            'content' => array_key_exists('content', $data) ? $data['content'] : $message->body,
            'embeds' => array_key_exists('embeds', $data) ? $data['embeds'] : ($meta['embeds'] ?? []),
            'components' => array_key_exists('components', $data) ? $data['components'] : ($meta['components'] ?? []),
        ];
        $built = $this->messages->build($app, $payload, $permissions | BotPermissions::EMBED_LINKS, array_filter([
            'interaction' => $keepInteraction || isset($meta['interaction']) ? ($meta['interaction'] ?? null) : null,
        ]));

        return $this->messenger->editFromBot($message, $built);
    }

    /**
     * Об’єкт Interaction.
     *
     * @return array<string, mixed>
     */
    public function payload(BotInteraction $interaction, string $token, BotInstall $install, Conversation $conversation, User $user, ?Message $message): array
    {
        $guild = $install->target_type !== 'user' ? BotObjects::guildId($install->target_type, $install->target_id) : null;
        $who = BotObjects::user($user);

        return array_filter([
            'id' => (string) $interaction->id,
            'application_id' => (string) $interaction->developer_app_id,
            'type' => $interaction->type,
            'data' => $interaction->data,
            'guild_id' => $guild,
            'channel_id' => (string) $conversation->id,
            'channel' => BotObjects::channel($conversation, $this->hub),
            // У групі — member (з user усередині), в особистих — user.
            'member' => $guild !== null ? ['user' => $who, 'nick' => null, 'roles' => [], 'permissions' => '0'] : null,
            'user' => $guild === null ? $who : null,
            'token' => $token,
            'version' => 1,
            'message' => $message !== null ? BotObjects::message($message, $this->hub) : null,
            'app_permissions' => (string) $install->permissions,
            'locale' => 'uk',
            'guild_locale' => $guild !== null ? 'uk' : null,
        ], fn ($v) => $v !== null);
    }

    /**
     * Підписаний POST на адресу бота. Відповідь — JSON або null (помилка, таймаут 3 с).
     *
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>|null
     */
    private function post(DeveloperApp $app, string $url, array $payload): ?array
    {
        $this->ensureKeys($app);
        $inspected = $this->urls->inspect($url, ['https']);
        if ($inspected['reason'] !== null) {
            return null;
        }
        $body = (string) json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $timestamp = (string) time();
        $secret = hex2bin((string) $app->bot_signing_key);
        if ($secret === false || $secret === '') {
            return null;
        }
        $signature = bin2hex(sodium_crypto_sign_detached($timestamp.$body, $secret));
        $options = [];
        $resolve = PublicUrl::curlResolve($inspected);
        if ($resolve !== [] && defined('CURLOPT_RESOLVE')) {
            $options['curl'] = [CURLOPT_RESOLVE => $resolve];
        }
        $health = app(BotHealth::class);
        $started = microtime(true);
        $send = fn () => Http::withHeaders([
            'X-Signature-Ed25519' => $signature,
            'X-Signature-Timestamp' => $timestamp,
            'User-Agent' => 'GameConBot (https://gamecon.online, 1)',
        ])->withOptions($options + ['allow_redirects' => false])->connectTimeout(2)->timeout(3)
            ->withBody($body, 'application/json')->post($url);
        try {
            try {
                $response = $send();
            } catch (ConnectionException $e) {
                // Відмова одразу — бот якраз перезапускається, запиту він не бачив: одна повторна спроба.
                if (microtime(true) - $started > 0.7) {
                    throw $e;
                }
                usleep(400_000);
                $response = $send();
            }
        } catch (Throwable $e) {
            $health->fail($app, BotHealth::ENDPOINT, 'Адреса команд не відповіла за 3 секунди або відмовила у з’єднанні.');
            Log::info('bots: endpoint failed', ['app' => $app->id, 'error' => Str::limit($e->getMessage(), 200)]);

            return null;
        }
        $json = $response->successful() ? $response->json() : null;
        is_array($json) ? $health->ok($app, BotHealth::ENDPOINT) : $health->fail($app, BotHealth::ENDPOINT, 'Адреса команд відповіла кодом '.$response->status().($response->successful() ? ', але не JSON.' : '.'));

        return is_array($json) ? $json : null;
    }

    /** @return array<string, mixed> */
    private function metadata(BotInteraction $interaction): array
    {
        $user = $interaction->user;

        return [
            'id' => (string) $interaction->id,
            'type' => $interaction->type,
            'name' => (string) ($interaction->data['name'] ?? ''),
            'user' => $user !== null ? BotObjects::user($user) : null,
        ];
    }

    /**
     * Приховане повідомлення у форматі месенджера (без запису в базу).
     *
     * @param  array{body: ?string, meta: array<string, mixed>}  $built
     * @return array<string, mixed>
     */
    private function ephemeral(BotInteraction $interaction, array $built): array
    {
        // Від’ємний id: приховане повідомлення не з бази, але клієнти зберігають його в списку як звичайне.
        return $this->present($interaction->conversation_id, -$interaction->id, $built);
    }

    /** @return array<string, mixed> */
    private function notice(DeveloperApp $app, Conversation $conversation, string $text): array
    {
        return $this->present($conversation->id, -random_int(1_000_000_000, 2_000_000_000), ['body' => $text, 'meta' => ['bot' => BotMessages::author($app)]]);
    }

    /**
     * @param  array{body: ?string, meta: array<string, mixed>}  $built
     * @return array<string, mixed>
     */
    private function present(int $conversationId, int $id, array $built): array
    {
        $message = new Message(['conversation_id' => $conversationId, 'type' => Message::TYPE_TEXT, 'body' => $built['body'], 'meta' => [...$built['meta'], 'ephemeral' => true]]);
        $message->id = 0;
        $message->setAttribute('created_at', now());
        $message->setRelation('replyTo', null)->setRelation('user', null)->setRelation('attachments', new Collection)->setRelation('reactions', new Collection);
        $out = app(MessengerPresenter::class)->message($message);
        $out['id'] = $id;

        return $out;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findComponent(mixed $rows, string $customId): ?array
    {
        foreach (is_array($rows) ? $rows : [] as $row) {
            foreach ((array) ($row['components'] ?? []) as $component) {
                if (is_array($component) && ($component['custom_id'] ?? null) === $customId) {
                    return $component;
                }
            }
        }

        return null;
    }
}
