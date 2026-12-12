<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\ProfileSkinTrack;
use App\Models\User;
use App\Support\ProfileSkins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Адмінка: саундтреки скінів профілю. Права на трек забезпечує адміністрація;
 * файли — на диску public (не в репозиторії). Кожна дія — у журнал.
 */
class ProfileSkinTrackController extends Controller
{
    public function index(): Response
    {
        $tracks = ProfileSkins::tracks();
        $skins = [];
        foreach ((array) config('profile_skins.skins') as $id => $skin) {
            $track = $tracks[$id] ?? null;
            $skins[] = [
                'id' => (string) $id,
                'name' => (string) $skin['name'],
                'thumb' => asset($skin['image'].'-thumb.webp'),
                'track' => $track ? ['title' => $track->title, 'url' => $track->url(), 'updated_at' => $track->updated_at?->toIso8601String()] : null,
            ];
        }

        return Inertia::render('admin/profile-skins', [
            'skins' => $skins,
            'listeners' => User::query()->where('preferences->skin_music', true)->count(),
        ]);
    }

    public function store(Request $request, string $skin): RedirectResponse
    {
        abort_unless(is_array(config("profile_skins.skins.{$skin}")), 404);
        $data = $request->validate([
            'file' => ['required', 'file', 'mimetypes:audio/mpeg,audio/ogg,audio/mp4,audio/x-m4a,audio/aac,audio/webm,audio/wav,audio/x-wav', 'max:20480'],
            'title' => ['nullable', 'string', 'max:120'],
        ]);
        $old = ProfileSkinTrack::query()->where('skin', $skin)->first();
        $path = $request->file('file')->store('skin-tracks', 'public');
        if ($old) {
            Storage::disk('public')->delete($old->path);
        }
        ProfileSkinTrack::query()->updateOrCreate(['skin' => $skin], [
            'path' => $path,
            'title' => $data['title'] ?? null,
            'uploaded_by' => $request->user()?->id,
        ]);
        $this->audit($request, $old ? 'profile_skin_track.replace' : 'profile_skin_track.upload', ['skin' => $skin, 'title' => $data['title'] ?? null]);

        return back()->with('success', 'Трек скіна збережено.');
    }

    public function update(Request $request, string $skin): RedirectResponse
    {
        $data = $request->validate(['title' => ['nullable', 'string', 'max:120']]);
        $track = ProfileSkinTrack::query()->where('skin', $skin)->firstOrFail();
        $track->update(['title' => $data['title'] ?? null]);
        $this->audit($request, 'profile_skin_track.rename', ['skin' => $skin, 'title' => $track->title]);

        return back()->with('success', 'Назву треку змінено.');
    }

    public function destroy(Request $request, string $skin): RedirectResponse
    {
        $track = ProfileSkinTrack::query()->where('skin', $skin)->firstOrFail();
        Storage::disk('public')->delete($track->path);
        $track->delete();
        $this->audit($request, 'profile_skin_track.delete', ['skin' => $skin]);

        return back()->with('success', 'Трек скіна прибрано.');
    }

    /**
     * Журнал дій адміністрації.
     *
     * @param  array<string, mixed>  $context
     */
    private function audit(Request $request, string $action, array $context): void
    {
        Log::info('admin: '.$action, [...$context, 'by' => $request->user()?->id]);
    }
}
