<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Families\FamilyController;
use App\Models\Clan;
use App\Models\Family;
use App\Models\GtaServer;
use App\Models\Movie;
use App\Services\Seo\PublicCatalog;
use App\Services\Seo\RelatedLinks;
use App\Support\Modules\ModuleManager;
use App\Support\PageSeo;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as BaseResponse;

/**
 * Сторінки тайтлу кіно, сервера й клану за одним адресом для всіх: учасник бачить звичайну сторінку,
 * гість і пошуковик — легку картку з назвою, описом, фактами й розміткою schema.org (і кнопку «Увійти»).
 */
class PublicPageController extends Controller
{
    public function movie(Request $request, Movie $movie): BaseResponse|Response|JsonResponse
    {
        if ($request->user()) {
            return $this->member($request, fn () => app()->call([app(CinemaController::class), 'show'], ['movie' => $movie]));
        }
        abort_unless($movie->is_published, 404);
        $card = $movie->toCard();
        $facts = array_values(array_filter([
            ['label' => 'Тип', 'value' => $card['type_label']],
            $movie->year ? ['label' => 'Рік', 'value' => (string) $movie->year] : null,
            $card['genres'] ? ['label' => 'Жанри', 'value' => implode(', ', $card['genres'])] : null,
            $card['rating'] ? ['label' => 'Рейтинг', 'value' => number_format((float) $card['rating'], 1)] : null,
            $movie->age_rating ? ['label' => 'Вік', 'value' => (string) $movie->age_rating] : null,
            $movie->episodes_count && $movie->type !== 'movie' ? ['label' => 'Серій', 'value' => (string) $movie->episodes_count] : null,
        ]));

        return $this->guest($request, [
            'kind' => 'movie',
            'title' => $movie->title,
            'subtitle' => $movie->title_original,
            'image' => $card['poster'],
            'cover' => $card['backdrop'],
            'description' => $movie->description,
            'facts' => $facts,
            'cta' => 'Увійдіть, щоб дивитися разом із друзями, ставити оцінки й складати списки.',
        ], PageSeo::movie($movie));
    }

    public function server(Request $request, GtaServer $server): BaseResponse|Response|JsonResponse
    {
        if ($request->user()) {
            return $this->member($request, fn () => app()->call([app(ServerController::class), 'show'], ['server' => $server]));
        }
        abort_unless($server->status === GtaServer::STATUS_PUBLISHED, 404);
        $server->loadCount(['families' => fn ($q) => $q->whereIn('status', Family::WORKING)]);
        $card = $server->toCard();
        $facts = array_values(array_filter([
            ['label' => 'Платформа', 'value' => $card['platform_label']],
            $card['multiplayer_label'] ? ['label' => 'Мультиплеєр', 'value' => (string) $card['multiplayer_label']] : null,
            $server->players_online !== null ? ['label' => 'Онлайн', 'value' => $server->players_online.($server->players_max ? ' / '.$server->players_max : '')] : null,
            $server->discord_members ? ['label' => 'Discord', 'value' => (string) $server->discord_members] : null,
        ]));

        $entity = [
            'kind' => 'server',
            'title' => $server->name,
            'subtitle' => $server->tagline,
            'image' => $card['icon'],
            'cover' => null,
            'description' => $server->description,
            'facts' => $facts,
            'cta' => 'Увійдіть, щоб знайти сім’ю на сервері, голосувати й залишати відгуки.',
            'crumbs' => $this->crumbs('Сервери', '/servers', $server->name, '/servers/'.$server->slug),
            'links' => app(RelatedLinks::class)->server($server),
        ];

        return $this->guest($request, $entity, PageSeo::server($server, $entity));
    }

