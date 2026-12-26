<?php

namespace App\Services\Party;

use App\Models\PartyPost;
use App\Models\TacticBoard;
use App\Models\User;
use Closure;
use Illuminate\Support\Facades\DB;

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

    public function __construct(private readonly RoomBoards $rooms) {}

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
        if ($board->room_key !== null && ! $board->saved) {
            return $this->rooms->inside($user, $board->room_key);
        }

        return $board->user_id === $user->id || ($board->party !== null && app(Reputation::class)->participant($board->party, $user));
    }

    /** @param  array{tool: string, color: string, points: list<array{0: float, 1: float}>}  $stroke */
    public function draw(TacticBoard $board, User $user, array $stroke): TacticBoard
    {
        $points = array_map(fn (array $p) => [round(max(0, min(1, (float) $p[0])), 4), round(max(0, min(1, (float) $p[1])), 4)], array_slice($stroke['points'], 0, 200));

        return $this->change($board, $user, function (array $strokes) use ($stroke, $points, $user) {
            abort_if(count($strokes) >= self::MAX_STROKES, 422, 'Дошка заповнена — очистьте її.');

            return [...$strokes, ['tool' => $stroke['tool'], 'color' => $stroke['color'], 'points' => $points, 'by' => $user->id]];
        });
    }

    public function undo(TacticBoard $board, User $user): TacticBoard
    {
        return $this->change($board, $user, function (array $strokes) use ($user) {
            for ($i = count($strokes) - 1; $i >= 0; $i--) {
                if (($strokes[$i]['by'] ?? null) === $user->id) {
                    array_splice($strokes, $i, 1);
                    break;
                }
            }

            return $strokes;
        });
    }

    public function clear(TacticBoard $board, User $user): TacticBoard
    {
        // У розмові до 25 людей: один випадковий дотик не має стирати план усім.
        if ($board->room_key !== null && ! $board->saved) {
            $this->rooms->asHost($board, $user);
        }

        return $this->change($board, $user, fn () => []);
    }

    /**
     * Малюють одночасно: без блокування рядка два штрихи в одну мить лишили б один.
     *
     * @param  Closure(list<array<string, mixed>>): list<array<string, mixed>>  $edit
     */
    private function change(TacticBoard $board, User $user, Closure $edit): TacticBoard
    {
        abort_unless($this->canEdit($board, $user), 403);

        return DB::transaction(function () use ($board, $edit) {
            $fresh = TacticBoard::query()->lockForUpdate()->findOrFail($board->id);
            $fresh->fill(['user_id' => $board->user_id, 'strokes' => $edit($fresh->strokes ?? []), 'version' => $fresh->version + 1])->save();

            return $fresh;
        });
    }

    /** Зберегти розстановку собі (копія, яку більше ніхто не змінює). */
    public function save(TacticBoard $board, User $user, string $title): TacticBoard
    {
        abort_unless($this->canEdit($board, $user), 403);

        return TacticBoard::query()->create([
            'user_id' => $user->id, 'party_post_id' => null, 'map' => $board->map, 'title' => $title, 'strokes' => $board->strokes ?? [], 'saved' => true,
            'image_path' => $this->rooms->copyImage($board),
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
            'room' => $board->room_key,
            'can_clear' => $board->room_key === null || $board->saved || $this->rooms->isHost($board, $viewer),
            'can_image' => $this->rooms->isHost($board, $viewer),
            'image' => $board->image_path !== null ? '/party/boards/'.$board->id.'/image?v='.substr(md5($board->image_path), 0, 8) : null,
            'chat_id' => $full ? $this->rooms->chatId($board, $viewer) : null,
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
