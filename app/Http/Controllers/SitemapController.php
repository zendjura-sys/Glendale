<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\User;
use App\Services\Seo\PublicCatalog;
use App\Support\Help\HelpCatalog;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

/**
 * Карта сайту для пошуковиків: /sitemap.xml — індекс, /sitemaps/{частина}.xml — сторінки, ігри, сервери, сім’ї,
 * клани, добірки, спільноти й відкриті профілі. Велика частина ділиться: servers.xml, servers-2.xml…
 * Лише адреси, які справді індексуються (ті самі правила, що й на сторінках, — PublicCatalog). Кеш — година.
 */
class SitemapController extends Controller
{
    /** Адрес в одному файлі: менше за обмеження 50 000, щоб файл віддавався швидко. */
    public const CHUNK = 10000;

    /** Скільки адрес у частині щонайбільше. */
    private const LIMIT = 100000;

    private const COMMUNITIES = 5000;

    /** Частини карти сайту. Кіно й музика в карту не потрапляють: публічна частина сайту — про ігри й спільноти. */
    private const PARTS = ['pages', 'games', 'servers', 'families', 'clans', 'collections', 'communities', 'profiles'];

    /** Адреса запису, як часто міняється й вага. */
    private const CATALOG = ['games' => ['/games/', 'weekly', '0.7'], 'servers' => ['/servers/', 'daily', '0.7'], 'families' => ['/f/', 'weekly', '0.5'], 'clans' => ['/clans/', 'weekly', '0.5']];

    public function __construct(private readonly PublicCatalog $catalog) {}

    /** /sitemap.xml — індекс частин (лише ті, де є адреси) з датою останньої справжньої зміни. */
    public function __invoke(): Response
    {
        $xml = Cache::remember('sitemap.index', now()->addHour(), function () {
            $parts = [];
            foreach (self::PARTS as $part) {
                foreach (array_chunk($this->urls($part), self::CHUNK) as $i => $urls) {
                    $dates = array_filter(array_column($urls, 'lastmod'));
                    $parts[] = [
                        'loc' => url('/sitemaps/'.$part.($i > 0 ? '-'.($i + 1) : '').'.xml'),
                        'lastmod' => $dates !== [] ? max($dates) : null,
                    ];
                }
            }

            return view('seo.sitemap-index', ['parts' => $parts])->render();
        });

        return response($xml, 200, ['Content-Type' => 'application/xml; charset=UTF-8']);
    }

    /** /sitemaps/{part}.xml — одна частина (або її продовження: servers-2). */
    public function part(string $part): Response
    {
        [$name, $number] = [...explode('-', $part), null];
        $page = $number === null ? 1 : (int) $number;
        abort_unless(in_array($name, self::PARTS, true) && ($number === null || $page > 1), 404);
        $urls = array_slice($this->urls($name), ($page - 1) * self::CHUNK, self::CHUNK);
        abort_if($page > 1 && $urls === [], 404);
        $xml = view('seo.sitemap', ['urls' => $urls])->render();

        return response($xml, 200, ['Content-Type' => 'application/xml; charset=UTF-8']);
    }

    /**
     * @return list<array<string, string|null>>
     */
    private function urls(string $part): array
    {
        return Cache::remember('sitemap.urls.'.$part, now()->addHour(), fn () => match ($part) {
            'pages' => $this->pages(),
            'games', 'servers', 'families', 'clans' => $this->catalog($part),
            'collections' => $this->collections(),
            'communities' => $this->communities(),
            'profiles' => $this->profiles(),
            default => [],
        });
    }