    public function clan(Request $request, Clan $clan): BaseResponse|Response|JsonResponse
    {
        if ($request->user()) {
            return $this->member($request, fn () => app()->call([app(ClanController::class), 'show'], ['clan' => $clan]));
        }
        $clan->loadMissing('game');
        $card = $clan->toCard();
        $facts = array_values(array_filter([
            ['label' => 'Тип', 'value' => $card['type_label']],
            $clan->tag ? ['label' => 'Тег', 'value' => '['.$clan->tag.']'] : null,
            ['label' => 'Учасників', 'value' => (string) $clan->members_count],
            $clan->game ? ['label' => 'Гра', 'value' => $clan->game->name] : null,
            ['label' => 'Набір', 'value' => $card['is_recruiting'] ? 'Відкритий' : 'Закритий'],
        ]));

        $entity = [
            'kind' => 'clan',
            'title' => $clan->name,
            'subtitle' => $clan->tag ? '['.$clan->tag.']' : null,
            'image' => $card['logo_url'],
            'cover' => null,
            'description' => $clan->description,
            'facts' => $facts,
            'join' => $clan->is_recruiting ? $clan->join_mode : Clan::JOIN_CLOSED,
            'cta' => 'Увійдіть, щоб вступити в клан, бачити події й матчі.',
            'crumbs' => $this->crumbs('Клани', '/clans', $clan->name, '/clans/'.$clan->slug),
            'links' => app(RelatedLinks::class)->clan($clan),
        ];

        return $this->guest($request, $entity, PageSeo::clan($clan, $entity));
    }

    /** Сім’я для гостя: без імен учасників, казни, звітів і рангів. Лідер може закрити сторінку в налаштуваннях. */
    public function family(Request $request, Family $family): BaseResponse|Response|JsonResponse
    {
        if ($request->user()) {
            return $this->member($request, fn () => app()->call([app(FamilyController::class), 'show'], ['family' => $family]));
        }
        abort_unless($family->isActive(), 404);
        if (! app(PublicCatalog::class)->open('families')->whereKey($family->id)->exists()) {
            return redirect()->guest(route('login'));
        }
        $family->loadMissing('server');
        $server = app(ModuleManager::class)->enabled('servers') && $family->server?->status === GtaServer::STATUS_PUBLISHED ? $family->server : null;
        $entity = [
            'kind' => 'family',
            'title' => $family->name,
            'subtitle' => '['.$family->tag.']',
            'image' => $family->logo_url,
            'cover' => null,
            'description' => $family->description,
            'facts' => array_values(array_filter([
                $server ? ['label' => 'Сервер', 'value' => $server->name] : null,
                ['label' => 'Учасників', 'value' => (string) $family->members_count],
                ['label' => 'Набір', 'value' => $family->is_recruiting ? 'Відкритий' : 'Закритий'],
                ['label' => 'На GameCon з', 'value' => $family->created_at->format('d.m.Y')],
            ])),
            'join' => $family->is_recruiting ? 'request' : 'closed',
            'cta' => 'Увійдіть, щоб подати заявку й побачити склад сім’ї.',
            'crumbs' => $this->crumbs('Сім’ї', '/families', $family->name, '/f/'.$family->slug),
            'links' => app(RelatedLinks::class)->family($family),
        ];

        return $this->guest($request, $entity, PageSeo::family($family, $entity));
    }

    /** @return list<array{title: string, href: string}> */
    private function crumbs(string $section, string $href, string $name, string $path): array
    {
        return [['title' => $section, 'href' => $href], ['title' => $name, 'href' => $path]];
    }

    /** Учасник: ті самі вимоги, що й для решти сайту (підтверджена пошта, якщо ввімкнено). */
    private function member(Request $request, callable $show): BaseResponse|Response|JsonResponse
    {
        if (app(SiteSettings::class)->get('email_verification') && ! $request->user()?->hasVerifiedEmail()) {
            return redirect()->route('verification.notice');
        }

        return $show();
    }

    /**
     * @param  array<string, mixed>  $entity
     * @param  array<string, mixed>  $seo
     */
    private function guest(Request $request, array $entity, array $seo): Response
    {
        // Після входу — назад на цю сторінку.
        $request->session()->put('url.intended', $request->url());

        return Inertia::render('public/entity', ['entity' => ['page_title' => $seo['seoTitle'] ?? $entity['title'], ...$entity]])->withViewData($seo);
    }
}
