<?php

namespace App\Services\Profile;

use App\Models\Livecast;
use App\Models\Movie;
use App\Models\MusicStatus;
use App\Models\User;
use App\Models\WatchParty;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Carbon;

/**
 * Єдиний рядок статусу: в ефірі → граю → дивлюся → слухаю. Головний — перший за пріоритетом,
 * решта показується поруч дрібніше.
 */
class StatusLine
{
    public const PRIORITY = ['live', 'playing', 'watching', 'listening'];

    /** Скільки тримається «дивлюся», якщо людина не зняла його сама. */
    public const WATCH_HOURS = 3;

    public function __construct(private readonly ModuleManager $modules, private readonly Plugins $plugins) {}

    /**
     * @return array{primary: array<string, mixed>|null, items: list<array<string, mixed>>}
     */
    public function for(User $user, ?User $viewer = null): array
    {
        $items = array_values(array_filter([
            $this->live($user),
            $this->playing($user),
            $this->watching($user, $viewer),
            $this->listening($user),
        ]));
        if (! $this->plugins->on('status_line')) {
            $items = array_slice($items, 0, 1);
        }

        return ['primary' => $items[0] ?? null, 'items' => $items];
    }

    /** @return array<string, mixed>|null */
    private function live(User $user): ?array
    {
        if (! $this->modules->enabled('livecast')) {
            return null;
        }
        $live = Livecast::query()->where('host_id', $user->id)->where('status', Livecast::LIVE)->latest('id')->first();

        return $live ? [
            'kind' => 'live', 'label' => $live->title ?: 'В ефірі', 'sub' => 'В ефірі',
            'url' => route('livecast.show', $live->id), 'action' => ['label' => 'Дивитися', 'href' => route('livecast.show', $live->id)],
        ] : null;
    }

    /** @return array<string, mixed>|null */
    private function playing(User $user): ?array
    {
        $playing = $user->playing();

        return $playing ? [
            'kind' => 'playing', 'label' => $playing['label'], 'sub' => 'Грає', 'url' => $playing['url'], 'icon' => $playing['icon'],
            'action' => $playing['join'] ? ['label' => 'Приєднатися', 'href' => $playing['join']] : null,
        ] : null;
    }

    /** @return array<string, mixed>|null */
    private function watching(User $user, ?User $viewer): ?array
    {
        if (! $this->modules->enabled('cinema') || ! $this->plugins->on('watching_status') || $user->pref('show_watching', true) === false) {
            return null;
        }
        $w = $user->pref('watching');
        if (! is_array($w) || ! isset($w['movie_id'], $w['until']) || Carbon::parse((string) $w['until'])->isPast()) {
            return null;
        }
        $movie = Movie::query()->find((int) $w['movie_id']);
        if (! $movie instanceof Movie) {
            return null;
        }
        $episode = isset($w['season'], $w['episode']) ? ' · '.$w['season'].'×'.$w['episode'] : '';
        $party = isset($w['party']) ? WatchParty::query()->where('code', (string) $w['party'])->whereNull('ended_at')->first() : null;
        $href = $party ? route('watch.show', $party->code) : route('cinema.show', $movie);
        $canJoin = $viewer !== null && $viewer->id !== $user->id;

        return [
            'kind' => 'watching', 'label' => $movie->title.$episode, 'sub' => 'Дивиться', 'url' => route('cinema.show', $movie),
            'icon' => $movie->poster, 'movie_id' => $movie->id,
            'action' => $canJoin ? ['label' => 'Дивитися разом', 'href' => $href] : null,
        ];
    }

    /** @return array<string, mixed>|null */
    private function listening(User $user): ?array
    {
        if (! $this->modules->enabled('music') || ! $user->showsListening()) {
            return null;
        }
        $status = MusicStatus::query()->where('user_id', $user->id)->where('expires_at', '>', now())->with('track')->first();
        if (! $status instanceof MusicStatus) {
            return null;
        }
        if ($status->source === 'spotify') {
            if ($user->pref('show_now_playing', true) === false) {
                return null;
            }
            $p = (array) $status->payload;
            $title = trim((string) ($p['title'] ?? $p['name'] ?? ''));
            $artist = trim((string) ($p['artist'] ?? ''));
            if ($title === '') {
                return null;
            }

            return ['kind' => 'listening', 'label' => $artist !== '' ? "{$artist} — {$title}" : $title, 'sub' => 'Слухає в Spotify', 'source' => 'spotify',
                'url' => isset($p['url']) && is_string($p['url']) ? $p['url'] : null, 'icon' => $p['cover_url'] ?? $p['cover'] ?? null, 'action' => null];
        }
        $track = $status->track;
        if ($track === null) {
            return null;
        }

        return ['kind' => 'listening', 'label' => trim(($track->artist ? $track->artist.' — ' : '').$track->title), 'sub' => 'Слухає', 'source' => 'gamecon',
            'url' => null, 'icon' => $track->cover_url, 'action' => null];
    }
}
