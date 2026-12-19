<?php

namespace App\Services\Bots;

use App\Models\Community;
use App\Models\DeveloperApp;
use App\Models\User;
use App\Services\CommunityService;

/**
 * Тестова група для бота: закрита, прихована з каталогу спільнота розробника, де бот уже стоїть з усіма
 * правами. Тут можна гратися командами й подіями, не чіпаючи справжніх людей. Одна на застосунок.
 */
class BotSandbox
{
    public const PERMISSIONS = BotPermissions::DEFAULT | BotPermissions::MANAGE_MESSAGES
        | BotPermissions::MENTION_EVERYONE | BotPermissions::MODERATE_MEMBERS;

    public function __construct(private CommunityService $communities, private BotHub $hub) {}

    public function find(DeveloperApp $app): ?Community
    {
        return $app->sandbox_community_id === null ? null
            : Community::query()->where('owner_id', $app->user_id)->find($app->sandbox_community_id);
    }

    /** Відкрити наявну або створити нову; бот (пере)встановлюється з повними правами. */
    public function open(DeveloperApp $app, User $owner): Community
    {
        $community = $this->find($app);
        if ($community === null) {
            $community = $this->communities->create($owner, [
                'name' => mb_substr('Тест · '.$app->botName(), 0, 100),
                'type' => Community::TYPE_GROUP,
                'category' => 'it',
                'privacy' => Community::PRIVACY_CLOSED,
                'wall' => Community::WALL_OPEN,
            ]);
            $community->forceFill([
                'is_listed' => false,
                'description' => 'Тестова група бота «'.$app->botName().'». Її бачите лише ви й ті, кого запросите.',
            ])->save();
            $app->forceFill(['sandbox_community_id' => $community->id])->save();
        }
        $this->hub->install($app, $owner, $community, self::PERMISSIONS);

        return $community;
    }
}
