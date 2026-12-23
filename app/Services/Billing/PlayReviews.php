<?php

namespace App\Services\Billing;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

/**
 * Відгуки застосунку з Google Play і відповіді на них (Google Play Developer API: reviews.list, reviews.reply).
 *
 * Google віддає лише відгуки з текстом за останні 7 днів і лише робочої версії застосунку. Межі API: 200 читань
 * на годину й 2000 відповідей на добу, тож список лежить у кеші, а після збою показуємо останній вдалий.
 * Ключ — той самий сервісний акаунт, що й для покупок (GooglePlay::credentials), з правом «Відповіді на відгуки».
 */
class PlayReviews
{
    public const REPLY_MAX = 350;

    private const FRESH = 'google_play.reviews';

    private const LAST = 'google_play.reviews.last';

    private const FAILED = 'google_play.reviews.failed';

    /** Найбільше сторінок по 100 відгуків за одне читання. */
    private const PAGES = 5;

    public function __construct(private readonly GooglePlay $play) {}

    public function configured(): bool
    {
        return $this->play->credentials() !== null;
    }

    /**
     * @return array{items: list<array<string, mixed>>, fetched_at: string|null, error: string|null}
     */
    public function all(bool $refresh = false): array
    {
        if (! $this->configured()) {
            return ['items' => [], 'fetched_at' => null, 'error' => null];
        }
        $fresh = $refresh ? null : $this->cached(self::FRESH);
        if ($fresh !== null) {
            return [...$fresh, 'error' => null];
        }
        $failed = Cache::get(self::FAILED);
        if (! $refresh && is_string($failed)) {
            return [...$this->last(), 'error' => $failed];
        }
        try {
            $data = ['items' => $this->fetch(), 'fetched_at' => now()->toIso8601String()];
        } catch (GooglePlayException $e) {
            // Хвилину не повторюємо невдалий запит при кожному відкритті сторінки.
            Cache::put(self::FAILED, $e->getMessage(), 60);

            return [...$this->last(), 'error' => $e->getMessage()];
        }
        Cache::forget(self::FAILED);
        $this->remember($data);

        return [...$data, 'error' => null];
    }

    /**
     * Надіслати відповідь. Повторна відповідь замінює попередню.
     *
     * @return array{text: string, at: string|null}
     *
     * @throws GooglePlayException
     */
    public function reply(string $id, string $text): array
    {
        $response = $this->play->request('post', '/reviews/'.rawurlencode($id).':reply', ['replyText' => $text]);
        if ($response['status'] === 404) {
            throw new GooglePlayException('Google Play не знайшов цей відгук. Можливо, автор його видалив.', 404);
        }
        if ($response['status'] === 400) {
            throw new GooglePlayException('Google Play не прийняв відповідь. Перевірте довжину й текст.', 422);
        }
        $this->ensureOk($response['status']);
        $result = is_array($response['json']) ? (array) ($response['json']['result'] ?? []) : [];
        $reply = [
            'text' => is_string($result['replyText'] ?? null) ? $result['replyText'] : $text,
            'at' => self::time($result['lastEdited'] ?? null) ?? now()->toIso8601String(),
        ];

        $data = $this->last();
        $data['items'] = array_map(fn (array $item) => $item['id'] === $id ? [...$item, 'reply' => $reply, 'answered' => true, 'edited' => false] : $item, $data['items']);
        $this->remember($data);

        return $reply;
    }

    /**
     * @return list<array<string, mixed>>
     *
     * @throws GooglePlayException
     */
    private function fetch(): array
    {
        $items = [];
        $token = null;
        for ($page = 0; $page < self::PAGES; $page++) {
            $response = $this->play->request('get', '/reviews', ['maxResults' => 100, ...($token !== null ? ['token' => $token] : [])]);
            if ($response['status'] === 404) {
                throw new GooglePlayException('Google Play не знає такого застосунку. Перевірте назву пакета в інтеграції.', 503);
            }
            $this->ensureOk($response['status']);
            $json = is_array($response['json']) ? $response['json'] : [];
            foreach ((array) ($json['reviews'] ?? []) as $review) {
                $item = is_array($review) ? self::present($review) : null;
                if ($item !== null) {
                    $items[$item['id']] = $item;
                }
            }
            $token = $json['tokenPagination']['nextPageToken'] ?? null;
            if (! is_string($token) || $token === '') {
                break;
            }
        }
        usort($items, fn (array $a, array $b) => strcmp((string) $b['at'], (string) $a['at']));

        return $items;
    }

