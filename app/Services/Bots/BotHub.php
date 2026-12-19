<?php

namespace App\Services\Bots;

use App\Models\BotInstall;
use App\Models\Clan;
use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\DeveloperApp;
use App\Models\Family;
use App\Models\User;
use App\Services\Clans\ClanService;
use App\Services\Developer\DeveloperWebhooks;
use App\Services\Families\FamilyGate;
use App\Services\Groups\GroupAudit;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Боти GameCon: бот (застосунок розробника) встановлюють у сім’ю, клан чи гільдію,
 * спільноту або в особисті повідомлення людини. Канали встановлення — чати групи.
 */
class BotHub
{
    public function __construct(
        private readonly FamilyGate $gate,
        private readonly ClanService $clans,
    ) {}

    /** Бот, якого можна встановлювати: увімкнений, не заблокований, з токеном або зібраний у конструкторі. */
    public function usable(DeveloperApp $app, ?User $user = null): bool
    {
        return $app->bot_enabled && ! $app->blocked() && ($app->bot_token !== null || BotBuilder::active($app))
            && ($app->bot_public || ($user !== null && $user->id === $app->user_id));
    }

    public function target(string $type, int $id): Family|Clan|Community|User|null
    {
        return match ($type) {
            'family' => Family::query()->find($id),
            'clan' => Clan::query()->find($id),
            'community' => Community::query()->find($id),
            'user' => User::query()->find($id),
            default => null,
        };
    }

    public static function typeOf(Family|Clan|Community|User $target): string
    {
        return match (true) {
            $target instanceof Family => 'family',
            $target instanceof Clan => 'clan',
            $target instanceof Community => 'community',
            default => 'user',
        };
    }

    /** Хто може ставити й знімати ботів: керівники групи («Керувати сервером») або сама людина для ЛС. */
    public function canManage(?User $user, Family|Clan|Community|User $target): bool
    {
        if ($user === null) {
            return false;
        }
        if ($target instanceof User) {
            return $target->id === $user->id;
        }
        if ($user->isAdmin()) {
            return true;
        }

        return match (true) {
            $target instanceof Family => $this->gate->can($this->gate->member($target, $user), $target, 'settings.manage'),
            $target instanceof Clan => $this->clans->can($this->clans->member($target, $user), $target, 'settings.manage'),
            default => (bool) $target->membershipFor($user)?->isManager(),
        };
    }

    /**
     * Куди людина може встановити бота: групи, якими вона керує, і особисті повідомлення.
     *
     * @return list<array{type: string, id: int, name: string, hint: string}>
     */
    public function installTargets(User $user): array
    {
        $out = [['type' => 'user', 'id' => $user->id, 'name' => 'Особисті повідомлення', 'hint' => 'Лише ви й бот']];
        $families = Family::query()->whereIn('id', DB::table('family_members')->where('user_id', $user->id)->where('status', 'active')->select('family_id'))->get();
        foreach ($families as $family) {
            if ($this->canManage($user, $family)) {
                $out[] = ['type' => 'family', 'id' => $family->id, 'name' => "[{$family->tag}] {$family->name}", 'hint' => 'Сім’я'];
            }
        }
        $clans = Clan::query()->whereIn('id', DB::table('clan_members')->where('user_id', $user->id)->where('status', 'active')->select('clan_id'))->get();
        foreach ($clans as $clan) {
            if ($this->canManage($user, $clan)) {
                $out[] = ['type' => 'clan', 'id' => $clan->id, 'name' => $clan->display_name, 'hint' => $clan->type === 'guild' ? 'Гільдія' : 'Клан'];
            }
        }
        $communities = Community::query()->whereIn('id', DB::table('community_members')->where('user_id', $user->id)->select('community_id'))->get();
        foreach ($communities as $community) {
            if ($this->canManage($user, $community)) {
                $out[] = ['type' => 'community', 'id' => $community->id, 'name' => $community->name, 'hint' => 'Спільнота'];
            }
        }

        return $out;
    }

