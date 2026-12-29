<?php

declare(strict_types=1);

/**
 * Мінімальний клієнт API ботів GameCon: підпис взаємодій (sodium), підпис вебхуків і REST-запити (curl).
 */
final class GameCon
{
    public const PONG = 1;

    public const MESSAGE = 4;

    public const DEFER = 5;

    public const UPDATE = 7;

    public const EPHEMERAL = 64;

    public static function api(): string
    {
        return getenv('GAMECON_API') ?: 'https://gamecon.online/api/bot/v10';
    }

    /** Ed25519: X-Signature-Ed25519 від (X-Signature-Timestamp + сире тіло). */
    public static function verifyInteraction(string $raw, ?string $signature, ?string $timestamp, string $publicKeyHex): bool
    {
        if (! $signature || ! $timestamp || ! ctype_xdigit($signature) || ! ctype_xdigit($publicKeyHex) || strlen($signature) !== 128 || strlen($publicKeyHex) !== 64) {
            return false;
        }

        return sodium_crypto_sign_verify_detached((string) hex2bin($signature), $timestamp.$raw, (string) hex2bin($publicKeyHex));
    }

    /** X-GameCon-Signature = "sha256=" + HMAC-SHA256(секрет, "timestamp.тіло"). */
    public static function verifyWebhook(string $raw, ?string $signature, ?string $timestamp, string $secret): bool
    {
        if (! $signature || ! $timestamp || $secret === '' || abs(time() - (int) $timestamp) > 300) {
            return false;
        }

        return hash_equals('sha256='.hash_hmac('sha256', $timestamp.'.'.$raw, $secret), $signature);
    }

    /**
     * REST-запит від імені бота. $reason — причина для журналу групи (модерація).
     *
     * @return array<mixed>|null
     */
    public static function request(string $method, string $path, ?array $body = null, ?string $reason = null): ?array
    {
        $headers = ['Authorization: Bot '.getenv('GAMECON_TOKEN'), 'Content-Type: application/json'];
        if ($reason !== null && $reason !== '') {
            $headers[] = 'X-Audit-Log-Reason: '.rawurlencode($reason);
        }
        $curl = curl_init(self::api().$path);
        curl_setopt_array($curl, [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_POSTFIELDS => $body === null ? null : json_encode($body, JSON_UNESCAPED_UNICODE),
        ]);
        $response = (string) curl_exec($curl);
        $status = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
        if ($status >= 400 || $status === 0) {
            throw new RuntimeException("{$method} {$path}: {$status} {$response}");
        }

        return $status === 204 ? null : json_decode($response, true);
    }

    /** Повідомлення в канал у будь-який час. */
    public static function send(string $channelId, string|array $message): ?array
    {
        return self::request('POST', "/channels/{$channelId}/messages", is_string($message) ? ['content' => $message] : $message);
    }

    /** Простий .env без бібліотек. */
    public static function loadEnv(string $file): void
    {
        if (! is_file($file)) {
            return;
        }
        foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
            if (str_starts_with(trim($line), '#') || ! str_contains($line, '=')) {
                continue;
            }
            [$key, $value] = explode('=', $line, 2);
            putenv(trim($key).'='.trim($value));
        }
    }
}