    /** @throws GooglePlayException */
    private function ensureOk(int $status): void
    {
        if ($status === 429) {
            throw new GooglePlayException('Google Play тимчасово обмежив запити. Спробуйте за годину.', 503);
        }
        if ($status < 200 || $status >= 300) {
            throw new GooglePlayException('Google Play тимчасово недоступний. Спробуйте ще раз за хвилину.', 503);
        }
    }

    /**
     * @param  array<string, mixed>  $review
     * @return array<string, mixed>|null
     */
    private static function present(array $review): ?array
    {
        $user = $developer = null;
        foreach ((array) ($review['comments'] ?? []) as $comment) {
            $user ??= is_array($comment['userComment'] ?? null) ? $comment['userComment'] : null;
            $developer = is_array($comment['developerComment'] ?? null) ? $comment['developerComment'] : $developer;
        }
        $id = $review['reviewId'] ?? null;
        if (! is_string($id) || $id === '' || $user === null) {
            return null;
        }
        // Заголовок і текст Google склеює табуляцією.
        $parts = explode("\t", (string) ($user['text'] ?? ''), 2);
        $title = count($parts) === 2 ? trim($parts[0]) : '';
        $at = self::time($user['lastModified'] ?? null);
        $replied = $developer !== null ? self::time($developer['lastModified'] ?? null) : null;
        // Автор змінив відгук після нашої відповіді — на нього знову варто відповісти.
        $edited = $developer !== null && $at !== null && $replied !== null && $at > $replied;
        $string = fn (string $key) => isset($user[$key]) && is_scalar($user[$key]) && (string) $user[$key] !== '' ? (string) $user[$key] : null;

        return [
            'id' => $id,
            'author' => is_string($review['authorName'] ?? null) && trim($review['authorName']) !== '' ? trim($review['authorName']) : null,
            'stars' => max(1, min(5, (int) ($user['starRating'] ?? 1))),
            'title' => $title !== '' ? $title : null,
            'text' => trim(count($parts) === 2 ? $parts[1] : $parts[0]),
            'language' => $string('reviewerLanguage'),
            'version' => $string('appVersionName') ?? $string('appVersionCode'),
            'device' => is_string($user['deviceMetadata']['productName'] ?? null) ? $user['deviceMetadata']['productName'] : $string('device'),
            'likes' => (int) ($user['thumbsUpCount'] ?? 0),
            'at' => $at,
            'reply' => $developer !== null ? ['text' => (string) ($developer['text'] ?? ''), 'at' => $replied] : null,
            'answered' => $developer !== null && ! $edited,
            'edited' => $edited,
        ];
    }

    private static function time(mixed $stamp): ?string
    {
        $seconds = is_array($stamp) ? (int) ($stamp['seconds'] ?? 0) : 0;

        return $seconds > 0 ? Carbon::createFromTimestampUTC($seconds)->toIso8601String() : null;
    }

    /** @return array{items: list<array<string, mixed>>, fetched_at: string|null} */
    private function last(): array
    {
        return $this->cached(self::LAST) ?? ['items' => [], 'fetched_at' => null];
    }

    /** @return array{items: list<array<string, mixed>>, fetched_at: string|null}|null */
    private function cached(string $key): ?array
    {
        $data = Cache::get($key);
        if (! is_array($data) || ! is_array($data['items'] ?? null)) {
            return null;
        }

        return [
            'items' => array_values(array_filter($data['items'], 'is_array')),
            'fetched_at' => is_string($data['fetched_at'] ?? null) ? $data['fetched_at'] : null,
        ];
    }

    /** @param  array{items: list<array<string, mixed>>, fetched_at: string|null}  $data */
    private function remember(array $data): void
    {
        Cache::put(self::FRESH, $data, now()->addMinutes(10));
        Cache::put(self::LAST, $data, now()->addDays(7));
    }
}
