<?php

namespace App\Services\Chat;

use App\Models\Clan;
use App\Models\Community;
use App\Models\Family;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\Movie;
use App\Models\Track;
use App\Models\User;
use App\Services\Hub\ChatSections;
use App\Support\Modules\ModuleManager;

/**
 * Внутрішнє посилання в чаті (шлях GameCon чи #розділ) → картка: назва, підпис, постер, кнопка «Відкрити».
 * Тайтл і трек — з постером/обкладинкою, гра — з жанрами, розділ — з назвою розділу.
 */
class LinkCards
{
    public function __construct(private readonly ModuleManager $modules) {}

    /**
     * Перша картка з тексту повідомлення (або null, якщо внутрішніх посилань немає).
     *
     * @return array{kind: string, id: int, title: string, hint: string, href: string, image: string|null, tags?: list<string>}|null
     */
    public function fromText(string $text, User $viewer): ?array
    {
        if (preg_match(self::linkPattern(), $text, $m)) {
            if ($card = $this->fromPath($m[1], $viewer)) {
                return $card;
            }
        }
        if (preg_match_all('/(?:^|\s)#([\p{L}\p{N}][\p{L}\p{N}_-]{0,39})/u', $text, $tags)) {
            foreach ($tags[1] as $tag) {
                if ($card = $this->fromSection($tag, $viewer)) {
                    return $card;
                }
            }
        }

        return null;
    }

    /**
     * Текст без внутрішнього посилання, з якого зроблено картку: у чаті лишається тільки блок.
     * Повертає null, якщо після посилання нічого не лишилось.
     *
     * @param  array<string, mixed>|null  $card
     */
    public static function withoutLink(?string $text, ?array $card): ?string
    {
        if ($text === null || ! is_array($card) || ! is_string($card['href'] ?? null)) {
            return $text;
        }
        $paths = [$card['href']];
        if (($card['kind'] ?? null) === 'track') {
            $paths[] = '/music?track='.(int) ($card['id'] ?? 0);
        }
        $result = preg_replace_callback(self::linkPattern(true), function (array $m) use ($paths) {
            $path = rtrim($m[2], '/.?');

            return in_array($path, $paths, true) ? $m[1] : $m[0];
        }, $text);
        $result = trim((string) preg_replace('/[ \t]{2,}/u', ' ', (string) $result));

        return $result === '' ? null : $result;
    }

    /** Внутрішнє посилання: шлях або повна адреса сайту (свій домен чи gamecon.online). */
    private static function linkPattern(bool $capturePrefix = false): string
    {
        $host = preg_quote((string) parse_url((string) config('app.url'), PHP_URL_HOST), '#');
        $hosts = $host !== '' ? "(?:{$host}|gamecon\\.online)" : 'gamecon\\.online';
        $lead = $capturePrefix ? '(^|\s)' : '(?:^|\s)';

        return '#'.$lead.'(?:https?://(?:www\.)?'.$hosts.')?(/[A-Za-z0-9_\-./?=&%]+)#u';
    }

