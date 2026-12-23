<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Clan;
use App\Models\Community;
use App\Models\Family;
use App\Models\User;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use App\Support\Staff\StaffRoles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Пошук по адмінці: люди, групи, модулі, плагіни й підключення. Розділи та поля сторінок шукає сам браузер
 * (resources/js/data/admin-search.json). Модератор бачить лише доручені йому розділи.
 */
class SearchController extends Controller
{
    private const LIMIT = 6;

    public function __invoke(Request $request, ModuleManager $modules, Plugins $plugins): JsonResponse
    {
        /** @var User $viewer */
        $viewer = $request->user();
        $term = trim(mb_substr((string) $request->query('q', ''), 0, 60));
        if (mb_strlen($term) < 2) {
            return response()->json(['hits' => []]);
        }
        $like = '%'.addcslashes($term, '%_\\').'%';
        $may = fn (string $section): bool => StaffRoles::allows($viewer, $section);
        $hits = collect();

        if ($may('users')) {
            User::query()->where(fn ($q) => $q->where('username', 'like', $like)->orWhere('name', 'like', $like)->orWhere('email', 'like', $like)->orWhere('id', ctype_digit($term) ? (int) $term : 0))
                ->orderByRaw('CASE WHEN username = ? THEN 0 ELSE 1 END', [mb_strtolower($term)])->orderByDesc('last_seen_at')->limit(self::LIMIT)->get()
                ->each(fn (User $u) => $hits->push(['kind' => 'person', 'title' => $u->name, 'hint' => '@'.$u->username, 'href' => '/admin/users?q='.rawurlencode($u->username), 'image' => $u->avatar_url]));
        }
        foreach (['families' => [Family::class, 'tag'], 'clans' => [Clan::class, 'tag'], 'communities' => [Community::class, 'slug']] as $section => [$model, $extra]) {
            if ($may($section)) {
                $model::query()->where(fn ($q) => $q->where('name', 'like', $like)->orWhere($extra, 'like', $like))->orderByDesc('members_count')->limit(4)->get(['id', 'name', 'slug'])
                    ->each(fn ($g) => $hits->push(['kind' => $section, 'title' => (string) $g->name, 'hint' => (string) $g->slug, 'href' => "/admin/{$section}?q=".rawurlencode((string) $g->name), 'image' => null]));
            }
        }
        if ($viewer->isAdmin()) {
            $has = fn (string ...$texts): bool => mb_stripos(implode(' ', $texts), $term) !== false;
            foreach ($modules->all() as $key => $m) {
                if ($has((string) $key, $m['name'], $m['description'])) {
                    $hits->push(['kind' => 'module', 'title' => $m['name'], 'hint' => $m['description'], 'href' => '/admin/modules?find='.rawurlencode($m['name']), 'image' => null]);
                }
            }
            foreach (collect($plugins->catalog())->filter(fn (array $p) => $has($p['key'], $p['name'], $p['description']))->take(self::LIMIT) as $p) {
                $hits->push(['kind' => 'plugin', 'title' => $p['name'], 'hint' => $p['description'], 'href' => '/admin/plugins?find='.rawurlencode($p['name']), 'image' => null]);
            }
            foreach (app(IntegrationController::class)->searchIndex() as $i) {
                if ($has($i['label'], $i['words'])) {
                    $hits->push(['kind' => 'integration', 'title' => $i['label'], 'hint' => '', 'href' => ($i['android'] ? '/admin/android' : '/admin/integrations').'?find='.rawurlencode($i['label']), 'image' => null]);
                }
            }
        }

        return response()->json(['hits' => $hits->values()]);
    }
}
