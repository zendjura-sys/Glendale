<?php

namespace App\Services\Voice;

use App\Services\Edge\EdgeNode;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Сервер голосу LiveKit: токени доступу до кімнат, перевірка вебхуків і керування учасниками.
 * Ключі — в адмінці (Інтеграції → Голосові кімнати) або в .env (LIVEKIT_*).
 * Якщо в «Інтеграції → Edge-вузол» голос перемкнено на вузол — адреса (і ключі вузла, якщо задані) звідти.
 */
class LiveKit
{
    /** Скільки живе токен входу: лише для підключення, далі LiveKit тримає з’єднання сам. */
    public const TOKEN_TTL = 6 * 3600;

    /**
     * Джерела публікації для дзвінків у бесідах: голос, камера й демонстрація екрана.
     *
     * @var list<string>
     */
    public const CALL_SOURCES = ['microphone', 'camera', 'screen_share', 'screen_share_audio'];

    /**
     * Джерела для голосових кімнат / шоу / спільного перегляду: лише мікрофон.
     *
     * @var list<string>
     */
    public const VOICE_SOURCES = ['microphone'];

    /**
     * Голосові кімнати: голос, відеодзвінок (камера) і демонстрація екрана.
     *
     * @var list<string>
     */
    public const ROOM_SOURCES = ['microphone', 'camera', 'screen_share', 'screen_share_audio'];

    /**
     * Нативні стріми (окремо від GameCast): голос, камера, екран.
     *
     * @var list<string>
     */
    public const BROADCAST_SOURCES = ['microphone', 'camera', 'screen_share', 'screen_share_audio'];

    public function __construct(
        private readonly SiteSettings $settings,
        private readonly EdgeNode $edge,
    ) {}

    /**
     * Ключ і секрет — завжди парою: обидва з Edge-вузла (коли на ньому задано обидва) або обидва
     * основні («порожньо — як в основного»). Раніше їх брали окремо: заповнений лише ключ вузла
     * давав токен із ключем вузла й секретом основного сервера — Edge його відхиляв, і GameCast
     * писав «Не вдалося підключитися до шоу».
     */
    private function edgeKeys(bool $probe = false): bool
    {
        if (! $probe && ! $this->edge->voice()) {
            return false;
        }
        $key = $this->settings->get('edge_livekit_api_key');
        $secret = $this->settings->secret('edge_livekit_api_secret');
        $hasKey = is_string($key) && $key !== '';
        $hasSecret = is_string($secret) && $secret !== '';
        if ($hasKey !== $hasSecret) {
            Log::warning('livekit: edge has only half of the key pair, using main keys', ['key' => $hasKey, 'secret' => $hasSecret]);
        }

        return $hasKey && $hasSecret;
    }

    public function configured(): bool
    {
        return $this->url() !== null && $this->key() !== null && $this->secret() !== null;
    }

    /** Публічна адреса для клієнтів (wss://…). */
    public function url(): ?string
    {
        $value = $this->edge->voice()
            ? $this->edge->voiceUrl()
            : ($this->settings->get('livekit_url') ?: config('services.livekit.url'));

        return is_string($value) && preg_match('#\Awss?://#i', $value) === 1 ? rtrim($value, '/') : null;
    }

    public function key(): ?string
    {
        return $this->pair($this->edgeKeys())[0];
    }

    public function secret(): ?string
    {
        return $this->pair($this->edgeKeys())[1];
    }

    /**
     * Ключ і секрет LiveKit: вузла чи основного сервера.
     *
     * @return array{0: string|null, 1: string|null}
     */
    private function pair(bool $edge): array
    {
        $key = $edge ? $this->settings->get('edge_livekit_api_key')
            : ($this->settings->get('livekit_api_key') ?: config('services.livekit.key'));
        $secret = $edge ? $this->settings->secret('edge_livekit_api_secret')
            : ($this->settings->secret('livekit_api_secret') ?? config('services.livekit.secret'));

        return [is_string($key) && $key !== '' ? $key : null, is_string($secret) && $secret !== '' ? $secret : null];
    }

    /** HTTP-адреса API сервера (той самий хост, що й wss). */
    public function apiUrl(): ?string
    {
        $url = $this->url();

        return $url === null ? null : (string) preg_replace('#\Aws(s?)://#i', 'http$1://', $url);
    }

    /**
     * Токен входу в кімнату.
     *
     * @param  array<string, mixed>  $grant  додаткові права (canPublish тощо)
     */
    public function token(string $identity, string $name, string $room, array $grant = [], ?string $metadata = null, int $ttl = self::TOKEN_TTL): string
    {
        $now = time();

        return $this->sign(array_filter([
            'iss' => $this->key(),
            'sub' => $identity,
            'name' => $name,
            'nbf' => $now - 10,
            'exp' => $now + $ttl,
            'metadata' => $metadata,
            'video' => [
                'room' => $room,
                'roomJoin' => true,
                'canPublish' => true,
                'canSubscribe' => true,
                'canPublishData' => true,
                'canPublishSources' => self::VOICE_SOURCES,
                ...$grant,
            ],
        ], fn ($v) => $v !== null));
    }

