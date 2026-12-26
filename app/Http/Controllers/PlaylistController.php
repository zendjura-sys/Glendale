<?php

namespace App\Http\Controllers;

use App\Models\Playlist;
use App\Models\PlaylistShare;
use App\Models\Track;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\ImageStorage;
use App\Services\Music\PlaylistShares;
use App\Services\MusicService;
use App\Services\Spotify\SpotifyClient;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class PlaylistController extends Controller
{
    public function __construct(
        private readonly MusicService $music,
        private readonly ImageStorage $images,
    ) {}

    public function store(Request $request): RedirectResponse
    {
        $data = $this->validated($request);
        $playlist = $this->music->createPlaylist($request->user(), $data);

        if ($request->filled('track_id')) {
            $this->music->attach($playlist, Track::query()->findOrFail($request->integer('track_id')));
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Плейлист створено.']);

        return $request->boolean('stay') ? back() : to_route('playlists.show', $playlist);
    }

    public function show(Request $request, Playlist $playlist, PlaylistShares $shares): Response
    {
        $viewer = $request->user();
        abort_unless($this->music->canViewPlaylist($playlist, $viewer), 404);
        $playlist->load(['user', 'tracks']);

        return Inertia::render('music/playlist', [
            'playlist' => [
                ...$playlist->toCard(),
                'covers' => $playlist->tracks->pluck('cover_url')->filter()->unique()->take(4)->values()->all(),
                'owner' => $playlist->user->toCard(),
            ],
            'tracks' => $this->music->cards($playlist->tracks, $viewer),
            'can' => [
                'manage' => $this->music->canManagePlaylist($playlist, $viewer),
                'own' => $playlist->user_id === $viewer->id || $viewer->isStaff(),
            ],
            'collaborators' => User::query()->whereIn('id', DB::table('playlist_collaborators')->where('playlist_id', $playlist->id)->pluck('user_id'))->get()->map->toCard()->values(),
            // Сім’ї, клани й чати, які ведуть цей плейлист разом.
            'groups' => $shares->of($playlist, $viewer),
        ]);
    }

    public function update(Request $request, Playlist $playlist): RedirectResponse
    {
        $this->authorizeOwner($request, $playlist);
        $playlist->update($this->validated($request));

        if ($request->hasFile('cover')) {
            $request->validate(['cover' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:5120']]);
            $this->images->delete($playlist->cover_path);
            $playlist->forceFill(['cover_path' => $this->images->store($request->file('cover'), 'music/playlists', cover: [600, 600])['path']])->save();
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Плейлист оновлено.']);

        return back();
    }

    public function destroy(Request $request, Playlist $playlist): RedirectResponse
    {
        $this->authorizeOwner($request, $playlist);
        $this->images->delete($playlist->cover_path);
        $playlist->delete();

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Плейлист видалено.']);

        return to_route('music.index', ['tab' => 'playlists']);
    }

    public function attach(Request $request, Playlist $playlist, Track $track): JsonResponse
    {
        $this->authorizeManage($request, $playlist);
        // «Повернути» після прибирання: трек стає на своє місце.
        $data = $request->validate(['position' => ['nullable', 'integer', 'min:0', 'max:100000']]);
        $added = $this->music->attach($playlist, $track, isset($data['position']) ? (int) $data['position'] : null);

        return response()->json(['added' => $added, 'tracks_count' => $playlist->tracks_count]);
    }

    public function detach(Request $request, Playlist $playlist, Track $track): JsonResponse
    {
        $this->authorizeManage($request, $playlist);
        $position = $this->music->detach($playlist, $track);

        return response()->json(['tracks_count' => $playlist->tracks_count, 'position' => $position]);
    }

    public function share(Request $request, Playlist $playlist): RedirectResponse
    {
        app(Plugins::class)->ensure('shared_playlist');
        $this->authorizeOwner($request, $playlist);
        $data = $request->validate(['username' => ['required', 'string', 'max:32']]);
        $friend = User::query()->where('username', $data['username'])->first();
        abort_unless($friend instanceof User && app(FriendshipService::class)->status($request->user(), $friend) === 'friends', 422);
        DB::table('playlist_collaborators')->insertOrIgnore([
            'playlist_id' => $playlist->id,
            'user_id' => $friend->id,
            'created_at' => now(),
        ]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Людину додано до плейлиста.']);

        return back();
    }

    /** Мої сім’ї, клани й групові чати — кому можна відкрити плейлист. */
    public function groups(Request $request, PlaylistShares $shares): JsonResponse
    {
        app(Plugins::class)->ensure('shared_playlist');

        return response()->json(['groups' => $shares->groups($request->user())]);
    }

    /** Відкрити плейлист своїй групі: учасники слухають, додають і прибирають пісні. */
    public function shareGroup(Request $request, Playlist $playlist, PlaylistShares $shares): RedirectResponse
    {
        app(Plugins::class)->ensure('shared_playlist');
        abort_unless($playlist->user_id === $request->user()->id, 403);
        $data = $request->validate(['scope' => ['required', Rule::in(PlaylistShare::SCOPES)], 'id' => ['required', 'integer']]);
        $shares->share($playlist, $request->user(), $data['scope'], (int) $data['id']);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Плейлист відкрито групі.']);

        return back();
    }

    public function unshareGroup(Request $request, PlaylistShare $share, PlaylistShares $shares): RedirectResponse
    {
        $shares->unshare($share, $request->user());
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Спільний доступ закрито.']);

        return back();
    }

    /** Спільні плейлисти сім’ї, клану чи чату (лише для учасників). */
    public function ofGroup(Request $request, string $scope, int $id, PlaylistShares $shares): JsonResponse
    {
        app(Plugins::class)->ensure('shared_playlist');
        abort_unless($shares->member($request->user(), $scope, $id), 403);

        return response()->json(['playlists' => $shares->forGroup($scope, $id, $request->user())]);
    }

    public function importSpotify(Request $request, Playlist $playlist, SpotifyClient $spotify): RedirectResponse
    {
        app(Plugins::class)->ensure('spotify_import');
        $this->authorizeManage($request, $playlist);
        $data = $request->validate(['playlist' => ['required', 'string', 'regex:/^[A-Za-z0-9]{10,40}$/']]);
        $account = $request->user()->spotifyAccount;
        abort_if($account === null, 409, 'Спершу під’єднайте акаунт Spotify.');
        $added = 0;
        foreach ($spotify->playlistTracks($account, $data['playlist']) as $row) {
            $title = trim((string) ($row['title'] ?? ''));
            $artist = trim((string) ($row['artist'] ?? ''));
            if ($title === '' || $artist === '') {
                continue;
            }
            $track = Track::query()->where('title', $title)->where('artist', $artist)->first();
            if ($track instanceof Track && $this->music->attach($playlist, $track)) {
                $added++;
            }
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Додано треків з каталогу: '.$added]);

        return back();
    }

    public function similar(Track $track): JsonResponse
    {
        app(Plugins::class)->ensure('similar_tracks');

        return response()->json([
            'tracks' => $this->music->cards($this->music->similarTracks($track), request()->user()),
        ]);
    }

    private function authorizeManage(Request $request, Playlist $playlist): void
    {
        abort_unless($this->music->canManagePlaylist($playlist, $request->user()), 403);
    }

    private function authorizeOwner(Request $request, Playlist $playlist): void
    {
        abort_unless($playlist->user_id === $request->user()->id || $request->user()->isStaff(), 403);
    }

    /**
     * @return array{title: string, description: string|null, is_public: bool}
     */
    private function validated(Request $request): array
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:500'],
            'is_public' => ['sometimes', 'boolean'],
        ]);

        return [
            'title' => trim($data['title']),
            'description' => isset($data['description']) ? trim($data['description']) ?: null : null,
            'is_public' => (bool) ($data['is_public'] ?? true),
        ];
    }
}
