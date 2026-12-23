<?php

namespace App\Support;

use App\Models\Clan;
use App\Models\Community;
use App\Models\Family;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\Movie;
use App\Models\User;
use App\Services\Seo\OgCards;
use App\Services\Seo\PublicCatalog;
use App\Support\Plugins\Plugins;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Назва, опис, картинка й розмітка schema.org для відкритих сторінок (гра, профіль) —
 * передаються в шаблон через withViewData і потрапляють у <head> для пошуковиків і прев’ю посилань.
 */
class PageSeo
{
    /**
     * @param  array{average: float|null, count: int}|null  $rating  оцінка гравців GameCon
     * @param  list<array{title: string, links: list<array{title: string, href: string, text?: string}>}>  $sections
     * @return array<string, mixed>
     */
    public static function game(Game $game, ?array $rating = null, array $sections = []): array
    {
        $details = $game->details ?? [];
        $summary = is_string($details['summary'] ?? null) ? trim($details['summary']) : '';
        $platforms = implode(', ', array_map(fn (string $p) => Game::PLATFORMS[$p] ?? $p, $game->platforms ?? []));
        $description = $summary !== ''
            ? Str::limit(preg_replace('/\s+/u', ' ', $summary) ?? $summary, 200)
            : trim($game->name.($game->released ? ' ('.$game->released->format('Y').')' : '').' на GameCon: тімейти, клани, гайди й оцінка гравців.'.($game->genres ? ' '.implode(', ', $game->genres).'.' : '').($platforms !== '' ? ' '.$platforms.'.' : ''));

        $entity = array_filter([
            '@type' => 'VideoGame',
            '@id' => route('games.show', $game).'#game',
            'name' => $game->name,
            'url' => route('games.show', $game),
            'description' => $description,
            'image' => $game->cover ?: null,
            'genre' => $game->genres ?: null,
            'gamePlatform' => $platforms !== '' ? explode(', ', $platforms) : null,
            'datePublished' => $game->released?->toDateString(),
            'aggregateRating' => ($rating['average'] ?? null) !== null ? [
                '@type' => 'AggregateRating',
                'ratingValue' => $rating['average'],
                'bestRating' => 10,
                'worstRating' => 1,
                'ratingCount' => $rating['count'],
            ] : null,
        ], fn ($value) => $value !== null);

        $crumbs = [['GameCon', url('/')], ['Ігри', url('/games')], [$game->name, route('games.show', $game)]];

        return [
            'seoTitle' => $game->name.($game->released ? ' ('.$game->released->format('Y').')' : '').($game->genres ? ': '.implode(', ', array_slice($game->genres, 0, 2)) : ''),
            'seoBreadcrumbs' => $crumbs,
            'seoNoindex' => ! app(PublicCatalog::class)->isWorthy('games', $game->id),
            'seoText' => [
                'h1' => $game->name,
                'lead' => $summary !== '' ? $summary : $description,
                'crumbs' => $crumbs,
                'facts' => array_values(array_filter([
                    $game->genres ? ['label' => 'Жанри', 'value' => implode(', ', $game->genres)] : null,
                    $platforms !== '' ? ['label' => 'Платформи', 'value' => $platforms] : null,
                    $game->released ? ['label' => 'Дата виходу', 'value' => $game->released->format('d.m.Y')] : null,
                    ($rating['average'] ?? null) !== null ? ['label' => 'Оцінка гравців GameCon', 'value' => $rating['average'].' з 10, оцінок: '.$rating['count']] : null,
                ])),
                'sections' => $sections,
            ],
            'seoDescription' => $description,
            'seoImage' => $game->cover ?: null,
            'seoEntity' => $entity,
        ];
    }

