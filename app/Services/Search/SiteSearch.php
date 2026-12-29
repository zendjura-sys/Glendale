<?php

namespace App\Services\Search;

use App\Models\Article;
use App\Models\Clan;
use App\Models\Community;
use App\Models\Family;
use App\Models\Game;
use App\Models\GameGuide;
use App\Models\GtaServer;
use App\Models\Movie;
use App\Models\Podcast;
use App\Models\Post;
use App\Models\Tournament;
use App\Models\Track;
use App\Models\User;
use App\Services\FriendshipService;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * Один пошук по людях, записах, іграх, кіно, музиці, серверах, спільнотах, кланах і сім’ях (№233: ще
 * записи, виправлення розкладки й сторінка /search з розділами). Розділ є, лише коли його модуль увімкнено.
 */
class SiteSearch
{
    public function __construct(private readonly ModuleManager $modules) {}

    /** Розділи пошуку в порядку показу → модуль, без якого розділу немає (null — є завжди). */
    public const KINDS = [
        'user' => null,
        'post' => 'feed',
        'community' => 'communities',
        'game' => 'games',
        'movie' => 'cinema',
        'track' => 'music',
        'server' => 'servers',
        'clan' => 'clans',
        'family' => 'families',
        'article' => 'articles',
        'guide' => 'games',
        'tournament' => 'servers',
        'podcast' => 'plugin:podcasts',
    ];

    /** Латинська розкладка ↔ українська (ЙЦУКЕН): «ghbdsn» → «привіт». */
    private const LAYOUT = [
        'q' => 'й', 'w' => 'ц', 'e' => 'у', 'r' => 'к', 't' => 'е', 'y' => 'н', 'u' => 'г', 'i' => 'ш', 'o' => 'щ', 'p' => 'з',
        '[' => 'х', ']' => 'ї', 'a' => 'ф', 's' => 'і', 'd' => 'в', 'f' => 'а', 'g' => 'п', 'h' => 'р', 'j' => 'о', 'k' => 'л',
        'l' => 'д', ';' => 'ж', "'" => 'є', 'z' => 'я', 'x' => 'ч', 'c' => 'с', 'v' => 'м', 'b' => 'и', 'n' => 'т', 'm' => 'ь',
        ',' => 'б', '.' => 'ю', '`' => 'ґ',
    ];

    /**
     * Від точного до приблизного (SmartSearch): перший рівень, на якому щось знайшлося.
     * `fixed` — запит в іншій розкладці, `near` — точних збігів немає, це схожі.
     *
     * @return array{q: string, fixed: string|null, near: bool, hits: list<array{kind: string, title: string, hint: string, href: string}>}
     */
    public function search(string $q, ?User $viewer = null, int $per = 3, ?string $only = null): array
    {
        foreach (SmartSearch::levels($q) as $level) {
            $hits = $this->find($level['fixed'] ?? $q, $level['phrases'], $viewer, $per, $only, $level['near']);
            if ($hits !== []) {
                return ['q' => $q, 'fixed' => $level['fixed'], 'near' => $level['near'], 'hits' => $hits];
            }
        }

        return ['q' => $q, 'fixed' => null, 'near' => false, 'hits' => []];
    }

    /** Той самий набір клавіш в іншій розкладці (лише коли запит цілком в одній із них). */
    public static function swapLayout(string $q): ?string
    {
        $lower = mb_strtolower($q);
        $chars = mb_str_split($lower);
        $toUk = self::LAYOUT;
        $toEn = array_flip(self::LAYOUT);
        foreach ([$toUk, $toEn] as $map) {
            $letters = array_filter($chars, fn (string $c) => trim($c) !== '' && ! is_numeric($c));
            if ($letters !== [] && array_diff($letters, array_keys($map)) === []) {
                return implode('', array_map(fn (string $c) => $map[$c] ?? $c, $chars));
            }
        }

        return null;
    }

    /**
     * Точні збіги, без виправлень.
     *
     * @return list<array{kind: string, title: string, hint: string, href: string}>
     */
    public function hits(string $q, ?User $viewer = null, int $per = 3, ?string $only = null): array
    {
        $levels = SmartSearch::levels($q);

        return $levels === [] ? [] : $this->find($q, $levels[0]['phrases'], $viewer, $per, $only, false);
    }