    /**
     * Перевіряє вебхук LiveKit: заголовок Authorization — JWT, підписаний нашим секретом,
     * з хешем тіла в полі sha256. Повертає розібране тіло або null.
     *
     * @return array<string, mixed>|null
     */
    public function webhook(string $body, ?string $authorization): ?array
    {
        $secret = $this->secret();
        if ($secret === null || $authorization === null || $authorization === '') {
            return null;
        }

        $token = preg_replace('/^Bearer\s+/i', '', trim($authorization));
        $claims = $this->verify((string) $token, $secret);
        if ($claims === null || ($claims['iss'] ?? null) !== $this->key()) {
            return null;
        }

        $hash = base64_encode(hash('sha256', $body, true));
        if (! is_string($claims['sha256'] ?? null) || ! hash_equals($claims['sha256'], $hash)) {
            return null;
        }

        $data = json_decode($body, true);

        return is_array($data) ? $data : null;
    }

    /**
     * Дозволяє або забирає право публікувати.
     *
     * @param  list<string>|null  $sources  lowercase (microphone, camera…); null — лише мікрофон
     */
    public function setCanPublish(string $room, string $identity, bool $allowed, ?array $sources = null): bool
    {
        $list = $allowed
            ? array_map(
                static fn (string $s) => strtoupper($s),
                $sources ?? self::VOICE_SOURCES,
            )
            : [];

        return $this->call('UpdateParticipant', $room, [
            'room' => $room,
            'identity' => $identity,
            'permission' => [
                'canPublish' => $allowed,
                'canSubscribe' => true,
                'canPublishData' => true,
                'canPublishSources' => $list,
            ],
        ]);
    }

    public function removeParticipant(string $room, string $identity): bool
    {
        return $this->call('RemoveParticipant', $room, ['room' => $room, 'identity' => $identity]);
    }

    public function deleteRoom(string $room): bool
    {
        return $this->call('DeleteRoom', $room, ['room' => $room]);
    }

    /**
     * LiveKit на Edge-вузлі живий і приймає наші ключі? Перевіряється напряму, без перемикання
     * голосу людей: 'ok', 'auth' (ключі не ті — 401/403), 'down' (не відповідає).
     */
    public function probeEdge(): string
    {
        $url = $this->edge->voiceUrl();
        [$key, $secret] = $this->pair($this->edgeKeys(true));
        if ($url === null || $key === null || $secret === null) {
            return 'auth';
        }
        $token = $this->sign(['iss' => $key, 'nbf' => time() - 10, 'exp' => time() + 60, 'video' => ['roomList' => true]], $secret);
        try {
            $response = Http::timeout(6)->connectTimeout(3)->withToken($token)->asJson()
                ->post((string) preg_replace('#\Aws(s?)://#i', 'http$1://', $url).'/twirp/livekit.RoomService/ListRooms', (object) []);
        } catch (ConnectionException) {
            return 'down';
        }
        if ($response->successful()) {
            return 'ok';
        }

        return in_array($response->status(), [401, 403], true) ? 'auth' : 'down';
    }

    /**
     * Запис кімнати (LiveKit Egress, RoomComposite) у S3-сумісне сховище.
     * Повертає egressId або null, якщо сервер не прийняв запит.
     *
     * @param  array<string, mixed>  $s3  {access_key, secret, region, endpoint, bucket, force_path_style}
     */
    public function startRecording(string $room, string $filepath, array $s3, bool $audioOnly): ?string
    {
        $result = $this->egress('StartRoomCompositeEgress', $room, array_filter([
            'roomName' => $room,
            'layout' => $audioOnly ? null : 'speaker',
            'audioOnly' => $audioOnly,
            'fileOutputs' => [[
                'fileType' => $audioOnly ? 'OGG' : 'MP4',
                'filepath' => $filepath,
                's3' => $s3,
            ]],
        ], fn ($v) => $v !== null));
        $id = $result['egressId'] ?? $result['egress_id'] ?? null;

        return is_string($id) && $id !== '' ? $id : null;
    }