    /**
     * @param  bool  $open  чи можна показувати «Про себе» (закритий профіль — лише ім’я)
     * @return array<string, mixed>
     */
    public static function profile(User $user, bool $open): array
    {
        $about = $open && is_string($user->about) ? trim($user->about) : '';
        $description = $about !== ''
            ? Str::limit(preg_replace('/\s+/u', ' ', $about) ?? $about, 200)
            : $user->name.' (@'.$user->username.') у GameCon — соцмережі, де свої завжди поруч.';

        return [
            'seoTitle' => $user->name.' (@'.$user->username.')',
            // Закритий, заморожений чи заблокований профіль у пошук не потрапляє.
            'seoNoindex' => $user->is_private || $user->isFrozen() || $user->isBanned(),
            'seoDescription' => $description,
            'seoImage' => app(Plugins::class)->on('og_cards') ? app(OgCards::class)->profileUrl($user, $open) : ($user->avatar_path ? $user->avatar_url : null),
            'seoImageSize' => app(Plugins::class)->on('og_cards'),
            'seoType' => 'profile',
            'seoText' => ['h1' => $user->name.' (@'.$user->username.')', 'lead' => $description, 'crumbs' => []],
            'seoEntity' => [
                '@type' => 'ProfilePage',
                '@id' => url('/'.$user->username).'#profile',
                'url' => url('/'.$user->username),
                'mainEntity' => array_filter([
                    '@type' => 'Person',
                    'name' => $user->name,
                    'alternateName' => '@'.$user->username,
                    'image' => $user->avatar_path ? $user->avatar_url : null,
                    'description' => $about !== '' ? $description : null,
                ], fn ($value) => $value !== null),
            ],
        ];
    }

    /**
     * Гостьова сторінка спільноти: назва, опис і картка для прев’ю посилання.
     *
     * @return array<string, mixed>
     */
    public static function community(Community $community): array
    {
        $about = is_string($community->description) ? trim($community->description) : '';
        $cards = app(Plugins::class)->on('og_cards');

        return [
            'seoTitle' => $community->name,
            'seoNoindex' => ! $community->is_listed || $community->privacy !== Community::PRIVACY_OPEN,
            'seoBreadcrumbs' => [['GameCon', url('/')], ['Спільноти', url('/communities')], [$community->name, url('/c/'.$community->slug.'/guest')]],
            'seoDescription' => $about !== '' ? Str::limit(preg_replace('/\s+/u', ' ', $about) ?? $about, 200) : $community->name.' — спільнота в GameCon.',
            'seoImage' => $cards ? app(OgCards::class)->communityUrl($community) : $community->avatar_url,
            'seoImageSize' => $cards,
            'seoEntity' => array_filter([
                '@type' => 'Organization',
                '@id' => url('/c/'.$community->slug.'/guest').'#community',
                'name' => $community->name,
                'url' => url('/c/'.$community->slug.'/guest'),
                'description' => $about !== '' ? Str::limit($about, 300) : null,
                'logo' => $community->avatar_url ?: null,
                'foundingDate' => $community->created_at->toDateString(),
                'interactionStatistic' => ['@type' => 'InteractionCounter', 'interactionType' => 'https://schema.org/JoinAction', 'userInteractionCount' => $community->members_count],
            ], fn ($value) => $value !== null),
            'seoText' => [
                'h1' => $community->name,
                'lead' => $about !== '' ? $about : $community->name.' — спільнота в GameCon.',
                'crumbs' => [['GameCon', url('/')], ['Спільноти', url('/communities')], [$community->name, url('/c/'.$community->slug.'/guest')]],
                'facts' => [['label' => 'Учасників', 'value' => (string) $community->members_count]],
            ],
        ];
    }

    /**
     * Службові сторінки, які не варто показувати в пошуку (вхід за кодом, відновлення пароля, 2FA тощо).
     * Головна сторінка входу й реєстрації — індексуються: їх шукають за назвою сайту.
     */
    public const NOINDEX_ROUTES = [
        'password.*', 'two-factor.*', 'verification.*', 'login.app.*', 'oauth.*', 'passkey.*',
        'communities.guest.store', 'share.intent',
    ];