    /**
     * @param  list<list<list<string>>>  $phrases
     * @return list<array{kind: string, title: string, hint: string, href: string}>
     */
    private function find(string $q, array $phrases, ?User $viewer, int $per, ?string $only, bool $near): array
    {
        $hits = [];
        $wants = fn (string $kind) => ($only === null || $only === $kind) && $this->available($kind);

        if ($wants('user')) {
            self::matched($phrases, $q, User::query()->whereNull('banned_at')->whereNull('frozen_at'), ['name', 'username', 'first_name', 'last_name'])
                ->orderByDesc('last_seen_at')->limit($only === null ? $per + 2 : $per)->get()
                ->each(function (User $user) use (&$hits) {
                    $hits[] = ['kind' => 'user', 'title' => $user->name, 'hint' => '@'.$user->username, 'href' => '/'.$user->username];
                });
        }
        // Записи — лише ті, що людина й так бачить у стрічці (друзі, списки, закриті спільноти, блокування).
        // Схожі слова в довгих текстах дали б випадкові записи, тому тут лише точні.
        if ($wants('post') && ! $near && mb_strlen($q) >= 3) {
            $friendIds = $viewer ? app(FriendshipService::class)->friendIds($viewer) : [];
            self::matched($phrases, $q, Post::query()->visibleTo($viewer, $friendIds)
                ->where(fn (Builder $w) => $w->where('subscribers_only', false)->when($viewer, fn ($w) => $w->orWhere('author_id', $viewer?->id))), ['body'], false)
                ->with('author')->latest('id')->limit($per)->get()
                ->each(function (Post $post) use (&$hits, $q) {
                    $hits[] = ['kind' => 'post', 'title' => self::excerpt((string) $post->body, $q), 'hint' => $post->author->name ?? 'Запис', 'href' => '/posts/'.$post->id];
                });
        }
        if ($wants('community')) {
            self::matched($phrases, $q, Community::query()->where('is_listed', true), ['name', 'slug'])->orderByDesc('members_count')->limit($per)->get()
                ->each(function (Community $community) use (&$hits) {
                    $hits[] = ['kind' => 'community', 'title' => $community->name, 'hint' => 'Спільнота', 'href' => '/c/'.$community->slug];
                });
        }
        if ($wants('game')) {
            self::matched($phrases, $q, Game::query()->published(), ['name', 'aliases'])->orderByDesc('popularity')->limit($per)->get()
                ->each(function (Game $game) use (&$hits) {
                    $hits[] = ['kind' => 'game', 'title' => $game->name, 'hint' => 'Гра', 'href' => '/games/'.$game->slug];
                });
        }
        if ($wants('movie')) {
            self::matched($phrases, $q, Movie::query()->published(), ['title', 'title_original'])->limit($per)->get()
                ->each(function (Movie $movie) use (&$hits) {
                    $hits[] = ['kind' => 'movie', 'title' => $movie->title, 'hint' => 'Кіно', 'href' => '/cinema/'.$movie->slug];
                });
        }
        if ($wants('track')) {
            self::matched($phrases, $q, Track::query(), ['title', 'artist'])->limit($per)->get()
                ->each(function (Track $track) use (&$hits) {
                    $hits[] = ['kind' => 'track', 'title' => $track->title, 'hint' => 'Музика', 'href' => '/music?q='.urlencode($track->title)];
                });
        }
        if ($wants('server')) {
            self::matched($phrases, $q, GtaServer::query()->where('status', GtaServer::STATUS_PUBLISHED), ['name'])->limit($per)->get()
                ->each(function (GtaServer $server) use (&$hits) {
                    $hits[] = ['kind' => 'server', 'title' => $server->name, 'hint' => 'Сервер', 'href' => '/servers/'.$server->slug];
                });
        }
        if ($wants('clan')) {
            self::matched($phrases, $q, Clan::query(), ['name', 'tag'])->limit($per)->get()
                ->each(function (Clan $clan) use (&$hits) {
                    $hits[] = ['kind' => 'clan', 'title' => $clan->name, 'hint' => 'Клан', 'href' => '/clans/'.$clan->slug];
                });
        }
        if ($wants('family')) {
            self::matched($phrases, $q, Family::query(), ['name', 'tag'])->limit($per)->get()
                ->each(function (Family $family) use (&$hits) {
                    $hits[] = ['kind' => 'family', 'title' => $family->name, 'hint' => 'Сім’я', 'href' => '/f/'.$family->slug];
                });
        }

        if ($wants('article')) {
            self::matched($phrases, $q, Article::query()->published(), ['title', 'excerpt'])
                ->latest('published_at')->limit($per)->get()
                ->each(function (Article $article) use (&$hits) {
                    $hits[] = ['kind' => 'article', 'title' => $article->title, 'hint' => 'Стаття', 'href' => '/articles/'.$article->slug];
                });
        }
        if ($wants('guide')) {
            self::matched($phrases, $q, GameGuide::query()->whereHas('game', fn ($g) => $g->published()), ['title'])->with('game')->latest('id')->limit($per)->get()
                ->each(function (GameGuide $guide) use (&$hits) {
                    $hits[] = ['kind' => 'guide', 'title' => $guide->title, 'hint' => 'Гайд · '.$guide->game?->name, 'href' => '/games/'.$guide->game?->slug];
                });
        }
        if ($wants('tournament')) {
            self::matched($phrases, $q, Tournament::query()->where('status', '!=', Tournament::CANCELLED), ['title'])->latest('id')->limit($per)->get()
                ->each(function (Tournament $tournament) use (&$hits) {
                    $hits[] = ['kind' => 'tournament', 'title' => $tournament->title, 'hint' => 'Турнір', 'href' => '/tournaments/'.$tournament->id];
                });
        }
        if ($wants('podcast')) {
            self::matched($phrases, $q, Podcast::query(), ['title'])->orderByDesc('subscribers_count')->limit($per)->get()
                ->each(function (Podcast $podcast) use (&$hits) {
                    $hits[] = ['kind' => 'podcast', 'title' => $podcast->title, 'hint' => 'Подкаст', 'href' => '/podcasts/'.$podcast->id];
                });
        }

        return $hits;
    }