    /** @param  bool  $greet  false — без вітання (людина знову вмикає бота в ЛС) */
    public function install(DeveloperApp $app, User $actor, Family|Clan|Community|User $target, int $permissions, bool $greet = true): BotInstall
    {
        abort_unless($this->usable($app, $actor), 404, 'Цього бота не можна встановити.');
        abort_unless($this->canManage($actor, $target), 403, 'Встановлювати ботів можуть лише керівники групи.');
        $type = self::typeOf($target);
        $install = BotInstall::query()->updateOrCreate(
            ['developer_app_id' => $app->id, 'target_type' => $type, 'target_id' => $target->id],
            ['installed_by' => $actor->id, 'permissions' => BotPermissions::clean($permissions)],
        );
        if ($target instanceof User) {
            $this->directChannel($app, $target);
        }
        $this->forget($type, $target->id);
        Log::info('bots: installed', ['app' => $app->id, 'target' => $type.':'.$target->id, 'by' => $actor->id, 'permissions' => $install->permissions]);
        $this->emit($app, 'GUILD_CREATE', BotObjects::guild($install, $this));
        if ($install->wasRecentlyCreated) {
            if (! $target instanceof User) {
                app(GroupAudit::class)->record($target, $actor, 'bot.install', "«{$app->botName()}»");
            }
            BotStats::hit($app->id, 'installs');
            if ($greet) {
                rescue(fn () => app(BotBuilder::class)->welcome($app, $install, $actor), report: true);
            }
        }

        return $install;
    }

    public function uninstall(BotInstall $install, User $actor): void
    {
        $target = $this->target($install->target_type, $install->target_id);
        abort_unless($target !== null && $this->canManage($actor, $target), 403);
        $app = $install->app;
        $payload = $this->installPayload($install);
        $guild = BotObjects::guild($install, $this);
        $install->delete();
        if (! $target instanceof User) {
            app(GroupAudit::class)->record($target, $actor, 'bot.remove', "«{$app->botName()}»");
        }
        $this->forget($payload['type'], $payload['id']);
        BotStats::hit($app->id, 'uninstalls');
        Log::info('bots: removed', ['app' => $app->id, 'target' => $payload['type'].':'.$payload['id'], 'by' => $actor->id]);
        $this->emit($app, 'GUILD_DELETE', ['id' => $guild['id'], 'unavailable' => false]);
    }

    /**
     * Особисті повідомлення з ботом: окрема бесіда людини (одна на пару «людина — бот»).
     */
    public function directChannel(DeveloperApp $app, User $user): Conversation
    {
        $conversation = Conversation::query()->where('bot_app_id', $app->id)->where('owner_id', $user->id)->first();
        if ($conversation === null) {
            $conversation = DB::transaction(function () use ($app, $user) {
                $conversation = Conversation::query()->create([
                    'type' => Conversation::TYPE_GROUP,
                    'title' => $app->botName(),
                    'owner_id' => $user->id,
                    'bot_app_id' => $app->id,
                ]);
                $conversation->participants()->create(['user_id' => $user->id, 'role' => 'owner', 'joined_at' => now()]);

                return $conversation;
            });
        }

        return $conversation;
    }

    /**
     * Група, до якої належить бесіда: [тип, id] або null (звичайні бесіди людей).
     *
     * @return array{0: string, 1: int}|null
     */
    public function conversationTarget(Conversation $conversation): ?array
    {
        return Cache::remember('bots:conv-target:'.$conversation->id, 600, function () use ($conversation) {
            if ($conversation->bot_app_id !== null && $conversation->owner_id !== null) {
                return ['user', $conversation->owner_id];
            }
            if ($conversation->family_id !== null) {
                return ['family', $conversation->family_id];
            }
            if ($conversation->community_channel_id !== null) {
                $community = CommunityChannel::query()->whereKey($conversation->community_channel_id)->value('community_id');

                return $community !== null ? ['community', (int) $community] : null;
            }
            $clan = Clan::query()->where('conversation_id', $conversation->id)->value('id');

            return $clan !== null ? ['clan', (int) $clan] : null;
        });
    }

    /**
     * Встановлені в бесіді боти (для ЛС — лише свій бот).
     *
     * @return Collection<int, BotInstall>
     */
    public function installsIn(Conversation $conversation): Collection
    {
        $target = $this->conversationTarget($conversation);
        if ($target === null) {
            return new Collection;
        }
        $ids = Cache::remember("bots:installs:{$target[0]}:{$target[1]}", 600, fn () => BotInstall::query()
            ->where('target_type', $target[0])->where('target_id', $target[1])->pluck('id')->all());
        if ($ids === []) {
            return new Collection;
        }
        $installs = BotInstall::query()->with('app')->whereIn('id', $ids)->get()
            ->filter(fn (BotInstall $install) => $install->app->bot_enabled && ! $install->app->blocked());

        return $conversation->bot_app_id !== null
            ? $installs->where('developer_app_id', $conversation->bot_app_id)->values()
            : $installs->values();
    }

    /** Встановлення бота, з яким він може діяти в цій бесіді (з потрібним правом). */
    public function installFor(DeveloperApp $app, Conversation $conversation, int $permission = BotPermissions::VIEW_CHANNEL): ?BotInstall
    {
        $install = $this->installsIn($conversation)->firstWhere('developer_app_id', $app->id);

        return $install !== null && $install->can(BotPermissions::VIEW_CHANNEL) && $install->can($permission) ? $install : null;
    }