    /**
     * Назва й опис для відкритих сторінок без власних даних (головна, вхід, правові сторінки).
     * Сторінка з withViewData має перевагу.
     *
     * @return array{seoTitle?: string, seoDescription?: string}
     */
    public static function route(?string $name): array
    {
        return match ($name) {
            'home' => ['seoTitle' => 'Соцмережа, де свої поруч'],
            'login' => ['seoTitle' => 'Вхід', 'seoDescription' => 'Увійдіть у GameCon: друзі, чати, голосові кімнати, сім’ї та спільноти чекають на вас.'],
            'register' => ['seoTitle' => 'Реєстрація', 'seoDescription' => 'Створіть акаунт GameCon за хвилину: знаходьте друзів, вступайте в сім’ї та спільноти, спілкуйтеся голосом і в чатах.'],
            'communities.index' => ['seoTitle' => 'Спільноти', 'seoDescription' => 'Спільноти GameCon за інтересами: новини, обговорення, голосові канали й події.'],
            'legal.pricing' => ['seoTitle' => 'GameCon+ і ціни', 'seoDescription' => 'Що дає GameCon+ і скільки коштує. Основні можливості GameCon безкоштовні.'],
            'legal.contacts' => ['seoTitle' => 'Контакти', 'seoDescription' => 'Як зв’язатися з командою GameCon: підтримка, співпраця й скарги.'],
            'legal.terms' => ['seoTitle' => 'Умови використання', 'seoDescription' => 'Умови використання GameCon: правила спільноти, права й обов’язки користувачів.'],
            'legal.privacy' => ['seoTitle' => 'Політика конфіденційності', 'seoDescription' => 'Які дані збирає GameCon, навіщо і як ними керувати.'],
            'legal.account-deletion' => ['seoTitle' => 'Видалення акаунта', 'seoDescription' => 'Як видалити акаунт GameCon, що зникає назавжди, а що зберігається за законом.'],
            'legal.child-safety' => ['seoTitle' => 'Безпека дітей', 'seoDescription' => 'Як GameCon захищає дітей і підлітків: правила, батьківський контроль і скарги.'],
            'legal.refund' => ['seoTitle' => 'Повернення коштів', 'seoDescription' => 'Як повернути кошти за GameCon+ та інші покупки.'],
            'developers.index' => ['seoTitle' => 'Розробникам', 'seoDescription' => 'API GameCon, OAuth, віджети для сайтів і Overlay SDK для ігор: підключіть свою гру чи сервіс.'],
            'changelog' => ['seoTitle' => 'Що нового', 'seoDescription' => 'Оновлення GameCon: нові функції сайту, застосунку й ПК-програми.'],
            default => [],
        };
    }

    /**
     * Хлібні крихти для пошуковиків (BreadcrumbList).
     *
     * @param  list<array{0: string, 1: string}>  $items  [назва, адреса] від головної вглиб
     * @return array<string, mixed>
     */
    public static function breadcrumbs(array $items): array
    {
        return [
            '@type' => 'BreadcrumbList',
            'itemListElement' => array_map(fn (array $item, int $i) => [
                '@type' => 'ListItem',
                'position' => $i + 1,
                'name' => $item[0],
                'item' => $item[1],
            ], $items, array_keys($items)),
        ];
    }

    /** Короткий опис для мета-тегів: без зайвих пробілів, до 200 символів. */
    private static function brief(?string $text): string
    {
        $text = trim((string) $text);

        return $text === '' ? '' : Str::limit(preg_replace('/\s+/u', ' ', $text) ?? $text, 200);
    }

