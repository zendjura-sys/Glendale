<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyEvent;
use App\Models\FamilyMap;
use App\Models\FamilyMapMark;
use App\Models\FamilyMember;
use App\Services\Families\FamilyMaps;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Сім’я → Мапа: своя картинка мапи сервера й мітки учасників. */
class FamilyMapController extends FamilyBaseController
{
    protected function member(Request $request, Family $family, ?string $permission = null, bool $write = false): FamilyMember
    {
        app(Plugins::class)->ensure('family_map');

        return parent::member($request, $family, $permission, $write);
    }

    public function index(Request $request, Family $family, FamilyMaps $maps): Response|JsonResponse
    {
        $member = $this->member($request, $family);

        return $this->page($family, $member, 'families/map', 'map', [
            'maps' => $maps->list($family, $member),
            'kinds' => FamilyMapMark::KINDS,
            'max_maps' => FamilyMap::MAX,
            'focus' => $request->integer('mark') ?: null,
            'events' => $this->gate->can($member, $family, 'events.manage')
                ? FamilyEvent::query()->where('family_id', $family->id)->where('status', FamilyEvent::STATUS_PLANNED)->where('starts_at', '>=', now())
                    ->orderBy('starts_at')->limit(20)->get()->map(fn (FamilyEvent $e) => ['id' => $e->id, 'title' => $e->title, 'starts_at' => $e->starts_at->toIso8601String(), 'mark_id' => $e->map_mark_id])->values()
                : [],
        ]);
    }

    public function store(Request $request, Family $family, FamilyMaps $maps): RedirectResponse
    {
        $member = $this->member($request, $family, 'map.manage', write: true);
        $data = $request->validate(['name' => ['required', 'string', 'max:60'], 'image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:15360']]);
        $image = $request->file('image');
        abort_unless($image instanceof UploadedFile, 422);
        $maps->addMap($family, $member, (string) $data['name'], $image);

        return $this->done('Мапу додано — ставте мітки.');
    }

    public function update(Request $request, Family $family, FamilyMap $map, FamilyMaps $maps): RedirectResponse
    {
        $member = $this->member($request, $family, 'map.manage', write: true);
        $this->ensureMap($family, $map);
        $data = $request->validate(['name' => ['required', 'string', 'max:60'], 'image' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:15360']]);
        $image = $request->file('image');
        $maps->updateMap($family, $member, $map, (string) $data['name'], $image instanceof UploadedFile ? $image : null);

        return $this->done('Мапу оновлено, мітки на місці.');
    }

    public function destroy(Request $request, Family $family, FamilyMap $map, FamilyMaps $maps): RedirectResponse
    {
        $member = $this->member($request, $family, 'map.manage', write: true);
        $this->ensureMap($family, $map);
        $maps->removeMap($family, $member, $map);

        return $this->done('Мапу видалено.');
    }

    public function image(Request $request, Family $family, FamilyMap $map): StreamedResponse
    {
        $this->member($request, $family);
        $this->ensureMap($family, $map);
        abort_unless(Storage::disk('local')->exists($map->image_path), 404);

        return Storage::disk('local')->response($map->image_path, null, ['Cache-Control' => 'private, max-age=86400', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function addMark(Request $request, Family $family, FamilyMap $map, FamilyMaps $maps): RedirectResponse
    {
        $member = $this->member($request, $family, 'map.marks', write: true);
        $this->ensureMap($family, $map);
        $maps->addMark($member, $map, $this->markData($request));

        return $this->done('Мітку поставлено.');
    }

    public function updateMark(Request $request, Family $family, FamilyMapMark $mark, FamilyMaps $maps): RedirectResponse
    {
        $member = $this->member($request, $family, 'map.marks', write: true);
        $this->ensureMap($family, $mark->map);
        $maps->updateMark($family, $member, $mark, $this->markData($request));

        return $this->done('Мітку змінено.');
    }

    public function removeMark(Request $request, Family $family, FamilyMapMark $mark, FamilyMaps $maps): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        $this->ensureMap($family, $mark->map);
        $maps->removeMark($family, $member, $mark);

        return $this->done('Мітку прибрано.');
    }

    public function restoreMark(Request $request, Family $family, FamilyMapMark $mark, FamilyMaps $maps): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        $this->ensureMap($family, $mark->map);
        $maps->restoreMark($family, $member, $mark);

        return $this->done('Мітку повернуто.');
    }

    public function pin(Request $request, Family $family, FamilyMapMark $mark, FamilyMaps $maps): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        $this->ensureMap($family, $mark->map);
        $data = $request->validate(['event' => ['required', 'integer'], 'on' => ['boolean']]);
        $event = FamilyEvent::query()->where('family_id', $family->id)->findOrFail((int) $data['event']);
        $on = $request->boolean('on', true);
        $maps->pinToEvent($family, $member, $event, $on ? $mark : null);

        return $this->done($on ? 'Місце додано до події.' : 'Місце події прибрано.');
    }

    public function chat(Request $request, Family $family, FamilyMapMark $mark, FamilyMaps $maps): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        $this->ensureMap($family, $mark->map);
        $maps->toChat($family, $member, $mark);

        return $this->done('Мітку надіслано в чат сім’ї.');
    }

    /** @return array{kind: string, title: string, note?: string|null, x: float|int|string, y: float|int|string} */
    private function markData(Request $request): array
    {
        /** @var array{kind: string, title: string, note?: string|null, x: float|int|string, y: float|int|string} */
        return $request->validate([
            'kind' => ['required', Rule::in(array_keys(FamilyMapMark::KINDS))],
            'title' => ['required', 'string', 'max:60'],
            'note' => ['nullable', 'string', 'max:300'],
            'x' => ['required', 'numeric', 'between:0,1'],
            'y' => ['required', 'numeric', 'between:0,1'],
        ]);
    }

    private function ensureMap(Family $family, FamilyMap $map): void
    {
        abort_unless($map->family_id === $family->id, 404);
    }

    private function done(string $message): RedirectResponse
    {
        Inertia::flash('toast', ['type' => 'success', 'message' => $message]);

        return back();
    }
}
