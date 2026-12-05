<?php

namespace App\Services\Servers;

use App\Models\FamilyMember;
use App\Models\Tournament;
use App\Models\TournamentEntry;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Services\Games\FaceitResults;
use Illuminate\Validation\ValidationException;

/** Результати матчів турніру з Faceit: організатор дає посилання на кімнату, решту робить сервер. */
class TournamentFaceit
{
    public function __construct(private readonly FaceitResults $faceit, private readonly Tournaments $tournaments) {}

    /** Прив’язати матч Faceit; якщо він уже завершився — результат зараховується одразу. */
    public function link(Tournament $tournament, TournamentMatch $match, ?string $input): bool
    {
        abort_unless($match->tournament_id === $tournament->id, 404);
        abort_unless($this->faceit->configured(), 422, 'Faceit ще не підключено на сайті.');
        abort_unless($tournament->status === Tournament::RUNNING, 422, 'Турнір не триває.');
        abort_if($match->done, 422, 'Матч уже зіграно.');
        if (blank($input)) {
            $match->update(['faceit_match_id' => null]);

            return false;
        }
        $id = FaceitResults::parseId((string) $input);
        if ($id === null) {
            throw ValidationException::withMessages(['faceit' => 'Вставте посилання на кімнату матчу Faceit.']);
        }
        $match->update(['faceit_match_id' => $id]);

        return $this->sync($tournament, $match);
    }

    /** Підтягнути результат: true — матч завершено й зараховано. */
    public function sync(Tournament $tournament, TournamentMatch $match): bool
    {
        if ($match->faceit_match_id === null || $match->done || $match->a_entry_id === null || $match->b_entry_id === null) {
            return false;
        }
        $result = $this->faceit->fetch($match->faceit_match_id);
        if ($result === null) {
            return false;
        }
        $entries = TournamentEntry::query()->with(['user', 'family'])->whereIn('id', [$match->a_entry_id, $match->b_entry_id])->get()->keyBy('id');
        $a = $entries->get($match->a_entry_id);
        $b = $entries->get($match->b_entry_id);
        if ($a === null || $b === null) {
            return false;
        }
        $decided = $this->faceit->decide($result, $this->side($a), $this->side($b));
        if ($decided === null) {
            return false;
        }
        $this->tournaments->report($tournament, $match, $decided['a_won'] ? $a->id : $b->id, "{$decided['a']}:{$decided['b']}");

        return true;
    }

    /** Фонова перевірка матчів, що чекають результату з Faceit. */
    public function tick(): int
    {
        if (! $this->faceit->configured()) {
            return 0;
        }
        $count = 0;
        $matches = TournamentMatch::query()->whereNotNull('faceit_match_id')->where('done', false)
            ->where('updated_at', '>=', now()->subDays(3))->limit(50)->get();
        $tournaments = Tournament::query()->whereIn('id', $matches->pluck('tournament_id')->all())->where('status', Tournament::RUNNING)->get()->keyBy('id');
        foreach ($matches as $match) {
            $tournament = $tournaments->get($match->tournament_id);
            if ($tournament !== null && $this->sync($tournament, $match)) {
                $count++;
            }
        }

        return $count;
    }

    /**
     * @return array{name: string, steam: list<string>}
     */
    private function side(TournamentEntry $entry): array
    {
        $users = $entry->family_id === null
            ? [$entry->user]
            : User::query()->whereIn('id', FamilyMember::query()->where('family_id', $entry->family_id)->where('status', FamilyMember::STATUS_ACTIVE)->pluck('user_id'))->get();

        return ['name' => (string) ($entry->family->name ?? $entry->user->name), 'steam' => FaceitResults::steamIds($users)];
    }
}
