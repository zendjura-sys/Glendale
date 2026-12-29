<?php

declare(strict_types=1);

/**
 * Команди бота: опис для реєстрації (php register.php) і обробники.
 * Нова команда: опис у definitions() і метод-обробник — потім знову php register.php.
 */
final class Commands
{
    /** @return list<array<string, mixed>> */
    public static function definitions(): array
    {
        return [
            ['name' => 'ping', 'description' => 'Перевірити, що бот живий'],
            ['name' => 'roll', 'description' => 'Кинути кубик', 'options' => [
                ['name' => 'sides', 'description' => 'Скільки граней (2–100)', 'type' => 4, 'required' => false],
            ]],
            ['name' => 'mute', 'description' => 'Тимчасово заборонити писати (потрібне право тайм-ауту)', 'options' => [
                ['name' => 'user', 'description' => 'Кого', 'type' => 6, 'required' => true],
                ['name' => 'minutes', 'description' => 'На скільки хвилин', 'type' => 4, 'required' => true],
                ['name' => 'reason', 'description' => 'Причина', 'type' => 3, 'required' => false],
            ]],
        ];
    }

    /** @return array<string, mixed> */
    public static function handle(array $interaction): array
    {
        if ($interaction['type'] === 2) {
            return match ($interaction['data']['name']) {
                'ping' => self::reply('Понг! 🏓', ephemeral: true),
                'roll' => self::roll(max(2, min(100, (int) (self::option($interaction, 'sides') ?? 6)))),
                'mute' => self::mute($interaction),
                default => self::reply('Невідома команда.', ephemeral: true),
            };
        }
        if ($interaction['type'] === 3) {
            [$action, $arg] = explode(':', (string) $interaction['data']['custom_id'], 2) + [1 => ''];
            if ($action === 'roll') {
                return ['type' => GameCon::UPDATE] + self::roll((int) $arg);
            }
        }

        return self::reply('Невідома команда.', ephemeral: true);
    }

    private static function roll(int $sides): array
    {
        return ['type' => GameCon::MESSAGE, 'data' => [
            'content' => '🎲 '.random_int(1, $sides)." (d{$sides})",
            'components' => [['type' => 1, 'components' => [['type' => 2, 'style' => 1, 'label' => 'Ще раз', 'custom_id' => "roll:{$sides}"]]]],
        ]];
    }

    /** PATCH /guilds/{id}/members/{id}. Власника й адміністраторів бот не обмежує. */
    private static function mute(array $interaction): array
    {
        if (empty($interaction['guild_id'])) {
            return self::reply('Лише в групах.', ephemeral: true);
        }
        $minutes = max(1, min(40320, (int) self::option($interaction, 'minutes')));
        $until = gmdate('c', time() + $minutes * 60);
        $reason = self::option($interaction, 'reason') ?? 'від '.$interaction['member']['user']['global_name'];
        try {
            GameCon::request('PATCH', "/guilds/{$interaction['guild_id']}/members/".self::option($interaction, 'user'), ['communication_disabled_until' => $until], $reason);

            return self::reply("Готово: тайм-аут на {$minutes} хв.", ephemeral: true);
        } catch (Throwable) {
            return self::reply('Не вийшло: перевірте права бота.', ephemeral: true);
        }
    }

    private static function option(array $interaction, string $name): mixed
    {
        foreach ($interaction['data']['options'] ?? [] as $option) {
            if ($option['name'] === $name) {
                return $option['value'];
            }
        }

        return null;
    }

    private static function reply(string $content, bool $ephemeral = false): array
    {
        return ['type' => GameCon::MESSAGE, 'data' => ['content' => $content] + ($ephemeral ? ['flags' => GameCon::EPHEMERAL] : [])];
    }
}
