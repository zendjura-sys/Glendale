<?php

namespace App\Services\Cinema;

use App\Models\MovieSource;
use App\Models\User;
use App\Support\Net\PublicUrl;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Знаходить плеєри, що не відкриваються. Нічого не видаляє й не переставляє в базі: лише позначає, а сторінка
 * фільму показує такі плеєри останніми. Щойно плеєр знову відкрився — позначка зникає сама.
 */
class PlayerHealth
{
    /** Скільки разів поспіль плеєр має не відкритися, щоб його визнали неробочим: одна збійна мить — ще не поломка. */
    public const FAILS = 3;

    /** Скільки різних людей мають поскаржитися за REPORT_DAYS днів. */
    public const REPORTS = 3;

    public const REPORT_DAYS = 3;

    /** Робочий плеєр перевіряємо раз на стільки днів. */
    private const RECHECK_DAYS = 7;

    /** Текст сторінки плеєра, коли відео в провайдера вже немає. */
    private const GONE = '/(video|file|page|видео|відео|файл|фильм|серия)\s+(was\s+|has\s+been\s+|был[оа]?\s+|було\s+)?(not found|removed|deleted|не найден|удален|удалён|не знайден|видален)|>\s*404\s*</iu';

    public function __construct(private readonly PublicUrl $net) {}

    /**
     * Чергова порція: спершу ті, що вже не відкрилися, далі — ще не перевірені й давно перевірені, популярні фільми вперед.
     *
     * @return array{checked: int, failed: int}
     */
    public function run(int $limit = 80): array
    {
        $retry = MovieSource::query()->where('fail_count', '>', 0)
            ->where(fn (Builder $q) => $q->where('checked_at', '<', now()->subMinutes(50))->where('fail_count', '<', self::FAILS)->orWhere('checked_at', '<', now()->subDay()))
            ->orderBy('checked_at')->limit(intdiv($limit, 2))->get();
        $rest = MovieSource::query()->select('movie_sources.*')->join('movies', 'movies.id', '=', 'movie_sources.movie_id')
            ->whereNull('movies.deleted_at')->where('movies.is_published', true)->where('movie_sources.is_hidden', false)->where('fail_count', 0)
            ->where(fn (Builder $q) => $q->whereNull('checked_at')->orWhere('checked_at', '<', now()->subDays(self::RECHECK_DAYS)))
            ->orderByDesc('movies.views_count')->orderBy('movie_sources.id')->limit($limit - $retry->count())->get();

        $failed = 0;
        foreach ($retry->concat($rest) as $source) {
            $failed += $this->check($source) === false ? 1 : 0;
        }

        return ['checked' => $retry->count() + $rest->count(), 'failed' => $failed];
    }

    /** true — відкрився, false — ні, null — невідомо (провайдер не пускає сервер, але людину може пустити). */
    public function check(MovieSource $source): ?bool
    {
        $ok = $this->probe($source->link);
        $source->checked_at = now();
        if ($ok === true) {
            $source->fail_count = 0;
            $source->failed_since = null;
        } elseif ($ok === false) {
            $source->fail_count = min(1000, $source->fail_count + 1);
            if ($source->fail_count >= self::FAILS) {
                $source->failed_since ??= now();
            }
        }
        $source->save();

        return $ok;
    }

    private function probe(string $link): ?bool
    {
        $url = str_starts_with($link, '//') ? 'https:'.$link : $link;
        $target = $this->net->inspect($url);
        if ($target['reason'] !== null) {
            return $target['reason'] === PublicUrl::UNRESOLVED ? false : null;
        }
        try {
            $response = Http::timeout(10)->connectTimeout(5)
                ->withHeaders(['Referer' => (string) config('app.url').'/', 'User-Agent' => 'Mozilla/5.0 (compatible; GameConBot/1.0)'])
                ->withOptions(['allow_redirects' => false, 'curl' => [CURLOPT_RESOLVE => [$target['host'].':'.$target['port'].':'.implode(',', $target['ips'])]]])
                ->get($url);
        } catch (Throwable) {
            return false;
        }
        $status = $response->status();

        return match (true) {
            in_array($status, [404, 410], true), $status >= 500 => false,
            // Переадресація й відмова саме нашому серверу (403, 429, 451) нічого не кажуть про глядача.
            $status >= 300 => null,
            // Лише коротка сторінка-повідомлення: у великій сторінці плеєра ці слова можуть бути в перекладах кнопок.
            strlen($response->body()) < 6000 && preg_match(self::GONE, $response->body()) === 1 => false,
            default => true,
        };
    }

    /** Скарга глядача «не відкривається». Повторна від тієї самої людини не рахується. */
    public function report(MovieSource $source, User $user): void
    {
        DB::table('movie_source_reports')->updateOrInsert(['movie_source_id' => $source->id, 'user_id' => $user->id], ['created_at' => now()]);
        // Перевіримо позачергово під час найближчого запуску.
        if ($source->fail_count === 0) {
            $source->forceFill(['checked_at' => null])->save();
        }
    }

    /**
     * Плеєри, які зараз вважаємо неробочими: не відкрилися серверу або поскаржилися кілька людей.
     *
     * @param  Collection<int, MovieSource>  $sources
     * @return array<int, true>
     */
    public function broken(Collection $sources): array
    {
        $ids = $sources->pluck('id')->all();
        if ($ids === []) {
            return [];
        }
        $out = $sources->filter(fn (MovieSource $s) => $s->failed_since !== null)->pluck('id')->all();
        $reported = DB::table('movie_source_reports')->whereIn('movie_source_id', $ids)->where('created_at', '>=', now()->subDays(self::REPORT_DAYS))
            ->groupBy('movie_source_id')->havingRaw('count(*) >= ?', [self::REPORTS])->pluck('movie_source_id')->all();

        return array_fill_keys(array_map(intval(...), [...$out, ...$reported]), true);
    }

    /**
     * Для адмінки: скільки неробочих у кожного провайдера й найпопулярніші фільми з ними.
     *
     * @return array{by_provider: array<string, int>, movies: list<array{id: int, title: string, players: int, all: bool}>}
     */
    public function summary(): array
    {
        $bad = fn (): Builder => MovieSource::query()->whereNotNull('failed_since')->where('is_hidden', false);
        $rows = $bad()->join('movies', 'movies.id', '=', 'movie_sources.movie_id')->whereNull('movies.deleted_at')
            ->selectRaw('movies.id, movies.title, count(*) as players')->groupBy('movies.id', 'movies.title', 'movies.views_count')
            ->orderByDesc('movies.views_count')->limit(12)->toBase()->get();
        $total = MovieSource::query()->whereIn('movie_id', $rows->pluck('id'))->where('is_hidden', false)
            ->selectRaw('movie_id, count(*) as n')->groupBy('movie_id')->pluck('n', 'movie_id');

        return [
            'by_provider' => $bad()->selectRaw('provider, count(*) as n')->groupBy('provider')->pluck('n', 'provider')->map(fn ($n) => (int) $n)->all(),
            'movies' => array_values($rows->map(fn ($r) => ['id' => (int) $r->id, 'title' => (string) $r->title, 'players' => (int) $r->players, 'all' => (int) $r->players >= (int) ($total[$r->id] ?? 0)])->all()),
        ];
    }
}
