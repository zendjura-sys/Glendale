<?php

namespace App\Services\Bots;

/**
 * Права бота — ті самі біти, що й у Discord, щоб розробники переносили ботів без змін.
 * Встановлювач бачить список і може зняти будь-яке право.
 */
final class BotPermissions
{
    public const VIEW_CHANNEL = 1 << 10;

    public const SEND_MESSAGES = 1 << 11;

    public const MANAGE_MESSAGES = 1 << 13;

    public const EMBED_LINKS = 1 << 14;

    public const READ_MESSAGE_HISTORY = 1 << 16;

    public const MENTION_EVERYONE = 1 << 17;

    public const USE_APPLICATION_COMMANDS = 1 << 31;

    /** Тайм-аут учасників (communication_disabled_until), як у Discord. */
    public const MODERATE_MEMBERS = 1 << 40;

    /** Назви для екрана встановлення. */
    public const LABELS = [
        self::VIEW_CHANNEL => 'Бачити канали й чати',
        self::SEND_MESSAGES => 'Надсилати повідомлення',
        self::EMBED_LINKS => 'Картки й кнопки в повідомленнях',
        self::READ_MESSAGE_HISTORY => 'Читати історію повідомлень',
        self::MANAGE_MESSAGES => 'Видаляти чужі повідомлення',
        self::MENTION_EVERYONE => 'Згадувати всіх (@all)',
        self::USE_APPLICATION_COMMANDS => 'Команди через «/»',
        self::MODERATE_MEMBERS => 'Тимчасово забороняти писати (тайм-аут)',
    ];

    public const DEFAULT = self::VIEW_CHANNEL | self::SEND_MESSAGES | self::EMBED_LINKS | self::READ_MESSAGE_HISTORY | self::USE_APPLICATION_COMMANDS;

    public static function all(): int
    {
        return array_reduce(array_keys(self::LABELS), fn (int $carry, int $bit) => $carry | $bit, 0);
    }

    /** Лише відомі біти (решту відкидаємо). */
    public static function clean(int $mask): int
    {
        return $mask & self::all();
    }

    public static function has(int $mask, int $permission): bool
    {
        return ($mask & $permission) === $permission;
    }

    /**
     * @return list<array{bit: int, label: string, on: bool}>
     */
    public static function describe(int $mask): array
    {
        $out = [];
        foreach (self::LABELS as $bit => $label) {
            $out[] = ['bit' => $bit, 'label' => $label, 'on' => self::has($mask, $bit)];
        }

        return $out;
    }
}
