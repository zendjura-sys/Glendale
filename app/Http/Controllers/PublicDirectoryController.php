<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\Family;
use App\Models\Game;
use App\Models\GtaServer;
use App\Services\Seo\PublicCatalog;
use App\Support\Modules\ModuleManager;
use App\Support\PageSeo;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as BaseResponse;

/**
 * Каталоги серверів, сімей і кланів для гостей та добірки з власними адресами
 * (сервери за мовою, сім’ї сервера, клани гри, ігри за жанром). Учасник у каталозі бачить звичайну сторінку розділу.
 */
class PublicDirectoryController extends Controller
{
    private const PER_PAGE = 48;

    private const TITLES = ['games' => 'Каталог ігор', 'servers' => 'Сервери GTA', 'families' => 'Сім’ї на серверах GTA', 'clans' => 'Клани й гільдії'];

    private const SECTION = ['games' => 'Ігри', 'servers' => 'Сервери', 'families' => 'Сім’ї', 'clans' => 'Клани'];

    private const MEMBER = [
        'servers' => [ServerController::class, 'index'],
        'families' => [Families\FamilyController::class, 'index'],
        'clans' => [ClanController::class, 'index'],
    ];

    public function __construct(private readonly PublicCatalog $catalog) {}

    public function servers(Request $request): BaseResponse|Response
    {
        return $this->hub($request, 'servers');
    }

    public function families(Request $request): BaseResponse|Response
    {
        return $this->hub($request, 'families');
    }

    public function clans(Request $request): BaseResponse|Response
    {
        return $this->hub($request, 'clans');
    }

    /** /{kind}/{type}/{value}: добірка. Замало записів чи такої немає — 404, порожніх сторінок не буває. */
    public function collection(Request $request, string $type, string $value, string $kind): Response
    {
        abort_unless(app(ModuleManager::class)->enabled($kind), 404);
        $collection = $this->catalog->collection($kind, $type, $value);
        abort_if($collection === null, 404);

        return $this->directory($request, $kind, $collection);
    }

    private function hub(Request $request, string $kind): BaseResponse|Response
    {
        $user = $request->user();
        if ($user !== null) {
            if (app(SiteSettings::class)->get('email_verification') && ! $user->hasVerifiedEmail()) {
                return redirect()->route('verification.notice');
            }
            [$class, $method] = self::MEMBER[$kind];

            return app()->call([app($class), $method]);
        }
        $request->session()->put('url.intended', $request->fullUrl());

        return $this->directory($request, $kind, null);
    }

    /**
     * @param  array{kind: string, path: string, title: string, count: int, lastmod: string|null, type: string, value: string}|null  $collection
     */
    private function directory(Request $request, string $kind, ?array $collection): Response
    {
        $page = max(1, (int) $request->query('page', '1'));
        $relations = match ($kind) {
            'families' => ['server'],
            'clans' => ['game'],
            default => [],
        };
        /** @var LengthAwarePaginator<int, Game|GtaServer|Family|Clan> $items */
        $items = $this->catalog->items($kind, $collection)->with($relations)->paginate(self::PER_PAGE, page: $page);
        abort_if($page > 1 && $items->isEmpty(), 404);

        $title = $collection['title'] ?? self::TITLES[$kind];
        $path = $collection['path'] ?? '/'.$kind;
        $crumbs = [['GameCon', url('/')], [self::SECTION[$kind], url('/'.$kind)]];
        if ($collection !== null) {
            $crumbs[] = [$title, url($path)];
        }
        $cards = array_values(array_map(fn ($item) => self::card($item), $items->items()));
        $names = implode(', ', array_slice(array_column($cards, 'title'), 0, 4));
        $lead = $items->total() === 0 ? 'Тут поки порожньо.' : 'Усього: '.$items->total().'. Серед них: '.$names.'.';
        $links = array_values(array_map(
            fn (array $c) => ['title' => $c['title'], 'href' => $c['path'], 'count' => $c['count']],
            array_filter($this->catalog->collections($kind), fn (array $c) => $c['path'] !== $path),
        ));

        return Inertia::render('public/directory', [
            'directory' => [
                'kind' => $kind,
                'title' => $title,
                'lead' => $lead,
                'crumbs' => array_map(fn (array $c) => ['title' => $c[0], 'href' => parse_url($c[1], PHP_URL_PATH) ?: '/'], $crumbs),
                'items' => $cards,
                'links' => array_slice($links, 0, 40),
                'page' => $items->currentPage(),
                'pages' => $items->lastPage(),
                'path' => $path,
            ],
        ])->withViewData(PageSeo::directory($title, $lead, $path, $crumbs, $cards, array_slice($links, 0, 40), $items->currentPage(), $items->lastPage(), $request));
    }

    /**
     * Коротка картка для списку: лише те, що гість бачить і на самій сторінці.
     *
     * @return array{title: string, href: string, text: string, image: string|null}
     */
    public static function card(Game|GtaServer|Family|Clan $item): array
    {
        [$title, $href, $facts, $image] = match (true) {
            $item instanceof Game => [$item->name, '/games/'.$item->slug, [...array_slice($item->genres ?? [], 0, 2), $item->released?->format('Y')], $item->cover],
            $item instanceof GtaServer => [$item->name, '/servers/'.$item->slug, [GtaServer::MULTIPLAYERS[$item->multiplayer] ?? null, $item->players_online !== null ? 'Онлайн: '.$item->players_online : null], $item->icon],
            $item instanceof Family => ['['.$item->tag.'] '.$item->name, '/f/'.$item->slug, [$item->server?->status === GtaServer::STATUS_PUBLISHED ? $item->server->name : null, 'Учасників: '.$item->members_count], $item->logo_url],
            default => [$item->name, '/clans/'.$item->slug, [$item->game?->name, 'Учасників: '.$item->members_count], $item->logo_url],
        };

        return ['title' => (string) $title, 'href' => $href, 'text' => implode(' · ', array_filter($facts)), 'image' => $image];
    }
}
