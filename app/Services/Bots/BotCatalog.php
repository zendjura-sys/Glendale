<?php

namespace App\Services\Bots;

use App\Models\BotCommand;
use App\Models\DeveloperApp;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;

/**
 * Каталог ботів (як App Directory у Discord): розробник сам вмикає показ, додає опис і категорію.
 * Показуємо лише робочих ботів: увімкнені, публічні, не заблоковані, з токеном чи зібрані в конструкторі.
 * Адміністрація може прибрати бота з каталогу (бот при цьому працює далі).
 */
class BotCatalog
{
    public const CATEGORIES = [
        'moderation' => 'Модерація',
        'games' => 'Ігри й розваги',
        'rp' => 'Сім’ї та RP',
        'community' => 'Спільнота',
        'utility' => 'Корисне',
        'streams' => 'Стріми й медіа',
    ];

    public const SORTS = ['popular', 'new'];

    /** Мінімум для показу: опис від 20 символів. */
    public const DESCRIPTION_MIN = 20;

    /** @return Builder<DeveloperApp> */
    public function query(): Builder
    {
        return DeveloperApp::query()
            ->where('bot_enabled', true)->where('bot_public', true)->where('bot_listed', true)
            ->whereNull('blocked_at')->whereNull('bot_unlisted_at')
            ->where(fn (Builder $q) => $q->whereNotNull('bot_token')
                ->orWhere(fn (Builder $b) => $b->where('bot_builder->enabled', true)->whereNull('interactions_url')));
    }

    /**
     * @return LengthAwarePaginator<int, array<string, mixed>>
     */
    public function search(?string $q, ?string $category, string $sort = 'popular', int $perPage = 24): LengthAwarePaginator
    {
        $query = $this->query()->withCount(['botInstalls as installs' => fn (Builder $b) => $b->where('target_type', '!=', 'user')]);
        $q = trim((string) $q);
        if ($q !== '') {
            $like = '%'.str_replace(['%', '_'], ['\\%', '\\_'], mb_substr($q, 0, 60)).'%';
            $query->where(fn (Builder $b) => $b->where('bot_name', 'like', $like)->orWhere('name', 'like', $like)->orWhere('bot_description', 'like', $like));
        }
        if ($category !== null && array_key_exists($category, self::CATEGORIES)) {
            $query->where('bot_category', $category);
        }
        $sort === 'new' ? $query->latest('id') : $query->orderByDesc('installs')->latest('id');
        $page = $query->paginate($perPage)->withQueryString();
        $commands = BotCommand::query()->whereIn('developer_app_id', $page->getCollection()->modelKeys())->whereNull('bot_install_id')
            ->orderBy('name')->get(['developer_app_id', 'name'])->groupBy('developer_app_id');

        return $page->through(fn (DeveloperApp $app) => $this->card($app, (int) ($app->getAttribute('installs') ?? 0), array_values(array_map('strval', $commands->get($app->id)?->pluck('name')->take(8)->all() ?? []))));
    }

    /**
     * @param  list<string>  $commands
     * @return array<string, mixed>
     */
    public function card(DeveloperApp $app, int $installs, array $commands): array
    {
        return [
            'client_id' => $app->client_id,
            'name' => $app->botName(),
            'avatar' => $app->bot_avatar_url,
            'description' => $app->bot_description,
            'category' => $app->bot_category,
            'installs' => $installs,
            'commands' => $commands,
            'builder' => BotBuilder::active($app),
            'permissions' => (string) $this->permissions($app),
        ];
    }

    /** Права для кнопки «Додати»: за замовчуванням, а для фільтра слів конструктора — ще й модерація. */
    public function permissions(DeveloperApp $app): int
    {
        $mask = BotPermissions::DEFAULT;
        $filter = $app->bot_builder['filter'] ?? null;
        if (BotBuilder::active($app) && is_array($filter) && ($filter['words'] ?? []) !== []) {
            $mask |= BotPermissions::MANAGE_MESSAGES;
            if (($filter['action'] ?? '') === 'timeout') {
                $mask |= BotPermissions::MODERATE_MEMBERS;
            }
        }

        return $mask;
    }

    /** Чи бачать бота в каталозі (для картки в порталі: «у каталозі» / чому ні). */
    public function status(DeveloperApp $app): string
    {
        return match (true) {
            ! $app->bot_listed => 'off',
            $app->bot_unlisted_at !== null => 'removed',
            $this->query()->whereKey($app->id)->exists() => 'listed',
            default => 'not_ready',
        };
    }
}
