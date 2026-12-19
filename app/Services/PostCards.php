<?php

namespace App\Services;

use App\Models\Game;
use App\Models\GameEvent;
use App\Models\GtaServer;
use App\Models\Movie;
use App\Models\ServerEvent;
use App\Models\Track;
use App\Support\Modules\ModuleManager;

/**
 * Картка гри, сервера або події всередині поста.
 */
class PostCards
{
    /** Розділ кожного виду картки. */
    public const MODULES = ['track' => 'music', 'movie' => 'cinema', 'game' => 'games', 'game_event' => 'games', 'server' => 'servers', 'server_event' => 'servers'];

    /**
     * @return array{kind: string, id: int, title: string, hint: string, href: string, image: string|null, tags?: list<string>}|null
     */
    public function resolve(string $kind, int $id): ?array
    {
        // Картки розділів, яких немає в режимі глядача, не показуються й не шукаються.
        $module = self::MODULES[$kind] ?? null;
        if ($module !== null && ! app(ModuleManager::class)->enabled($module)) {
            return null;
        }

        return match ($kind) {
            'movie' => ($movie = Movie::query()->published()->find($id)) ? [
                'kind' => 'movie',
                'id' => $movie->id,
                'title' => $movie->title,
                'hint' => 'Кіно',
                'href' => '/cinema/'.$movie->slug,
                'image' => $movie->poster,
                'tags' => array_slice(array_values($movie->genres ?? []), 0, 3),
            ] : null,
            'game' => ($game = Game::query()->published()->find($id)) ? [
                'kind' => 'game',
                'id' => $game->id,
                'title' => $game->name,
                'hint' => 'Гра',
                'href' => '/games/'.$game->slug,
                'image' => $game->cover,
                'tags' => array_slice(array_values($game->genres ?? []), 0, 3),
            ] : null,
            'track' => ($track = Track::query()->ready()->find($id)) ? [
                'kind' => 'track',
                'id' => $track->id,
                'title' => $track->title,
                'hint' => 'Музика · '.$track->artist,
                'href' => $track->album
                    ? '/music/album?'.http_build_query(['artist' => $track->artist, 'title' => $track->album])
                    : '/music/artist?'.http_build_query(['name' => $track->artist]),
                'image' => $track->cover_url,
            ] : null,
            'server' => ($server = GtaServer::query()->published()->find($id)) ? [
                'kind' => 'server',
                'id' => $server->id,
                'title' => $server->name,
                'hint' => 'Сервер',
                'href' => '/servers/'.$server->slug,
                'image' => $server->icon,
            ] : null,
            'game_event' => ($event = GameEvent::query()->find($id)) ? [
                'kind' => 'game_event',
                'id' => $event->id,
                'title' => $event->title,
                'hint' => 'Подія',
                'href' => $event->url ?: '/events',
                'image' => $event->image,
            ] : null,
            'server_event' => ($event = ServerEvent::query()->with('server')->find($id)) ? [
                'kind' => 'server_event',
                'id' => $event->id,
                'title' => $event->title,
                'hint' => 'Подія',
                'href' => $event->server ? '/servers/'.$event->server->slug : ($event->url ?: '/events'),
                'image' => null,
            ] : null,
            default => null,
        };
    }

    /**
     * @return list<array{kind: string, id: int, title: string, hint: string, href: string, image: string|null}>
     */
    public function search(string $q, ?string $kind = null): array
    {
        $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $q).'%';
        $hits = [];
        // Кнопки композера шукають один вид: «Кіно», «Гра», «Сервер»; без виду — усе разом.
        $want = fn (string $k) => $kind === null || $kind === $k || ($kind === 'game' && $k === 'game_event') || ($kind === 'server' && $k === 'server_event');

        if ($want('movie')) {
            Movie::query()->published()->search($q)->orderByDesc('views_count')->limit(4)->get()
                ->each(function (Movie $movie) use (&$hits) {
                    $card = $this->resolve('movie', $movie->id);
                    if ($card) {
                        $hits[] = $card;
                    }
                });
        }
        if ($want('game')) {
            Game::query()->published()->where('name', 'like', $like)->orderByDesc('popularity')->limit(4)->get()
                ->each(function (Game $game) use (&$hits) {
                    $card = $this->resolve('game', $game->id);
                    if ($card) {
                        $hits[] = $card;
                    }
                });
        }
        if ($want('server')) {
            GtaServer::query()->published()->where('name', 'like', $like)->limit(4)->get()
                ->each(function (GtaServer $server) use (&$hits) {
                    $card = $this->resolve('server', $server->id);
                    if ($card) {
                        $hits[] = $card;
                    }
                });
        }
        if ($want('game_event')) {
            GameEvent::query()->where('title', 'like', $like)->where('starts_at', '>=', now()->subDay())->limit(3)->get()
                ->each(function (GameEvent $event) use (&$hits) {
                    $card = $this->resolve('game_event', $event->id);
                    if ($card) {
                        $hits[] = $card;
                    }
                });
        }
        if ($want('server_event')) {
            ServerEvent::query()->where('title', 'like', $like)->where('starts_at', '>=', now()->subDay())->limit(3)->get()
                ->each(function (ServerEvent $event) use (&$hits) {
                    $card = $this->resolve('server_event', $event->id);
                    if ($card) {
                        $hits[] = $card;
                    }
                });
        }

        return $hits;
    }

    /**
     * @return list<array{kind: string, id: int, title: string, hint: string, href: string, image: string|null}>
     */
    public function chatSearch(string $q, ?string $kind = null): array
    {
        $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $q).'%';
        $hits = [];
        $modules = app(ModuleManager::class);
        $groups = array_filter([
            'game' => fn () => Game::query()->published()->where('name', 'like', $like)->orderByDesc('popularity')->limit($kind === 'game' ? 12 : 4)->get(),
            'movie' => fn () => Movie::query()->published()->where('title', 'like', $like)->limit($kind === 'movie' ? 12 : 4)->get(),
            'server' => fn () => GtaServer::query()->published()->where('name', 'like', $like)->limit(4)->get(),
            'track' => fn () => Track::query()->ready()->search($q)->latest('id')->limit($kind === 'track' ? 12 : 4)->get(),
        ], fn (string $k) => $modules->enabled(self::MODULES[$k]) && ($kind === null || $kind === $k), ARRAY_FILTER_USE_KEY);
        foreach ($groups as $kind => $query) {
            foreach ($query() as $model) {
                $card = $this->resolve($kind, $model->id);
                if ($card) {
                    $hits[] = $card;
                }
            }
        }

        return $hits;
    }
}
