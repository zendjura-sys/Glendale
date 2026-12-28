<?php

namespace App\Support\Help;

use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;

/**
 * Довідка GameCon (/help): розділи → статті. Єдине джерело текстів — цей клас.
 *
 * Тексти — українські рядки-ключі: їх збирає scripts/i18n/extract-php.php у каталог перекладів,
 * а Translations::tree перекладає пропси Inertia мовою інтерфейсу (ключі блоків — не «body»,
 * бо «body» вважається текстом користувача і не перекладається).
 *
 * Блоки статті: p — абзац, h — підзаголовок, steps — кроки, list — список, tip — порада,
 * note — застереження, shot — справжній скриншот сайту з номерами на кнопках і підписами
 * (кадри знімає scripts/help-shots.cjs; ключ мітки — назва зони кадру). У тексті можна посилатися на сторінку сайту: [підпис](/шлях).
 * Розділ із module показується, лише коли модуль увімкнено (вимкнений розділ сайту — 404 і тут).
 *
 * @phpstan-type Block array{type: string, text?: string, items?: list<string>, shot?: string, alt?: string, pins?: list<array{at: string, text: string}>, web?: bool}
 * @phpstan-type Article array{slug: string, title: string, summary: string, blocks: list<Block>, related: list<string>}
 * @phpstan-type Category array{slug: string, title: string, summary: string, icon: string, module: string|null, articles: list<Article>}
 */
class HelpCatalog
{
    /** Дата останнього перегляду текстів (показується під статтею). */
    public const UPDATED = '2026-12-28';

    /**
     * Версія довідки: головне число — велика переробка, друге — нові статті, третє — правки.
     * Показується на головній довідки й під кожною статтею (сайт і застосунок).
     */
    public const VERSION = '3.1.0';

    /** Статті про ціни й оплату на сайті: застосунок їх не показує (правила Google Play). */
    private const WEB_ONLY = ['plus/buy-site', 'plus/cancel', 'plus/compare', 'plus/shop', 'creator/author-subscriptions'];

    /** Стаття про одну функцію зникає разом із нею: ключ плагіна з config/plugins.php. */
    private const NEEDS = [
        'safety/alerts' => 'air_alerts',
        'friends/ready' => 'ready_to_play',
        'friends/hub' => 'hub',
        'groups/clan-league' => 'clan_league',
        'groups/guild-raids' => 'guild_raids',
        'servers/deals' => 'game_deals',
        'cinema/movie-night' => 'movie_night',
        'cinema/waiting' => 'waiting_list',
        'moments/start-stream' => 'livecast',
        'moments/gamecast' => 'live_shows',
        'plus/shop' => 'cosmetics_shop',
        'creator/account-type' => 'account_types',
        'creator/media-kit' => 'media_kit',
        'creator/podcasts' => 'podcasts',
        'developers/bots' => 'gc_bots',
        'support/ideas' => 'ideas_board',
        'start/accounts' => 'account_switcher',
        'feed/topics' => 'topic_follows',
        'pc/chat-overlay' => 'pc_chat_overlay',
        'pc/replay' => 'pc_replay',
        'pc/library' => 'pc_library',
    ];

    public function __construct(private readonly ModuleManager $modules, private readonly Plugins $plugins) {}

    /**
     * Розділи, доступні на сайті (з урахуванням вимкнених модулів).
     *
     * @return list<Category>
     */
    public function categories(): array
    {
        // Гостям (і пошуковикам) довідку про кіно й музику не показуємо — вона для учасників.
        $guest = auth()->guest();

        $open = array_values(array_filter(
            request()->is('api/*') ? self::forApp(self::all()) : self::all(),
            fn (array $category) => ($category['module'] === null || $this->modules->enabled($category['module']))
                && ! ($guest && in_array($category['module'], ['cinema', 'music'], true)),
        ));

        return array_map(fn (array $category) => [...$category, 'articles' => array_values(array_filter(
            array_map(fn (array $article) => $this->withFeatures($category['slug'].'/'.$article['slug'], $article), $category['articles']),
            fn (array $article) => ! isset(self::NEEDS[$category['slug'].'/'.$article['slug']])
                || $this->plugins->on(self::NEEDS[$category['slug'].'/'.$article['slug']]),
        ))], $open);
    }