    /**
     * @template T of Model
     *
     * @param  list<list<list<string>>>  $phrases
     * @param  Builder<T>  $query
     * @param  non-empty-list<string>  $columns
     * @return Builder<T>
     */
    private static function matched(array $phrases, string $q, Builder $query, array $columns, bool $rank = true): Builder
    {
        SmartSearch::where($query, $columns, $phrases);
        if ($rank) {
            SmartSearch::rank($query, in_array('name', $columns, true) ? 'name' : 'title', $q);
        }

        return $query;
    }

    /** Розділ є в режимі глядача: увімкнено модуль (або плагін для «plugin:…»). */
    public function available(string $kind): bool
    {
        if (! array_key_exists($kind, self::KINDS)) {
            return false;
        }
        $need = self::KINDS[$kind];
        if ($need === null) {
            return true;
        }

        return str_starts_with($need, 'plugin:')
            ? app(Plugins::class)->on(substr($need, 7))
            : $this->modules->enabled($need);
    }

    /** Уривок запису навколо знайденого слова (до ~90 символів). */
    private static function excerpt(string $body, string $q): string
    {
        $text = trim((string) preg_replace('/\s+/u', ' ', strip_tags($body)));
        $at = mb_stripos($text, $q);
        $from = $at === false ? 0 : max(0, $at - 30);
        $cut = mb_substr($text, $from, 90);

        return ($from > 0 ? '…' : '').$cut.(mb_strlen($text) > $from + 90 ? '…' : '');
    }

    /**
     * Ігри за популярністю каталогу і фільми за переглядами на сайті.
     *
     * @return list<array{kind: string, title: string, hint: string, href: string}>
     */
    public function popular(): array
    {
        if (! app(Plugins::class)->on('popular_search')) {
            return [];
        }
        $hits = [];
        if ($this->modules->enabled('games')) {
            Game::query()->published()->orderByDesc('popularity')->orderBy('name')->limit(4)->get()
                ->each(function (Game $game) use (&$hits) {
                    $hits[] = ['kind' => 'game', 'title' => $game->name, 'hint' => 'Гра', 'href' => '/games/'.$game->slug];
                });
        }
        if ($this->modules->enabled('cinema')) {
            Movie::query()->published()->orderByDesc('views_count')->orderByDesc('id')->limit(4)->get()
                ->each(function (Movie $movie) use (&$hits) {
                    $hits[] = ['kind' => 'movie', 'title' => $movie->title, 'hint' => 'Кіно', 'href' => '/cinema/'.$movie->slug];
                });
        }

        return $hits;
    }
}
