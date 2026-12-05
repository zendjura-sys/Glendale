<?php

namespace App\Http\Controllers\Bots;

use App\Http\Controllers\Controller;
use App\Models\BotLink;
use App\Models\User;
use App\Services\Bots\BotHub;
use App\Services\Bots\BotRender;
use App\Services\Bots\DiscordApi;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Натискання кнопок у Discord (Interactions Endpoint URL). Підпис Ed25519 перевіряємо завжди. */
class DiscordInteractionsController extends Controller
{
    /** Слеш-команди: назва → дія картки бота (BotHub::press). */
    public const COMMANDS = [
        'panel' => ['code' => 'home', 'description' => 'Панель групи: розділи й посилання'],
        'events' => ['code' => 'ev', 'description' => 'Найближчі події'],
        'members' => ['code' => 'mb', 'description' => 'Хто в складі'],
        'me' => ['code' => 'me', 'description' => 'Мій профіль у групі'],
        'music' => ['code' => 'mu', 'description' => 'Що слухають зараз'],
        'report' => ['code' => 'rp', 'description' => 'Мої звіти в сім’ї й кнопка подати', 'uk' => 'звіт'],
        'shift' => ['code' => 'sh', 'description' => 'Мої найближчі зміни', 'uk' => 'зміна'],
    ];

    private const EPHEMERAL = 64;

    public function __construct(private readonly DiscordApi $discord, private readonly BotHub $hub) {}

    public function __invoke(Request $request): JsonResponse
    {
        $body = $request->getContent();
        if (! $this->discord->verify((string) $request->header('X-Signature-Ed25519'), (string) $request->header('X-Signature-Timestamp'), $body)) {
            return response()->json(['error' => 'invalid signature'], 401);
        }
        $interaction = json_decode($body, true);
        if (! is_array($interaction)) {
            return response()->json(['error' => 'bad request'], 400);
        }

        // PING від Discord під час збереження адреси в порталі розробника.
        if (($interaction['type'] ?? 0) === 1) {
            return response()->json(['type' => 1]);
        }
        $discordId = (string) ($interaction['member']['user']['id'] ?? $interaction['user']['id'] ?? '');
        $user = $discordId !== '' ? User::query()->where('discord_id', $discordId)->first() : null;

        // Слеш-команда (/panel, /events…): та сама картка, що й кнопка, лише вам.
        if (($interaction['type'] ?? 0) === 2) {
            return response()->json(['type' => 4, 'data' => [...$this->command($interaction, $user), 'flags' => self::EPHEMERAL]]);
        }
        if (($interaction['type'] ?? 0) !== 3) {
            return response()->json(['type' => 4, 'data' => ['content' => 'Користуйтеся кнопками під повідомленнями бота.', 'flags' => self::EPHEMERAL]]);
        }
        $result = $this->hub->press(BotLink::DISCORD, (string) ($interaction['data']['custom_id'] ?? ''), $user);

        if ($result['card'] !== null && ! $result['personal']) {
            // Оновлюємо спільну картку (лічильник «Йдуть»), а відповідь людині — окремо й лише їй.
            if ($result['toast'] !== null && is_string($interaction['token'] ?? null)) {
                $token = $interaction['token'];
                $toast = $result['toast'];
                dispatch(fn () => app(DiscordApi::class)->followup($token, ['content' => $toast, 'flags' => self::EPHEMERAL]))->afterResponse();
            }

            return response()->json(['type' => 7, 'data' => BotRender::discord($result['card'])]);
        }

        $data = $result['card'] !== null ? BotRender::discord($result['card']) : ['content' => $result['toast'] ?? 'Готово.'];
        if ($result['card'] !== null && $result['toast'] !== null) {
            $data['content'] = $result['toast'];
        }

        return response()->json(['type' => 4, 'data' => [...$data, 'flags' => self::EPHEMERAL]]);
    }

    /**
     * @param  array<string, mixed>  $interaction
     * @return array<string, mixed>
     */
    private function command(array $interaction, ?User $user): array
    {
        $code = self::COMMANDS[(string) ($interaction['data']['name'] ?? '')]['code'] ?? null;
        $guild = (string) ($interaction['guild_id'] ?? '');
        if ($code === null) {
            return ['content' => 'Невідома команда.'];
        }
        $link = $guild === '' ? null : BotLink::query()->where('platform', BotLink::DISCORD)->where('guild_id', $guild)->orderBy('id')->first();
        if ($link === null) {
            return ['content' => 'Цей сервер ще не підключено до GameCon. Лідер підключає бота в налаштуваннях сім’ї, клану чи спільноти.'];
        }
        $result = $this->hub->press(BotLink::DISCORD, "{$code}:{$link->owner_type}:{$link->owner_id}", $user);

        return $result['card'] !== null ? BotRender::discord($result['card']) : ['content' => $result['toast'] ?? 'Тут поки порожньо.'];
    }
}
