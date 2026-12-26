<?php

namespace App\Services\Communities;

use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityLog;
use App\Models\CommunityRole;
use App\Models\User;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\DB;

/** Шаблони нової спільноти (config/community_templates.php): готові канали за категоріями й ролі. */
class CommunityTemplates
{
    public function __construct(private readonly CommunityChannels $channels, private readonly Plugins $plugins) {}

    /**
     * @return list<array{key: string, name: string, text: string, category: string, channels: list<array{name: string, type: string}>, roles: list<array{name: string, color: string}>}>
     */
    public function list(): array
    {
        if (! $this->plugins->on('community_templates') || ! $this->plugins->on('community_channels')) {
            return [];
        }
        $roles = $this->plugins->on('community_roles');
        $out = [];
        foreach ((array) config('community_templates') as $key => $t) {
            $channels = [];
            foreach ($t['channels'] as $list) {
                foreach ($list as [$name, $type]) {
                    $channels[] = ['name' => (string) $name, 'type' => (string) $type];
                }
            }
            $out[] = [
                'key' => (string) $key, 'name' => (string) $t['name'], 'text' => (string) $t['text'], 'category' => (string) $t['category'], 'channels' => $channels,
                'roles' => $roles ? array_values(array_map(fn (array $r) => ['name' => (string) $r[0], 'color' => (string) $r[1]], $t['roles'])) : [],
            ];
        }

        return $out;
    }

    /** Застосувати до щойно створеної спільноти. Невідомий чи порожній ключ — нічого не робить. */
    public function apply(Community $community, ?string $key, User $actor): void
    {
        $template = $key === null ? null : collect($this->list())->firstWhere('key', $key);
        if ($template === null) {
            return;
        }
        $forums = $this->plugins->on('community_forums');
        DB::transaction(function () use ($community, $key, $actor, $template, $forums) {
            foreach ((array) config("community_templates.{$key}.channels") as $category => $list) {
                $row = $this->channels->createCategory($community, (string) $category);
                foreach ($list as [$name, $type]) {
                    // Форуми вимкнено на сайті — замість форуму звичайний канал.
                    $type = $type === CommunityChannel::FORUM && ! $forums ? CommunityChannel::TEXT : $type;
                    $this->channels->createChannel($community, ['name' => $name, 'type' => $type, 'category_id' => $row->id], $actor);
                }
            }
            foreach ($template['roles'] as $i => $role) {
                CommunityRole::query()->create(['community_id' => $community->id, 'name' => $role['name'], 'color' => $role['color'], 'self_assign' => true, 'mentionable' => true, 'permissions' => 0, 'position' => $i]);
            }
            CommunityLog::record($community, $actor, 'template.apply', null, $template['name']);
        });
    }
}
