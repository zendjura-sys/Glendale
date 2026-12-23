<?php

namespace App\Http\Controllers;

use App\Services\Ai\AiAssistant;
use App\Services\Ai\AiException;
use App\Services\Ai\SiteAssistant;
use App\Services\Search\SiteSearch;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Глобальний пошук (№233): одним запитом по всіх розділах сайту, що є в режимі людини
 * (люди, записи, спільноти, ігри, кіно, музика, сервери, клани, сім’ї, статті, гайди, турніри,
 * подкасти). Вкладка звужує до одного розділу й показує більше. Сайт — сторінка, застосунок — JSON.
 */
class SearchController extends Controller
{
    /** Скільки показувати в розділі на вкладці «Усі» та на вкладці одного розділу. */
    private const PER_ALL = 4;

    private const PER_KIND = 30;

    public function assisted(Request $request, SiteAssistant $assistant, SiteSearch $search): JsonResponse
    {
        $data = $request->validate(['q' => ['required', 'string', 'min:2', 'max:80']]);
        $query = $data['q'];
        try {
            $term = $assistant->searchTerm($request->user(), $query);
        } catch (AiException $e) {
            return response()->json(['message' => $e->getMessage()], 429);
        }
        $result = $search->search($term, $request->user(), self::PER_ALL);

        return response()->json(['term' => $term, 'hits' => $result['hits']]);
    }

    public function index(Request $request, SiteSearch $search): Response|JsonResponse
    {
        $data = $request->validate([
            'q' => ['nullable', 'string', 'max:80'],
            'type' => ['nullable', 'string', 'max:20'],
        ]);
        $q = trim((string) ($data['q'] ?? ''));
        $type = isset($data['type']) && $search->available($data['type']) ? $data['type'] : null;

        $all = ['q' => $q, 'fixed' => null, 'near' => false, 'hits' => []];
        $hits = [];
        if (mb_strlen($q) >= 2) {
            $all = $search->search($q, $request->user(), self::PER_ALL);
            $hits = $type === null ? $all['hits'] : $search->search($q, $request->user(), self::PER_KIND, $type)['hits'];
        }
        // Вкладки — розділи, де щось знайшлося (порядок — як у SiteSearch::KINDS).
        $found = array_unique(array_column($all['hits'], 'kind'));
        $kinds = array_values(array_filter(array_keys(SiteSearch::KINDS), fn (string $kind) => in_array($kind, $found, true)));

        $payload = [
            'q' => $q,
            'type' => $type,
            'fixed' => $all['fixed'],
            'near' => $all['near'],
            'kinds' => $kinds,
            'hits' => $hits,
        ];

        return $request->wantsJson() ? response()->json($payload) : Inertia::render('search/index', $payload);
    }

    /** Пошук за скріншотом: ШІ впізнає гру, сервер чи фільм і повертає сторінку. */
    public function screenshot(Request $request, SiteSearch $search, AiAssistant $ai): JsonResponse
    {
        app(Plugins::class)->ensure('screenshot_search');
        $request->validate(['image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp,gif', 'max:8192']]);
        $file = $request->file('image');
        abort_unless($file instanceof UploadedFile, 422);
        $found = $ai->recognizeScreenshot((string) $file->getMimeType(), base64_encode((string) $file->get()));
        if ($found === null) {
            return response()->json(['found' => false, 'message' => 'Не вдалося впізнати, що на скріншоті. Спробуйте інший кадр або пошук за назвою.', 'hits' => []]);
        }
        $hits = $search->hits($found['name'], $request->user(), 5, $found['kind']);
        $label = ['game' => 'гру', 'server' => 'сервер', 'movie' => 'фільм'][$found['kind']];

        return response()->json([
            'found' => true,
            'kind' => $found['kind'],
            'name' => $found['name'],
            'hits' => $hits,
            'href' => $hits[0]['href'] ?? null,
            'search' => '/search?q='.urlencode($found['name']),
            'message' => $hits === []
                ? 'Схоже на '.$label.' «'.$found['name'].'», але в GameCon такої сторінки ще немає.'
                : 'Знайдено '.$label.' «'.$found['name'].'».',
        ]);
    }
}