    /**
     * Тайтл кіно: Movie / TVSeries для пошуковиків.
     *
     * @return array<string, mixed>
     */
    public static function movie(Movie $movie): array
    {
        $url = url('/cinema/'.$movie->slug);
        $kind = Movie::TYPES[$movie->type] ?? 'Фільм';
        $description = self::brief($movie->description) ?: $movie->title.($movie->year ? ' ('.$movie->year.')' : '').' — '.mb_strtolower($kind).' на GameCon: дивіться разом із друзями.';
        $rating = $movie->rating_imdb ?? $movie->rating_tmdb ?? $movie->rating_kp;

        return [
            'seoTitle' => $movie->title.($movie->year ? ' ('.$movie->year.')' : ''),
            'seoDescription' => $description,
            'seoImage' => $movie->backdrop ?: $movie->poster,
            'seoType' => 'video.'.($movie->type === 'movie' ? 'movie' : 'tv_show'),
            'seoEntity' => array_filter([
                '@type' => $movie->type === 'movie' || $movie->type === 'documentary' ? 'Movie' : 'TVSeries',
                '@id' => $url.'#title',
                'name' => $movie->title,
                'alternateName' => $movie->title_original ?: null,
                'url' => $url,
                'description' => $description,
                'image' => $movie->poster ?: null,
                'genre' => array_values(array_filter((array) ($movie->genres ?? []), 'is_string')) ?: null,
                'dateCreated' => $movie->year ? (string) $movie->year : null,
                'contentRating' => $movie->age_rating ?: null,
                'numberOfEpisodes' => $movie->type !== 'movie' && $movie->episodes_count ? $movie->episodes_count : null,
                'aggregateRating' => $rating ? ['@type' => 'AggregateRating', 'ratingValue' => (float) $rating, 'bestRating' => 10, 'worstRating' => 1, 'ratingCount' => 1] : null,
            ], fn ($value) => $value !== null),
        ];
    }

    /**
     * Ігровий сервер: GameServer (онлайн, статус) для пошуковиків.
     *
     * @param  array<string, mixed>  $entity  картка гостя (PublicPageController)
     * @return array<string, mixed>
     */
    public static function server(GtaServer $server, array $entity): array
    {
        $url = url('/servers/'.$server->slug);
        $client = in_array($server->multiplayer, ['own', 'other'], true) ? null : (GtaServer::MULTIPLAYERS[$server->multiplayer] ?? null);
        $about = $client !== null ? 'сервер GTA на '.$client : 'сервер GTA';
        $families = (int) ($server->families_count ?? 0);
        $description = self::brief($server->description) ?: self::brief($server->tagline)
            ?: $server->name.': '.$about.'. '.(GtaServer::PLATFORMS[$server->platform] ?? $server->platform).'.'.($families > 0 ? ' Сімей на GameCon: '.$families.'.' : '').' Онлайн, події й відгуки гравців.';

        return self::entity('servers', $server->id, $server->name.': '.$about, $description, $url, $entity, [
            '@type' => 'GameServer',
            '@id' => $url.'#server',
            'name' => $server->name,
            'url' => $url,
            'description' => $description,
            'image' => $server->icon ?: null,
            'game' => ['@type' => 'VideoGame', 'name' => match ($server->multiplayer) {
                'samp' => 'Grand Theft Auto: San Andreas',
                'ragemp', 'altv', 'fivem' => 'Grand Theft Auto V',
                default => 'Grand Theft Auto',
            }],
            'playersOnline' => $server->players_online,
            'serverStatus' => $server->players_online !== null ? 'https://schema.org/Online' : null,
        ]);
    }

    /**
     * Клан чи гільдія: Organization для пошуковиків.
     *
     * @param  array<string, mixed>  $entity
     * @return array<string, mixed>
     */
    public static function clan(Clan $clan, array $entity): array
    {
        $url = url('/clans/'.$clan->slug);
        $kind = Clan::TYPES[$clan->type] ?? 'Клан';
        $game = $clan->game?->name;
        $description = self::brief($clan->description)
            ?: $kind.' '.$clan->name.($game ? ' у грі '.$game : '').'. Учасників: '.$clan->members_count.'. Події, матчі й новини на GameCon.';

        return self::entity('clans', $clan->id, $clan->name.($clan->tag ? ' ['.$clan->tag.']' : '').': '.mb_strtolower($kind).($game ? ' у '.$game : ''), $description, $url, $entity, [
            '@type' => 'Organization',
            '@id' => $url.'#clan',
            'name' => $clan->name,
            'alternateName' => $clan->tag ?: null,
            'url' => $url,
            'description' => $description,
            'logo' => $clan->logo_url,
            'interactionStatistic' => self::members($clan->members_count),
        ]);
    }