    /**
     * @return array{kind: string, id: int, title: string, hint: string, href: string, image: string|null, tags?: list<string>}|null
     */
    public function fromPath(string $path, User $viewer): ?array
    {
        $parts = parse_url($path);
        $segments = array_values(array_filter(explode('/', (string) ($parts['path'] ?? ''))));
        parse_str((string) ($parts['query'] ?? ''), $query);
        $first = $segments[0] ?? '';
        $slug = $segments[1] ?? null;
        $on = fn (string $module) => $this->modules->enabled($module);

        $card = match (true) {
            // Посилання на повідомлення: картка однакова для всіх, бо її бачать і ті, хто не в тому чаті.
            $first === 'messages' && count($segments) === 2 && ctype_digit((string) $slug) && is_string($query['m'] ?? null) && ctype_digit($query['m']) && $on('messages') => [
                'kind' => 'message', 'id' => (int) $query['m'], 'title' => 'Повідомлення з чату', 'hint' => 'Лише для учасників',
                'href' => '/messages/'.(int) $slug.'?m='.(int) $query['m'], 'image' => null,
            ],
            $first === 'cinema' && $slug !== null && $on('cinema') => ($movie = Movie::query()->published()->where('slug', $slug)->first()) ? [
                'kind' => 'movie', 'id' => $movie->id, 'title' => $movie->title,
                'hint' => trim('Кіно'.($movie->year ? ' · '.$movie->year : '')),
                'href' => '/cinema/'.$movie->slug, 'image' => $movie->poster,
                'tags' => array_slice(array_values($movie->genres ?? []), 0, 3),
            ] : null,
            $first === 'games' && $slug !== null && $on('games') => ($game = Game::query()->published()->where('slug', $slug)->first()) ? [
                'kind' => 'game', 'id' => $game->id, 'title' => $game->name, 'hint' => 'Гра',
                'href' => '/games/'.$game->slug, 'image' => $game->cover,
                'tags' => array_slice(array_values($game->genres ?? []), 0, 3),
            ] : null,
            $first === 'servers' && $slug !== null && $on('servers') => ($server = GtaServer::query()->published()->where('slug', $slug)->first()) ? [
                'kind' => 'server', 'id' => $server->id, 'title' => $server->name, 'hint' => 'Сервер',
                'href' => '/servers/'.$server->slug, 'image' => $server->icon,
            ] : null,
            $first === 'music' && isset($query['track']) && $on('music') => ($track = Track::query()->find((int) $query['track'])) ? [
                'kind' => 'track', 'id' => $track->id, 'title' => $track->title, 'hint' => 'Музика · '.$track->artist,
                'href' => $track->album
                    ? '/music/album?'.http_build_query(['artist' => $track->artist, 'title' => $track->album])
                    : '/music/artist?'.http_build_query(['name' => $track->artist]),
                'image' => $track->cover_url,
            ] : null,
            $first === 'c' && $slug !== null && $on('communities') => ($community = Community::query()->where('slug', $slug)->first()) ? [
                'kind' => 'community', 'id' => $community->id, 'title' => $community->name, 'hint' => 'Спільнота',
                'href' => '/c/'.$community->slug, 'image' => $community->avatar_url,
            ] : null,
            $first === 'f' && $slug !== null && $on('families') => ($family = Family::query()->where('slug', $slug)->first()) ? [
                'kind' => 'family', 'id' => $family->id, 'title' => $family->name, 'hint' => 'Сім’я',
                'href' => '/f/'.$family->slug, 'image' => $family->logo_url,
            ] : null,
            $first === 'clans' && $slug !== null => ($clan = Clan::query()->where('slug', $slug)->first()) ? [
                'kind' => 'clan', 'id' => $clan->id, 'title' => $clan->name, 'hint' => $clan->type === 'guild' ? 'Гільдія' : 'Клан',
                'href' => '/clans/'.$clan->slug, 'image' => $clan->logo_url,
            ] : null,
            default => null,
        };
        if ($card !== null) {
            return $card;
        }

        // Розділ чи підрозділ: шлях збігається з пунктом меню режиму людини.
        $clean = '/'.implode('/', $segments);
        foreach (app(ChatSections::class)->for($viewer) as $section) {
            if ($section['parent'] === null && rtrim($section['href'], '/') === rtrim($clean, '/')) {
                return ['kind' => 'section', 'id' => 0, 'title' => $section['name'], 'hint' => 'Розділ GameCon', 'href' => $section['href'], 'image' => null];
            }
        }

        // Профіль: /нік.
        if (count($segments) === 1 && preg_match('/^[A-Za-z][A-Za-z0-9_.]{2,31}$/', $first)) {
            $user = User::query()->whereRaw('lower(username) = ?', [mb_strtolower($first)])->whereNull('banned_at')->first();
            if ($user !== null && ! $user->hiddenFrom($viewer)) {
                return ['kind' => 'profile', 'id' => $user->id, 'title' => $user->name, 'hint' => '@'.$user->username, 'href' => '/'.$user->username, 'image' => $user->avatar_url];
            }
        }

        return null;
    }

    /**
     * @return array{kind: string, id: int, title: string, hint: string, href: string, image: string|null}|null
     */
    public function fromSection(string $tag, User $viewer): ?array
    {
        $tag = mb_strtolower(rtrim($tag, '-_'));
        foreach (app(ChatSections::class)->for($viewer) as $section) {
            $slug = preg_replace('/[^\p{L}\p{N}_-]/u', '', (string) preg_replace('/\s+/u', '-', mb_strtolower(trim($section['name']))));
            if ($slug === $tag) {
                return [
                    'kind' => 'section', 'id' => 0, 'title' => $section['name'],
                    'hint' => $section['parent'] !== null ? 'Розділ · '.$section['parent'] : 'Розділ GameCon',
                    'href' => $section['href'], 'image' => null,
                ];
            }
        }

        return null;
    }
}