    /** @return list<array<string, string|null>> */
    private function pages(): array
    {
        $urls = [
            ['loc' => url('/'), 'changefreq' => 'daily', 'priority' => '1.0'],
            ['loc' => url('/app'), 'changefreq' => 'weekly', 'priority' => '0.8'],
            ['loc' => url('/register'), 'changefreq' => 'monthly', 'priority' => '0.6'],
            ['loc' => url('/login'), 'changefreq' => 'monthly', 'priority' => '0.4'],
            ['loc' => url('/pricing'), 'changefreq' => 'weekly', 'priority' => '0.6'],
            ['loc' => url('/contacts'), 'changefreq' => 'monthly', 'priority' => '0.5'],
            ['loc' => url('/terms'), 'changefreq' => 'yearly', 'priority' => '0.3'],
            ['loc' => url('/privacy'), 'changefreq' => 'yearly', 'priority' => '0.3'],
            ['loc' => url('/account-deletion'), 'changefreq' => 'yearly', 'priority' => '0.3'],
            ['loc' => url('/child-safety'), 'changefreq' => 'yearly', 'priority' => '0.3'],
            ['loc' => url('/refund-policy'), 'changefreq' => 'yearly', 'priority' => '0.3'],
            ['loc' => url('/developers'), 'changefreq' => 'monthly', 'priority' => '0.5'],
            ['loc' => url('/changelog'), 'changefreq' => 'weekly', 'priority' => '0.5'],
        ];
        // Довідка: головна, розділи й статті (лише розділи з увімкненими модулями).
        $urls[] = ['loc' => url('/help'), 'lastmod' => HelpCatalog::UPDATED, 'changefreq' => 'weekly', 'priority' => '0.7'];
        foreach (app(HelpCatalog::class)->categories() as $category) {
            if (in_array($category['slug'], ['cinema', 'music', 'kino'], true)) {
                continue;
            }
            $urls[] = ['loc' => url('/help/'.$category['slug']), 'lastmod' => HelpCatalog::UPDATED, 'changefreq' => 'monthly', 'priority' => '0.5'];
            foreach ($category['articles'] as $article) {
                $urls[] = ['loc' => url('/help/'.$category['slug'].'/'.$article['slug']), 'lastmod' => HelpCatalog::UPDATED, 'changefreq' => 'monthly', 'priority' => '0.5'];
            }
        }

        return $urls;
    }

    /**
     * Розділ каталогу: сам список (якщо в ньому щось є) і варті індексу сторінки.
     *
     * @return list<array<string, string|null>>
     */
    private function catalog(string $kind): array
    {
        if (! $this->catalog->on($kind)) {
            return [];
        }
        [$path, $freq, $priority] = self::CATALOG[$kind];
        $urls = [];
        $last = null;
        foreach ($this->catalog->worthy($kind)->orderBy('id')->limit(self::LIMIT)->select(['slug', 'updated_at'])->toBase()->cursor() as $row) {
            $lastmod = $row->updated_at !== null ? Carbon::parse((string) $row->updated_at)->toAtomString() : null;
            $last = max($last, $lastmod);
            $urls[] = ['loc' => url($path.$row->slug), 'lastmod' => $lastmod, 'changefreq' => $freq, 'priority' => $priority];
        }

        return $urls === [] ? [] : [['loc' => url('/'.$kind), 'lastmod' => $last, 'changefreq' => 'daily', 'priority' => '0.8'], ...$urls];
    }

    /**
     * Добірки з власними адресами: жанри, сервери за мовою чи клієнтом, сім’ї сервера, клани гри.
     *
     * @return list<array<string, string|null>>
     */
    private function collections(): array
    {
        $urls = [];
        foreach (PublicCatalog::KINDS as $kind) {
            foreach ($this->catalog->collections($kind) as $collection) {
                $urls[] = ['loc' => url($collection['path']), 'lastmod' => $collection['lastmod'], 'changefreq' => 'daily', 'priority' => '0.6'];
            }
        }

        return $urls;
    }

    /**
     * Каталог спільнот і сторінки тих, що дозволили перегляд гостям (відкриті й показані в каталозі).
     *
     * @return list<array<string, string|null>>
     */
    private function communities(): array
    {
        if (! app(ModuleManager::class)->enabled('communities')) {
            return [];
        }
        $urls = [['loc' => url('/communities'), 'changefreq' => 'daily', 'priority' => '0.7']];
        if (app(Plugins::class)->on('community_access')) {
            Community::query()->where('guest_view', true)->where('is_listed', true)->where('privacy', Community::PRIVACY_OPEN)
                ->orderByDesc('members_count')->limit(self::COMMUNITIES)->get(['slug', 'updated_at'])
                ->each(function (Community $community) use (&$urls) {
                    $urls[] = ['loc' => url('/c/'.$community->slug.'/guest'), 'lastmod' => $community->updated_at?->toAtomString(), 'changefreq' => 'daily', 'priority' => '0.6'];
                });
        }

        return $urls;
    }

    /**
     * Лише відкриті профілі: не закриті, не заблоковані, не заморожені, з підтвердженою поштою.
     *
     * @return list<array<string, string|null>>
     */
    private function profiles(): array
    {
        return array_values(User::query()
            ->where('is_private', false)
            ->whereNull('banned_at')
            ->whereNull('frozen_at')
            ->whereNotNull('email_verified_at')
            ->whereNotNull('username')
            ->orderByDesc('updated_at')
            ->limit(self::LIMIT)
            ->get(['username', 'updated_at'])
            ->map(fn (User $user) => ['loc' => url('/'.$user->username), 'lastmod' => $user->updated_at?->toAtomString(), 'changefreq' => 'weekly', 'priority' => '0.5'])
            ->values()->all());
    }
}
