<?php

namespace App\Services\Notify;

use App\Models\Family;

/**
 * Дії просто зі сповіщення — у центрі сповіщень, у шторці Android і на годиннику:
 * «Відповісти» на коментар чи згадку, «Піду» на подію, «Підмінити» на зміні в сім’ї.
 * Кожна дія — звичайний запит сайту (той самий шлях є в мосту застосунку).
 */
class NotifyActions
{
    public const REPLY = ['post_comment', 'comment_reply', 'wall_post', 'post_quote', 'mention'];

    /**
     * @param  array<string, mixed>  $data
     * @return list<array{key: string, label: string, method: string, path: string, body: array<string, mixed>, input?: string, done: string}>
     */
    public static function for(array $data): array
    {
        $kind = (string) ($data['kind'] ?? '');
        $url = (string) ($data['url'] ?? '');

        if (in_array($kind, self::REPLY, true)) {
            $post = (int) ($data['post_id'] ?? (preg_match('#^/posts/(\d+)#', $url, $m) ? $m[1] : 0));

            return $post > 0 ? [[
                'key' => 'reply', 'label' => 'Відповісти', 'method' => 'POST', 'path' => "/posts/{$post}/comments",
                'body' => [], 'input' => 'body', 'done' => 'Відповідь надіслано.',
            ]] : [];
        }

        if (in_array($kind, ['game_night_invite', 'game_night_set'], true) && preg_match('#^/game-nights/(\d+)#', $url, $m)) {
            return [[
                'key' => 'going', 'label' => 'Піду', 'method' => 'POST', 'path' => "/game-nights/{$m[1]}/respond",
                'body' => ['status' => 'going'], 'done' => 'Ви йдете на ігровий вечір.',
            ]];
        }

        // OPEN — не запит, а перехід: сторінка сервера з адресою й входом.
        if ($kind === 'server_slot') {
            return [['key' => 'join', 'label' => 'Увійти', 'method' => 'OPEN', 'path' => $url, 'body' => [], 'done' => 'Відкрийте сторінку сервера.']];
        }

        // «Це не я» на новому вході: завершити інші входи й отримати лист для нового пароля.
        if ($kind === 'new_login') {
            return [[
                'key' => 'not_me', 'label' => 'Це не я', 'method' => 'POST', 'path' => '/settings/security/not-me',
                'body' => [], 'done' => 'Інші входи завершено — перевірте пошту.',
            ]];
        }

        if ($kind === 'event_reminder' && is_string($data['rsvp'] ?? null)) {
            return [[
                'key' => 'going', 'label' => 'Піду', 'method' => 'POST', 'path' => $data['rsvp'],
                'body' => ['going' => true], 'done' => 'Відмітили: ви йдете.',
            ]];
        }

        if ($kind === 'family_rally' && isset($data['rally_id'], $data['family_id'])) {
            $slug = Family::query()->whereKey((int) $data['family_id'])->value('slug');
            $action = fn (string $key, string $label, bool $going, string $done) => [
                'key' => $key, 'label' => $label, 'method' => 'POST', 'path' => "/f/{$slug}/rally/{$data['rally_id']}/reply",
                'body' => ['going' => $going], 'done' => $done,
            ];

            return is_string($slug) ? [$action('going', 'Їду', true, 'Сім’я бачить, що ви їдете.'), $action('cant', 'Не можу', false, 'Відповідь надіслано.')] : [];
        }

        if ($kind === 'family_shift_swap' && isset($data['shift_id'], $data['family_id'])) {
            $slug = Family::query()->whereKey((int) $data['family_id'])->value('slug');

            return is_string($slug) ? [[
                'key' => 'take_shift', 'label' => 'Підмінити', 'method' => 'POST', 'path' => "/f/{$slug}/shifts/{$data['shift_id']}/swap/offer",
                'body' => [], 'done' => 'Чекаємо підтвердження керівництва.',
            ]] : [];
        }

        return [];
    }
}
