<?php

namespace App\Services\Seo;

use App\Http\Controllers\PublicDirectoryController;
use App\Models\Clan;
use App\Models\Family;
use App\Models\Game;
use App\Models\GtaServer;

/**
 * Посилання між відкритими сторінками: сервер ↔ його сім’ї, клан ↔ гра, схожі записи й добірки.
 * Лише на сторінки, які справді відкриті гостям.
 *
 * @phpstan-type Group array{title: string, links: list<array{title: string, href: string, text?: string}>}
 */
class RelatedLinks
{
    private const LIMIT = 8;

    public function __construct(private readonly PublicCatalog $catalog) {}

    /** @return list<Group> */
    public function server(GtaServer $server): array
    {
        $families = $this->catalog->on('families')
            ? $this->cards($this->catalog->items('families')->with('server')->where('server_id', $server->id)->limit(self::LIMIT)->get())
            : [];
        $similar = $this->cards($this->catalog->items('servers')->where('multiplayer', $server->multiplayer)->whereKeyNot($server->id)->limit(self::LIMIT)->get());
        $collections = array_filter($this->catalog->collections('servers'), fn (array $c) => match ($c['type']) {
            'client' => $c['value'] === $server->multiplayer,
            'language' => $c['value'] === $server->language,
            'platform' => $c['value'] === $server->platform,
            default => $c['value'] === ($server->tags[$c['type']] ?? null),
        });
        $all = $this->pick('families', 'server', (string) $server->id);

        return $this->groups(['Сім’ї цього сервера' => $families, 'Схожі сервери' => $similar, 'Добірки' => [...$this->links($all), ...$this->links($collections)]]);
    }

    /** @return list<Group> */
    public function clan(Clan $clan): array
    {
        $game = $clan->game;
        $page = $game !== null && $game->is_published && $this->catalog->on('games')
            ? [['title' => $game->name, 'href' => '/games/'.$game->slug]] : [];
        $others = $game !== null
            ? $this->cards($this->catalog->items('clans')->with('game')->where('game_id', $game->id)->whereKeyNot($clan->id)->limit(self::LIMIT)->get()) : [];

        return $this->groups(['Гра' => $page, 'Інші клани цієї гри' => $others, 'Добірки' => $game !== null ? $this->links($this->pick('clans', 'game', (string) $game->id)) : []]);
    }

    /** @return list<Group> */
    public function family(Family $family): array
    {
        $server = $family->server_id !== null && $this->catalog->on('servers')
            ? $this->cards($this->catalog->open('servers')->whereKey($family->server_id)->get()) : [];
        $others = $server !== []
            ? $this->cards($this->catalog->items('families')->with('server')->where('server_id', $family->server_id)->whereKeyNot($family->id)->limit(self::LIMIT)->get()) : [];

        return $this->groups(['Сервер' => $server, 'Інші сім’ї сервера' => $others, 'Добірки' => $this->links($this->pick('families', 'server', (string) $family->server_id))]);
    }

    /** @return list<Group> */
    public function game(Game $game): array
    {
        $clans = $this->catalog->on('clans')
            ? $this->cards($this->catalog->items('clans')->with('game')->where('game_id', $game->id)->limit(self::LIMIT)->get()) : [];
        $genres = array_filter($this->catalog->collections('games'), fn (array $c) => in_array($c['value'], $game->genres ?? [], true));

        return $this->groups(['Клани у цій грі' => $clans, 'Добірки' => [...$this->links($genres), ...$this->links($this->pick('clans', 'game', (string) $game->id))]]);
    }

    /**
     * Жанри гри, що мають сторінку добірки.
     *
     * @return array<string, string>
     */
    public function genres(Game $game): array
    {
        $links = [];
        foreach ($this->catalog->collections('games') as $collection) {
            if (in_array($collection['value'], $game->genres ?? [], true)) {
                $links[$collection['value']] = $collection['path'];
            }
        }

        return $links;
    }

    /** @return list<array{path: string, title: string, count: int}> */
    private function pick(string $kind, string $type, string $value): array
    {
        return array_values(array_filter($this->catalog->collections($kind), fn (array $c) => $c['type'] === $type && $c['value'] === $value));
    }

    /**
     * @param  array<array-key, array{path: string, title: string, count: int, ...}>  $collections
     * @return list<array{title: string, href: string, text: string}>
     */
    private function links(array $collections): array
    {
        return array_values(array_map(fn (array $c) => ['title' => $c['title'], 'href' => $c['path'], 'text' => (string) $c['count']], $collections));
    }

    /**
     * @param  iterable<Game|GtaServer|Family|Clan>  $items
     * @return list<array{title: string, href: string, text: string}>
     */
    private function cards(iterable $items): array
    {
        $cards = [];
        foreach ($items as $item) {
            $card = PublicDirectoryController::card($item);
            $cards[] = ['title' => $card['title'], 'href' => $card['href'], 'text' => $card['text']];
        }

        return $cards;
    }

    /**
     * @param  array<string, list<array{title: string, href: string, text?: string}>>  $groups
     * @return list<Group>
     */
    private function groups(array $groups): array
    {
        $rows = [];
        foreach ($groups as $title => $links) {
            if ($links !== []) {
                $rows[] = ['title' => $title, 'links' => $links];
            }
        }

        return $rows;
    }
}