    /**
     * Рядки про окремі функції внизу статті: лише ті, що ввімкнені зараз.
     *
     * @param  Article  $article
     * @return Article
     */
    private function withFeatures(string $key, array $article): array
    {
        $lines = array_filter(
            HelpFeatures::LINES[$key] ?? [],
            fn (string $plugin) => $this->plugins->on($plugin) && ! (request()->is('api/*') && in_array($plugin, HelpFeatures::WEB_ONLY, true)),
            ARRAY_FILTER_USE_KEY,
        );
        if ($lines !== []) {
            $article['blocks'] = [...$article['blocks'], ['type' => 'h', 'text' => 'Що ще вміє GameCon'], ['type' => 'list', 'items' => array_values($lines)]];
        }

        return $article;
    }

    /**
     * Довідка для застосунку: без кіно (його там немає), статей і блоків про ціни та оплату на сайті.
     *
     * @param  list<Category>  $categories
     * @return list<Category>
     */
    private static function forApp(array $categories): array
    {
        $keep = fn (?string $text) => preg_match('/кіно|фільм|серіал/ui', (string) $text) !== 1;

        return array_map(fn (array $category) => [...$category, 'articles' => array_values(array_map(
            fn (array $article) => [...$article, 'blocks' => array_values(array_map(
                fn (array $block) => isset($block['items']) ? [...$block, 'items' => array_values(array_filter($block['items'], $keep))] : $block,
                array_filter(
                    $article['blocks'],
                    fn (array $block) => ! ($block['web'] ?? false) && ! str_starts_with($block['shot'] ?? '', 'plus') && $keep($block['text'] ?? null),
                ),
            ))],
            array_filter($category['articles'], fn (array $article) => ! in_array($category['slug'].'/'.$article['slug'], self::WEB_ONLY, true)),
        ))], array_values(array_filter($categories, fn (array $category) => $category['slug'] !== 'cinema')));
    }

    /** @return Category|null */
    public function category(string $slug): ?array
    {
        foreach ($this->categories() as $category) {
            if ($category['slug'] === $slug) {
                return $category;
            }
        }

        return null;
    }

    /** @return array{0: Category, 1: Article}|null */
    public function article(string $category, string $slug): ?array
    {
        $found = $this->category($category);
        foreach ($found['articles'] ?? [] as $article) {
            if ($article['slug'] === $slug) {
                return [$found, $article];
            }
        }

        return null;
    }

    /**
     * Пов’язані статті з посилань «розділ/стаття» (недоступні пропускаються).
     *
     * @param  list<string>  $keys
     * @return list<array{category: string, slug: string, title: string, summary: string}>
     */
    public function related(array $keys): array
    {
        $out = [];
        foreach ($keys as $key) {
            [$category, $slug] = array_pad(explode('/', $key, 2), 2, '');
            $found = $this->article($category, $slug);
            if ($found !== null) {
                $out[] = ['category' => $category, 'slug' => $slug, 'title' => $found[1]['title'], 'summary' => $found[1]['summary']];
            }
        }

        return $out;
    }

    /**
     * Уся довідка без фільтра модулів.
     *
     * @return list<Category>
     */
    public static function all(): array
    {
        return [
            Sections\StartSection::make(),
            Sections\FeedSection::make(),
            Sections\FriendsSection::make(),
            Sections\GroupsSection::make(),
            Sections\ServersSection::make(),
            Sections\CinemaSection::make(),
            Sections\MusicSection::make(),
            Sections\MomentsSection::make(),
            Sections\QuestsSection::make(),
            Sections\PlusSection::make(),
            Sections\CreatorSection::make(),
            Sections\DevelopersSection::make(),
            Sections\AppSection::make(),
            Sections\PcSection::make(),
            Sections\SafetySection::make(),
            Sections\RulesSection::make(),
            Sections\SupportSection::make(),
        ];
    }
}
