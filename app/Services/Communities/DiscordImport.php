<?php

namespace App\Services\Communities;

use App\Models\BotLink;
use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityRole;
use App\Models\CommunityWikiPage;
use App\Models\User;
use App\Services\Bots\DiscordApi;

/**
 * Перенесення сервера Discord у спільноту однією кнопкою (група 15C): категорії й канали,
 * ролі (з кольором, для вибору при вступі) і закріплені повідомлення — у вікі-сторінку.
 * Повторний запуск нічого не дублює: однакові назви пропускаються.
 */
class DiscordImport
{
    private const PIN_CHANNELS = 15;

    public const WIKI_SLUG = 'discord-pins';

    public function __construct(private readonly DiscordApi $discord, private readonly CommunityChannels $channels) {}

    public function link(Community $community): ?BotLink
    {
        return BotLink::query()->where('platform', BotLink::DISCORD)->where('owner_type', 'community')
            ->where('owner_id', $community->id)->whereNotNull('guild_id')->first();
    }

    /**
     * @return array{categories: int, channels: int, roles: int, pins: int}
     */
    public function run(Community $community, User $actor): array
    {
        $link = $this->link($community);
        abort_if($link === null, 422, 'Спершу підключіть бота Discord до спільноти.');
        abort_unless($this->discord->configured(), 422, 'Бот Discord не налаштований на сайті.');
        $guild = (string) $link->guild_id;
        $structure = $this->discord->structure($guild);
        abort_if($structure === [], 422, 'Discord не віддав канали сервера — перевірте права бота.');

        $done = ['categories' => 0, 'channels' => 0, 'roles' => 0, 'pins' => 0];
        $categories = [];
        $existingCats = $community->channelCategories()->pluck('id', 'name')->all();
        foreach ($structure as $row) {
            if ($row['type'] !== 4) {
                continue;
            }
            $name = mb_substr($row['name'], 0, 40);
            if (isset($existingCats[$name])) {
                $categories[$row['id']] = (int) $existingCats[$name];

                continue;
            }
            if ($community->channelCategories()->count() >= CommunityChannels::MAX_CATEGORIES) {
                break;
            }
            $categories[$row['id']] = $this->channels->createCategory($community, $name)->id;
            $done['categories']++;
        }

        $existing = $community->channels()->pluck('name')->map(fn ($n) => mb_strtolower((string) $n))->all();
        $textIds = [];
        foreach ($structure as $row) {
            if ($row['type'] === 4) {
                continue;
            }
            if (in_array($row['type'], [0, 5], true)) {
                $textIds[$row['id']] = $row['name'];
            }
            $name = mb_substr($row['name'], 0, 40);
            if (in_array(mb_strtolower($name), $existing, true) || $community->channels()->count() >= CommunityChannels::MAX_CHANNELS) {
                continue;
            }
            $this->channels->createChannel($community, [
                'name' => $name,
                'type' => match ($row['type']) {
                    2 => CommunityChannel::VOICE, 5 => CommunityChannel::ANNOUNCEMENT, default => CommunityChannel::TEXT
                },
                'category_id' => $row['parent_id'] !== null ? ($categories[$row['parent_id']] ?? null) : null,
                'topic' => $row['topic'] !== null ? mb_substr($row['topic'], 0, 200) : null,
            ], $actor);
            $existing[] = mb_strtolower($name);
            $done['channels']++;
        }

        $roleNames = CommunityRole::query()->where('community_id', $community->id)->pluck('name')->map(fn ($n) => mb_strtolower((string) $n))->all();
        $position = (int) CommunityRole::query()->where('community_id', $community->id)->max('position');
        foreach ($this->discord->rolesFull($guild) as $role) {
            $name = mb_substr($role['name'], 0, 40);
            if (in_array(mb_strtolower($name), $roleNames, true) || CommunityRole::query()->where('community_id', $community->id)->count() >= CommunityRole::MAX) {
                continue;
            }
            CommunityRole::query()->create([
                'community_id' => $community->id, 'name' => $name, 'color' => $role['color'],
                'discord_role_id' => $role['id'], 'self_assign' => false, 'position' => ++$position,
            ]);
            $roleNames[] = mb_strtolower($name);
            $done['roles']++;
        }

        $body = '';
        foreach (array_slice($textIds, 0, self::PIN_CHANNELS, true) as $id => $name) {
            $pins = $this->discord->pins((string) $id);
            if ($pins === []) {
                continue;
            }
            $body .= "## #{$name}\n\n";
            foreach ($pins as $pin) {
                $body .= '> '.str_replace("\n", "\n> ", trim($pin['content']))."\n>\n> — {$pin['author']}\n\n";
                $done['pins']++;
            }
        }
        if ($body !== '') {
            CommunityWikiPage::query()->updateOrCreate(
                ['community_id' => $community->id, 'slug' => self::WIKI_SLUG],
                ['title' => 'Закріплене з Discord', 'body' => mb_substr($body, 0, 60000), 'updated_by' => $actor->id],
            );
        }

        return $done;
    }
}