    /**
     * Окрема доріжка однієї людини (запис подкасту з кімнати): лише її мікрофон в OGG.
     *
     * @param  array<string, mixed>  $s3
     */
    public function startParticipantRecording(string $room, string $identity, string $filepath, array $s3): ?string
    {
        $result = $this->egress('StartParticipantEgress', $room, [
            'roomName' => $room,
            'identity' => $identity,
            'screenShare' => false,
            'fileOutputs' => [['fileType' => 'OGG', 'filepath' => $filepath, 's3' => $s3]],
        ]);
        $id = $result['egressId'] ?? $result['egress_id'] ?? null;

        return is_string($id) && $id !== '' ? $id : null;
    }

    public function stopEgress(string $egressId): bool
    {
        return $this->egress('StopEgress', null, ['egressId' => $egressId]) !== null;
    }

    /**
     * Twirp-виклик служби Egress (права roomRecord).
     *
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>|null
     */
    private function egress(string $method, ?string $room, array $payload): ?array
    {
        $api = $this->apiUrl();
        if ($api === null || ! $this->configured()) {
            return null;
        }
        $admin = $this->sign([
            'iss' => $this->key(),
            'nbf' => time() - 10,
            'exp' => time() + 60,
            'video' => array_filter(['roomRecord' => true, 'room' => $room]),
        ]);
        try {
            $response = Http::timeout(10)->withToken($admin)->asJson()
                ->post($api.'/twirp/livekit.Egress/'.$method, (object) $payload);
        } catch (ConnectionException) {
            return null;
        }
        if (! $response->successful()) {
            Log::warning('livekit: egress call failed', ['method' => $method, 'status' => $response->status()]);

            return null;
        }
        $data = $response->json();

        return is_array($data) ? $data : [];
    }

    /** Перевірка ключів з адмінки: список кімнат має відповісти 200. */
    public function test(): bool
    {
        return $this->call('ListRooms', null, []);
    }

    /**
     * Хто зараз у кімнаті (identity). Кімнати немає — порожньо; сервер не відповів — null.
     *
     * @return list<string>|null
     */
    public function participants(string $room): ?array
    {
        $response = $this->send('ListParticipants', $room, ['room' => $room]);
        if ($response?->status() === 404) {
            return [];
        }

        return $response?->successful() ? array_values(array_map(strval(...), array_column((array) $response->json('participants', []), 'identity'))) : null;
    }

    /** Чи ввімкнено в людини мікрофон; null — сервер не відповів або її в кімнаті немає. */
    public function micOn(string $room, string $identity): ?bool
    {
        $response = $this->send('ListParticipants', $room, ['room' => $room]);
        foreach ($response?->successful() ? (array) $response->json('participants', []) : [] as $person) {
            if (($person['identity'] ?? null) === $identity) {
                return collect((array) ($person['tracks'] ?? []))->contains(fn ($t) => ($t['source'] ?? null) === 'MICROPHONE' && ! ($t['muted'] ?? false));
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function call(string $method, ?string $room, array $payload): bool
    {
        return (bool) $this->send($method, $room, $payload)?->successful();
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function send(string $method, ?string $room, array $payload): ?Response
    {
        $api = $this->apiUrl();
        if ($api === null || ! $this->configured()) {
            return null;
        }

        $admin = $this->sign([
            'iss' => $this->key(),
            'nbf' => time() - 10,
            'exp' => time() + 60,
            'video' => array_filter(['roomAdmin' => true, 'roomList' => $room === null ? true : null, 'roomCreate' => true, 'room' => $room]),
        ]);

        try {
            return Http::timeout(8)
                ->withToken($admin)
                ->asJson()
                ->post($api.'/twirp/livekit.RoomService/'.$method, (object) $payload);
        } catch (ConnectionException) {
            return null;
        }
    }

    /**
     * @param  array<string, mixed>  $claims
     */
    private function sign(array $claims, ?string $secret = null): string
    {
        $segments = [
            $this->base64url((string) json_encode(['alg' => 'HS256', 'typ' => 'JWT'])),
            $this->base64url((string) json_encode($claims, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)),
        ];
        $segments[] = $this->base64url(hash_hmac('sha256', implode('.', $segments), (string) ($secret ?? $this->secret()), true));

        return implode('.', $segments);
    }

    /**
     * @return array<string, mixed>|null
     */
    private function verify(string $token, string $secret): ?array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            return null;
        }

        $expected = $this->base64url(hash_hmac('sha256', $parts[0].'.'.$parts[1], $secret, true));
        if (! hash_equals($expected, $parts[2])) {
            return null;
        }

        $claims = json_decode($this->decode($parts[1]), true);
        if (! is_array($claims)) {
            return null;
        }

        $now = time();
        if ((isset($claims['exp']) && (int) $claims['exp'] < $now - 60) || (isset($claims['nbf']) && (int) $claims['nbf'] > $now + 60)) {
            return null;
        }

        return $claims;
    }

    private function base64url(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }

    private function decode(string $value): string
    {
        return (string) base64_decode(strtr($value, '-_', '+/'));
    }
}
