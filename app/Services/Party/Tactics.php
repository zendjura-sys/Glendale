<?php

namespace App\Services\Party;

use App\Models\PartyPost;
use App\Models\TacticBoard;
use App\Models\User;

/**
 * Тактична дошка паті: мапа гри, усі учасники малюють наживо — стрілки, точки, гранати, дим.
 * Наживо — через опитування версії (кожні 1–2 с), розстановку можна зберегти собі.
 */
class Tactics
{
    /** Мапи: ключ → [гра, назва]. Фон — схема-сітка з назвою мапи. */
    public const MAPS = [
        'mirage' => ['CS2', 'Mirage'], 'inferno' => ['CS2', 'Inferno'], 'dust2' => ['CS2', 'Dust II'],
        'nuke' => ['CS2', 'Nuke'], 'ancient' => ['CS2', 'Ancient'], 'anubis' => ['CS2', 'Anubis'], 'vertigo' => ['CS2', 'Vertigo'],
        'ascent' => ['Valorant', 'Ascent'], 'bind' => ['Valorant', 'Bind'], 'haven' => ['Valorant', 'Haven'],
        'erangel' => ['PUBG', 'Erangel'], 'blank' => ['', 'Чиста дошка'],
    ];

    public const TOOLS = ['arrow', 'line', 'dot', 'grenade', 'smoke', 'flash'];

    public const MAX_STROKES = 400;

    public function create(User $user, string $map, string $title, ?PartyPost $party): TacticBoard
    {
        if ($party !== null) {
            abort_unless(app(Reputation::class)->participant($party, $user), 403);
            $existing = TacticBoard::query()->where('party_post_id', $party->id)->where('saved', false)->first();
            if ($existing !== null) {
                return $existing;
            }
        }

        return TacticBoard::query()->create([
            'user_id' => $user->id, 'party_post_id' => $party?->id, 'map' => $map, 'title' => $title, 'strokes' => [], 'saved' => $party === null,
        ]);
    }

    public function canEdit(TacticBoard $board, User $user): bool
    {
        return $board->user_id === $user->id || ($board->party !== null && app(Reputation::class)->participant($board->party, $user));
    }

    /** @param  array{tool: string, color: string, points: list<array{0: float, 1: float}>}  $stroke */
    public function draw(TacticBoard $board, User $user, array $stroke): TacticBoard
    {
        abort_unless($this->canEdit($board, $user), 403);
        $strokes = $board->strokes ?? [];
        abort_if(count($strokes) >= self::MAX_STROKES, 422, 'Дошка заповнена — очистьте її.');
        $points = array_map(fn (array $p) => [round(max(0, min(1, (float) $p[0])), 4), round(max(0, min(1, (float) $p[1])), 4)], array_slice($stroke['points'], 0, 200));
        $strokes[] = ['tool' => $stroke['tool'], 'color' => $stroke['color'], 'points' => $points, 'by' => $user->id];
        $board->update(['strokes' => $strokes, 'version' => $board->version + 1]);

        return $board;
    }

    public function undo(TacticBoard $board, User $user): TacticBoard
    {
        abort_unless($this->canEdit($board, $user), 403);
        $strokes = $board->strokes ?? [];
        for ($i = count($strokes) - 1; $i >= 0; $i--) {
            if (($strokes[$i]['by'] ?? null) === $user->id) {
                array_splice($strokes, $i, 1);
                break;
            }
        }
        $board->update(['strokes' => $strokes, 'version' => $board->version + 1]);

        return $board;
    }

    public function clear(TacticBoard $board, User $user): TacticBoard
    {
        abort_unless($this->canEdit($board, $user), 403);
        $board->update(['strokes' => [], 'version' => $board->version + 1]);

        return $board;
    }

    /** Зберегти розстановку собі (копія, яку більше ніхто не змінює). */
    public function save(TacticBoard $board, User $user, string $title): TacticBoard
    {
        abort_unless($this->canEdit($board, $user), 403);

        return TacticBoard::query()->create([
            'user_id' => $user->id, 'party_post_id' => null, 'map' => $board->map, 'title' => $title, 'strokes' => $board->strokes ?? [], 'saved' => true,
        ]);
    }

    /** @return array<string, mixed> */
    public function card(TacticBoard $board, User $viewer, bool $full = true): array
    {
        [$game, $name] = self::MAPS[$board->map] ?? ['', $board->map];

        return [
            'id' => $board->id,
            'title' => $board->title,
            'map' => $board->map,
            'map_label' => trim($game.' · '.$name, ' ·'),
            'party_id' => $board->party_post_id,
            'saved' => $board->saved,
            'version' => $board->version,
            'mine' => $board->user_id === $viewer->id,
            'can_edit' => $this->canEdit($board, $viewer),
            'strokes' => $full ? ($board->strokes ?? []) : null,
            'count' => count($board->strokes ?? []),
            'updated_at' => $board->updated_at->toIso8601String(),
        ];
    }

    /** @return list<array{key: string, game: string, name: string}> */
    public static function maps(): array
    {
        return array_values(array_map(fn (string $key, array $m) => ['key' => $key, 'game' => $m[0], 'name' => $m[1]], array_keys(self::MAPS), self::MAPS));
    }
}