    /**
     * Сім’я сервера: Organization. Лише публічне: назва, тег, опис, сервер і кількість учасників.
     *
     * @param  array<string, mixed>  $entity
     * @return array<string, mixed>
     */
    public static function family(Family $family, array $entity): array
    {
        $url = url('/f/'.$family->slug);
        $server = $family->server?->status === GtaServer::STATUS_PUBLISHED ? $family->server->name : null;
        $description = self::brief($family->description)
            ?: 'Сім’я ['.$family->tag.'] '.$family->name.($server ? ' на сервері '.$server : '').'. Учасників: '.$family->members_count.'. '.($family->is_recruiting ? 'Набір відкрито.' : 'Набір закрито.');

        return self::entity('families', $family->id, $family->name.' ['.$family->tag.']: сім’я'.($server ? ' на '.$server : ''), $description, $url, $entity, [
            '@type' => 'Organization',
            '@id' => $url.'#family',
            'name' => $family->name,
            'alternateName' => $family->tag,
            'url' => $url,
            'description' => $description,
            'logo' => $family->logo_url,
            'foundingDate' => $family->created_at->toDateString(),
            'interactionStatistic' => self::members($family->members_count),
        ]);
    }

    /** @return array<string, mixed>|null */
    private static function members(int $count): ?array
    {
        return $count > 0 ? ['@type' => 'InteractionCounter', 'interactionType' => ['@type' => 'JoinAction'], 'userInteractionCount' => $count] : null;
    }

    /**
     * Спільне для карток сервера, сім’ї й клану: крихти, noindex порожніх і той самий текст без JavaScript.
     *
     * @param  array<string, mixed>  $entity
     * @param  array<string, mixed>  $schema
     * @return array<string, mixed>
     */
    private static function entity(string $kind, int $id, string $title, string $description, string $url, array $entity, array $schema): array
    {
        $crumbs = [['GameCon', url('/')], ...array_map(fn (array $c) => [$c['title'], url($c['href'])], $entity['crumbs'])];

        return [
            'seoTitle' => $title,
            'seoBreadcrumbs' => $crumbs,
            'seoDescription' => $description,
            'seoImage' => $entity['image'] ?? null,
            'seoNoindex' => ! app(PublicCatalog::class)->isWorthy($kind, $id),
            'seoEntity' => array_filter($schema, fn ($value) => $value !== null),
            'seoText' => [
                'h1' => $entity['title'],
                'lead' => trim((string) $entity['description']) ?: $description,
                'crumbs' => $crumbs,
                'facts' => $entity['facts'],
                'sections' => $entity['links'],
            ],
        ];
    }

    /**
     * Каталог або добірка: CollectionPage зі списком і посиланнями на сусідні добірки.
     *
     * @param  list<array{0: string, 1: string}>  $crumbs
     * @param  list<array{title: string, href: string, text: string, image: string|null}>  $items
     * @param  list<array{title: string, href: string, count: int}>  $links
     * @return array<string, mixed>
     */
    public static function directory(string $title, string $lead, string $path, array $crumbs, array $items, array $links, int $page, int $pages, Request $request): array
    {
        $list = self::listing($request, $path, $page);
        $pager = [];
        foreach (range(1, $pages) as $n) {
            if ($n !== $page) {
                $pager[] = ['title' => 'Сторінка '.$n, 'href' => $path.($n > 1 ? '?page='.$n : '')];
            }
        }

        return [
            'seoTitle' => $title.($page > 1 ? ', сторінка '.$page : ''),
            'seoDescription' => Str::limit($title.'. '.$lead, 200),
            'seoBreadcrumbs' => $crumbs,
            ...$list,
            'seoNoindex' => $items === [] || $list['seoNoindex'],
            'seoEntity' => [
                '@type' => 'CollectionPage',
                '@id' => $list['seoCanonical'].'#list',
                'name' => $title,
                'url' => $list['seoCanonical'],
                'mainEntity' => [
                    '@type' => 'ItemList',
                    'numberOfItems' => count($items),
                    'itemListElement' => array_map(fn (array $item, int $i) => [
                        '@type' => 'ListItem', 'position' => $i + 1, 'name' => $item['title'], 'url' => url($item['href']),
                    ], $items, array_keys($items)),
                ],
            ],
            'seoText' => [
                'h1' => $title,
                'lead' => $lead,
                'crumbs' => $crumbs,
                'sections' => array_values(array_filter([
                    $items !== [] ? ['title' => 'Список', 'links' => $items] : null,
                    $pager !== [] ? ['title' => 'Сторінки', 'links' => $pager] : null,
                    $links !== [] ? ['title' => 'Добірки', 'links' => array_map(fn (array $l) => ['title' => $l['title'], 'href' => $l['href'], 'text' => (string) $l['count']], $links)] : null,
                ])),
            ],
        ];
    }

