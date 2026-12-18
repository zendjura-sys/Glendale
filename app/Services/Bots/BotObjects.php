<?php

namespace App\Services\Bots;

use App\Models\BotInstall;
use App\Models\Clan;
use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\Conversation;
use App\Models\DeveloperApp;
use App\Models\Family;
use App\Models\Message;
use App\Models\User;

/**
 * Об’єкти API ботів у форматі Discord (User, Guild, Channel, Message). Ідентифікатори — рядки, як сніжинки (snowflake) Discord:
 * група = код типу × 10^15 + id (1 — сім’я, 2 — клан чи гільдія, 3 — спільнота), бот = 9 × 10^15 + id застосунку.
 */
class BotObjects
{
    public const GUILD_TYPES = ['family' => 1, 'clan' => 2, 'community' => 3];

    private const SHIFT = 1_000_000_000_000_000;

    public const BOT_PREFIX = 9;

    public static function guildId(string $type, int $id): string
    {
        return (string) (self::GUILD_TYPES[$type] * self::SHIFT + $id);
    }

    /** @return array{0: string, 1: int}|null */
    public static function parseGuild(string $value): ?array
    {
        if (! ctype_digit($value)) {
            return null;
        }
        $number = (int) $value;
        $type = array_search(intdiv($number, self::SHIFT), self::GUILD_TYPES, true);

        return $type === false ? null : [$type, $number % self::SHIFT];
    }

    public static function botUserId(int $appId): string
    {
        return (string) (self::BOT_PREFIX * self::SHIFT + $appId);
    }

    /** @return array<string, mixed> */
    public static function user(User $user): array
    {
        return [
            'id' => (string) $user->id,
            'username' => $user->username,
            'global_name' => $user->name,
            'avatar' => $user->avatar_url,
            'bot' => false,
        ];
    }

    /** @return array<string, mixed> */
    public static function botUser(DeveloperApp $app): array
    {
        return [
            'id' => self::botUserId($app->id),
            'username' => $app->botName(),
            'global_name' => $app->botName(),
            'avatar' => $app->bot_avatar_url,
            'bot' => true,
        ];
    }

    /**
     * Група («сервер» Discord) встановлення; для ЛС — канал без групи.
     *
     * @return array<string, mixed>
     */
    public static function guild(BotInstall $install, BotHub $hub): array
    {
        if ($install->target_type === 'user') {
            return ['id' => null, 'dm' => true, 'user_id' => (string) $install->target_id, 'permissions' => (string) $install->permissions,
                'channels' => $hub->channels($install)->map(fn (Conversation $c) => self::channel($c, $hub))->values()->all()];
        }
        $target = $hub->target($install->target_type, $install->target_id);

        return [
            'id' => self::guildId($install->target_type, $install->target_id),
            'name' => match (true) {
                $target instanceof Family => "[{$target->tag}] {$target->name}",
                $target instanceof Clan => $target->display_name,
                $target instanceof Community => $target->name,
                default => '',
            },
            'icon' => match (true) {
                $target instanceof Family, $target instanceof Clan => $target->logo_url,
                $target instanceof Community => $target->avatar_url,
                default => null,
            },
            'owner_id' => $target !== null && isset($target->owner_id) ? (string) $target->owner_id : null,
            // Вид групи GameCon: сім’я, клан, гільдія чи спільнота.
            'kind' => $target instanceof Clan && $target->type === 'guild' ? 'guild' : $install->target_type,
            'permissions' => (string) $install->permissions,
            'channels' => $hub->channels($install)->map(fn (Conversation $c) => self::channel($c, $hub))->values()->all(),
        ];
    }

    /**
     * Канал: 0 — текстовий, 5 — оголошення, 1 — особисті повідомлення (як у Discord).
     *
     * @return array<string, mixed>
     */
    public static function channel(Conversation $conversation, BotHub $hub): array
    {
        $target = $hub->conversationTarget($conversation);
        if ($target !== null && $target[0] === 'user') {
            $user = User::query()->find($target[1]);

            return ['id' => (string) $conversation->id, 'type' => 1, 'recipients' => $user !== null ? [self::user($user)] : []];
        }
        $channel = $conversation->community_channel_id !== null ? CommunityChannel::query()->find($conversation->community_channel_id) : null;

        return [
            'id' => (string) $conversation->id,
            'type' => $channel?->type === CommunityChannel::ANNOUNCEMENT ? 5 : 0,
            'guild_id' => $target !== null ? self::guildId($target[0], $target[1]) : null,
            'name' => $channel->name ?? ($conversation->title ?? 'чат'),
            'position' => $channel->position ?? 0,
            'topic' => $channel->topic ?? null,
        ];
    }

    /**
     * Повідомлення: автор — людина або бот (meta.bot), картки й кнопки — як надіслав бот.
     *
     * @return array<string, mixed>
     */
    public static function message(Message $message, ?BotHub $hub = null): array
    {
        $meta = $message->meta ?? [];
        $bot = is_array($meta['bot'] ?? null) ? $meta['bot'] : null;
        $author = $bot !== null
            ? ['id' => self::botUserId((int) ($bot['app_id'] ?? 0)), 'username' => (string) ($bot['name'] ?? 'Бот'), 'global_name' => (string) ($bot['name'] ?? 'Бот'), 'avatar' => $bot['avatar'] ?? null, 'bot' => true]
            : ($message->user !== null ? self::user($message->user) : ['id' => '0', 'username' => 'system', 'global_name' => 'GameCon', 'avatar' => null, 'bot' => false]);
        $target = $hub?->conversationTarget($message->conversation ?? Conversation::query()->findOrFail($message->conversation_id));
        $content = (string) $message->body;
        preg_match_all('/@([A-Za-z0-9_.]{3,32})/u', $content, $names);
        $mentions = $names[1] !== [] ? User::query()->whereIn('username', array_unique($names[1]))->limit(20)->get()->map(fn (User $u) => self::user($u))->values()->all() : [];

        return array_filter([
            'id' => (string) $message->id,
            'channel_id' => (string) $message->conversation_id,
            'guild_id' => $target !== null && $target[0] !== 'user' ? self::guildId($target[0], $target[1]) : null,
            'author' => $author,
            'content' => $content,
            'timestamp' => $message->created_at->toIso8601String(),
            'edited_timestamp' => $message->edited_at?->toIso8601String(),
            'mentions' => $mentions,
            'mention_everyone' => (bool) preg_match('/@(all|everyone|here)\b/u', $content),
            'embeds' => $meta['embeds'] ?? [],
            'components' => $meta['components'] ?? [],
            'attachments' => [],
            // 0 — звичайне, 19 — відповідь, 20 — відповідь на команду.
            'type' => isset($meta['interaction']) ? 20 : ($message->reply_to_id !== null ? 19 : 0),
            'message_reference' => $message->reply_to_id !== null ? ['message_id' => (string) $message->reply_to_id, 'channel_id' => (string) $message->conversation_id] : null,
            'interaction_metadata' => is_array($meta['interaction'] ?? null) ? $meta['interaction'] : null,
            'flags' => ($meta['loading'] ?? false) ? 128 : 0,
        ], fn ($value) => $value !== null);
    }
}