    /**
     * Бесіди («канали») встановлення: чат сім’ї чи клану, текстові канали спільноти, ЛС.
     *
     * @return Collection<int, Conversation>
     */
    public function channels(BotInstall $install): Collection
    {
        $ids = match ($install->target_type) {
            'family' => array_filter([Family::query()->whereKey($install->target_id)->value('conversation_id')]),
            'clan' => array_filter([Clan::query()->whereKey($install->target_id)->value('conversation_id')]),
            // Приватні канали спільноти бот не бачить (без ролі).
            'community' => CommunityChannel::query()->where('community_id', $install->target_id)
                ->whereIn('type', [CommunityChannel::TEXT, CommunityChannel::ANNOUNCEMENT])->where('is_private', false)
                ->whereNotNull('conversation_id')->orderBy('position')->pluck('conversation_id')->all(),
            'user' => Conversation::query()->where('bot_app_id', $install->developer_app_id)->where('owner_id', $install->target_id)->pluck('id')->all(),
            default => [],
        };

        return Conversation::query()->whereIn('id', $ids)->get();
    }

    /**
     * Канал спільноти, який бот бачить (приватні — ні).
     */
    public function botSees(Conversation $conversation): bool
    {
        if ($conversation->community_channel_id === null) {
            return true;
        }

        return CommunityChannel::query()->whereKey($conversation->community_channel_id)->where('is_private', false)->exists();
    }

    /**
     * @return array{id: int, type: string, id_target: int, name: string, permissions: string}&array<string, mixed>
     */
    public function installPayload(BotInstall $install): array
    {
        $target = $this->target($install->target_type, $install->target_id);

        return [
            'id' => $install->id,
            'type' => $install->target_type,
            'id_target' => $install->target_id,
            'name' => match (true) {
                $target instanceof Family => "[{$target->tag}] {$target->name}",
                $target instanceof Clan => $target->display_name,
                $target instanceof Community => $target->name,
                $target instanceof User => $target->name,
                default => '',
            },
            'permissions' => (string) $install->permissions,
            'channels' => $this->channels($install)->map(fn (Conversation $c) => ['id' => $c->id, 'name' => $c->title ?? 'чат'])->values()->all(),
        ];
    }

    /**
     * Встановлені в групі боти — для налаштувань групи.
     *
     * @return list<array<string, mixed>>
     */
    public function listFor(Family|Clan|Community|User $target): array
    {
        return array_values(BotInstall::query()->with('app')->where('target_type', self::typeOf($target))->where('target_id', $target->id)->latest('id')->get()
            ->map(fn (BotInstall $install) => [
                'id' => $install->id,
                'app_id' => $install->developer_app_id,
                'name' => $install->app->botName(),
                'avatar' => $install->app->bot_avatar_url,
                'description' => $install->app->description,
                'permissions' => BotPermissions::describe($install->permissions),
                'commands' => $install->app->bot_enabled ? BotCommandRegistry::namesFor($install) : [],
                'blocked' => $install->app->blocked() || ! $install->app->bot_enabled,
                'installed_at' => $install->created_at->toIso8601String(),
            ])->all());
    }

    /**
     * Подія для бота на його вебхук (замість шлюзу): підпис і повтори — у DeveloperWebhooks.
     *
     * @param  array<string, mixed>  $data
     */
    public function emit(DeveloperApp $app, string $event, array $data): void
    {
        // Вимкнені на сайті боти, заблоковані чи вимкнені розробником — не отримують жодних подій.
        if (! $app->bot_enabled || $app->blocked() || ! app(Plugins::class)->onForSite('gc_bots')) {
            return;
        }
        if ($app->webhook_url !== null) {
            rescue(fn () => app(DeveloperWebhooks::class)->emit($app, $event, $data), report: true);
        }
        // Шлюз реального часу: усі події бота без підписки , якщо бот ним користується.
        rescue(fn () => app(BotGateway::class)->dispatch($app, $event, $data), report: true);
    }

    public function forget(string $type, int $id): void
    {
        Cache::forget("bots:installs:{$type}:{$id}");
    }

    /** Бот — учасник бесіди? Для ЛС і груп, де його встановлено. */
    public static function participantOf(Conversation $conversation, User $user): bool
    {
        return ConversationParticipant::query()->where('conversation_id', $conversation->id)->where('user_id', $user->id)->whereNull('left_at')->exists();
    }
}