    /**
     * Каталог ігор: сторінки мають свої адреси й назви, пошук і фільтри в індекс не потрапляють.
     *
     * @param  list<array<string, mixed>>  $games  картки поточної сторінки
     * @param  list<array{title: string, path: string, count: int, ...}>  $collections
     * @return array<string, mixed>
     */
    public static function games(array $games, array $collections, int $page, int $pages, Request $request): array
    {
        $items = array_map(fn (array $g) => ['title' => (string) $g['name'], 'href' => '/games/'.$g['slug'], 'text' => '', 'image' => null], $games);
        $links = array_map(fn (array $c) => ['title' => $c['title'], 'href' => $c['path'], 'count' => $c['count']], $collections);
        $lead = 'Каталог мультиплеєрних ігор на GameCon: ПК, консолі й телефони. Тімейти, клани, гайди, оцінки гравців і знижки.';

        return [
            ...self::directory('Каталог ігор', $lead, '/games', [['GameCon', url('/')], ['Ігри', url('/games')]], $items, $links, $page, $pages, $request),
            'seoDescription' => $page > 1 ? 'Сторінка '.$page.'. '.$lead : $lead,
        ];
    }

    /** Мітки реклами й запрошень не створюють нової сторінки. */
    private const TRACKING = '/^(utm_|fbclid$|gclid$|ref$)/';

    /**
     * Список зі сторінками: ?page=N має власну канонічну адресу, а відфільтрований вигляд у пошук не потрапляє.
     *
     * @return array{seoCanonical: string, seoNoindex: bool}
     */
    public static function listing(Request $request, string $path, int $page): array
    {
        $filters = array_filter(
            array_diff_key($request->query(), ['page' => 1]),
            fn ($value, $key) => $value !== null && $value !== '' && ! preg_match(self::TRACKING, (string) $key),
            ARRAY_FILTER_USE_BOTH,
        );

        return ['seoCanonical' => url($path).($page > 1 ? '?page='.$page : ''), 'seoNoindex' => $filters !== []];
    }

    /**
     * Сторінка застосунку: MobileApplication з посиланням на магазин.
     *
     * @param  array<string, string>  $links
     * @param  list<string>  $platforms
     * @return array<string, mixed>
     */
    public static function app(array $links, ?string $version, array $platforms = []): array
    {
        $store = $links['google_play'] ?? null;
        $for = $platforms === [] ? '' : ' для '.implode(', ', $platforms);

        return [
            'seoTitle' => 'Застосунок GameCon'.$for,
            'seoDescription' => 'GameCon у телефоні: друзі, чати й голосові кімнати, спільноти й сім’ї — завжди поруч у застосунку'.$for.'.',
            'seoEntity' => array_filter([
                '@type' => 'MobileApplication',
                '@id' => url('/app').'#app',
                'name' => 'GameCon',
                'url' => url('/app'),
                'operatingSystem' => $platforms === [] ? null : implode(', ', $platforms),
                'applicationCategory' => 'SocialNetworkingApplication',
                'softwareVersion' => $version,
                'downloadUrl' => $store,
                'installUrl' => $store,
                'offers' => ['@type' => 'Offer', 'price' => 0, 'priceCurrency' => 'UAH'],
            ], fn ($value) => $value !== null),
        ];
    }
}
