<?php

namespace App\Services;

use App\Models\ClanLeagueEntry;
use App\Models\ClanLeagueSeason;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilySeason;
use App\Models\HallOfFameEntry;
use App\Models\User;
use App\Services\Families\FamilyRating;
use App\Services\Families\ReportService;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;

/**
 * Зал слави: найкращі сім’ї кожного місяця, чемпіони сезонів ліги кланів і підсумки сезонів власних сімей.
 *
 * Рейтинг сімей рахується лише за поточний місяць, тому в останній вечір місяця десятка зберігається знімком.
 */
class HallOfFame
{
    public const FAMILIES = 'families';

    private const TOP = 10;

    public function __construct(
        private readonly FamilyRating $rating,
        private readonly ModuleManager $modules,
        private readonly Plugins $plugins,
    ) {}

    /** Зберегти десятку сімей поточного місяця (повторний запуск оновлює знімок). */
    public function snapshot(): int
    {
        $rows = array_map(
            fn (array $row) => ['place' => (int) $row['place'], 'id' => (int) $row['id'], 'score' => (int) $row['score'], 'name' => (string) $row['name'], 'tag' => (string) $row['tag']],
            array_slice($this->rating->monthTop(fresh: true), 0, self::TOP),
        );
        if ($rows !== []) {
            HallOfFameEntry::query()->updateOrCreate(['kind' => self::FAMILIES, 'period' => $this->period()], ['rows' => $rows]);
        }

        return count($rows);
    }

    /**
     * @return array{families: array{current: list<array<string, mixed>>, months: list<array<string, mixed>>}|null, league: list<array<string, mixed>>|null, mine: list<array<string, mixed>>}
     */
    public function board(User $viewer): array
    {
        $families = $this->modules->enabled('families');
        $league = $this->modules->enabled('clans') && $this->plugins->on('clan_league');

        return [
            'families' => $families ? ['current' => array_slice($this->rating->monthTop(), 0, 3), 'months' => $this->months()] : null,
            'league' => $league ? $this->league() : null,
            'mine' => $families ? $this->mine($viewer) : [],
        ];
    }

    /**
     * Минулі місяці. Назва береться зі знімка, а картка — жива: якщо сім’ю закрили, лишається запис без посилання.
     *
     * @return list<array<string, mixed>>
     */
    private function months(): array
    {
        $entries = HallOfFameEntry::query()->where('kind', self::FAMILIES)->where('period', '<', $this->period())->orderByDesc('period')->limit(12)->get();
        $ids = $entries->flatMap(fn (HallOfFameEntry $e) => array_column($e->rows, 'id'))->unique();
        $cards = Family::query()->with('server')->whereIn('id', $ids)->whereIn('status', Family::WORKING)->get()->keyBy('id');

        return array_values($entries->map(fn (HallOfFameEntry $e) => [
            'period' => $e->period,
            'rows' => array_map(fn (array $row) => [...$row, 'family' => $cards->get($row['id'])?->toCard()], $e->rows),
        ])->all());
    }

    /**
     * Чемпіони завершених сезонів ліги: перші три місця.
     *
     * @return list<array<string, mixed>>
     */
    private function league(): array
    {
        $seasons = ClanLeagueSeason::query()->with('game')->where('status', ClanLeagueSeason::STATUS_FINISHED)->latest('finished_at')->latest('id')->limit(12)->get();
        $entries = ClanLeagueEntry::query()->with('clan')->whereIn('season_id', $seasons->pluck('id'))->whereBetween('place', [1, 3])->orderBy('place')->get()->groupBy('season_id');

        return array_values($seasons->map(fn (ClanLeagueSeason $s) => [
            'id' => $s->id,
            'title' => $s->title,
            'game' => $s->game?->name,
            'finished_at' => $s->finished_at?->toIso8601String(),
            'top' => ($entries->get($s->id) ?? collect())->map(fn (ClanLeagueEntry $e) => [
                'place' => $e->place, 'rating' => $e->rating, 'wins' => $e->wins, 'draws' => $e->draws, 'losses' => $e->losses, 'clan' => $e->clan->toCard(),
            ])->values()->all(),
        ])->filter(fn (array $s) => $s['top'] !== [])->all());
    }

    /**
     * Внутрішні сезони власних сімей — імена учасників видно лише своїм.
     *
     * @return list<array<string, mixed>>
     */
    private function mine(User $viewer): array
    {
        $families = Family::query()->whereIn('status', Family::WORKING)
            ->whereIn('id', FamilyMember::query()->where('user_id', $viewer->id)->where('status', FamilyMember::STATUS_ACTIVE)->select('family_id'))->get()->keyBy('id');

        return array_values(FamilySeason::query()->whereIn('family_id', $families->keys())->latest('ended_at')->limit(12)->get()
            ->filter(fn (FamilySeason $s) => $s->top !== [])
            ->map(fn (FamilySeason $s) => [
                'family' => ['name' => $families[$s->family_id]->name, 'tag' => $families[$s->family_id]->tag, 'slug' => $families[$s->family_id]->slug],
                'number' => $s->number,
                'ended_at' => $s->ended_at->toIso8601String(),
                'top' => array_slice($s->top, 0, 3),
                'image' => "/f/{$families[$s->family_id]->slug}/rating/seasons/{$s->number}.png",
            ])->all());
    }

    private function period(): string
    {
        return now(ReportService::TIMEZONE)->format('Y-m');
    }
}
