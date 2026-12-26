<?php

namespace App\Services\Servers;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\Tournament;
use App\Models\TournamentEntry;
use App\Models\TournamentMatch;
use App\Models\TournamentSubmission;
use App\Models\User;
use App\Notifications\TournamentNotice;
use App\Services\Games\FaceitResults;
use App\Services\ImageStorage;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

/**
 * Турніри й челенджі серверів.
 *
 * Сітка (bracket): реєстрація → організатор запускає → сітка з «вільними проходами» для неповної кількості →
 * організатор вносить переможця кожного матчу → переможець фіналу завершує турнір.
 * Челендж (challenge): учасники надсилають результат зі скриншотом, організатор перевіряє;
 * у таблиці — найкращий підтверджений результат кожного, після ends_at челендж закривається сам.
 */
class Tournaments
{
    /** Скільки результатів «на перевірці» може мати один учасник челенджу. */
    public const PENDING_LIMIT = 3;

    /** За скільки хвилин до старту просимо підтвердити участь. */
    public const CHECK_IN_MINUTES = 60;

    public function __construct(private readonly ImageStorage $images, private readonly TournamentBrackets $brackets) {}

    /** Хто може проводити турніри на сервері: власник сервера або персонал. */
    public function canHost(GtaServer $server, User $user): bool
    {
        return $server->owner_id === $user->id || $user->isStaff();
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(GtaServer $server, User $user, array $data): Tournament
    {
        $active = Tournament::query()->where('gta_server_id', $server->id)->whereIn('status', [Tournament::OPEN, Tournament::RUNNING])->count();
        if ($active >= 10) {
            throw ValidationException::withMessages(['title' => 'На сервері вже 10 активних турнірів — завершіть якийсь, перш ніж створювати новий.']);
        }

        $challenge = $data['kind'] === Tournament::CHALLENGE;

        return Tournament::query()->create([
            'gta_server_id' => $server->id,
            'user_id' => $user->id,
            'title' => trim((string) $data['title']),
            'description' => filled($data['description'] ?? null) ? trim((string) $data['description']) : null,
            'kind' => $data['kind'],
            'format' => $challenge ? Tournament::SINGLE : ($data['format'] ?? Tournament::SINGLE),
            'entry' => $challenge ? 'solo' : ($data['entry'] ?? 'solo'),
            'size' => $challenge ? 0 : (int) ($data['size'] ?? 16),
            'metric' => $challenge ? trim((string) $data['metric']) : null,
            'lower_is_better' => $challenge && (bool) ($data['lower_is_better'] ?? false),
            'prize' => filled($data['prize'] ?? null) ? trim((string) $data['prize']) : null,
            'starts_at' => $data['starts_at'],
            'ends_at' => $challenge ? $data['ends_at'] : null,
        ]);
    }

    /**
     * Сім’ї сервера, які людина може записати (власник або лідер підтвердженої сім’ї).
     *
     * @return EloquentCollection<int, Family>
     */
    public function hostableFamilies(Tournament $tournament, User $user): EloquentCollection
    {
        if ($tournament->entry !== 'family') {
            return new EloquentCollection;
        }

        return Family::query()
            ->where('server_id', $tournament->gta_server_id)
            ->whereIn('status', Family::WORKING)
            ->where(fn ($q) => $q->where('owner_id', $user->id)->orWhereHas('members', fn ($m) => $m
                ->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->where('rank', '>=', Family::LEADER_RANK)))
            ->orderBy('name')
            ->get(['id', 'name', 'slug']);
    }

    public function join(Tournament $tournament, User $user, ?int $familyId = null): TournamentEntry
    {
        $open = $tournament->status === Tournament::OPEN
            || ($tournament->kind === Tournament::CHALLENGE && $tournament->status === Tournament::RUNNING);
        abort_unless($open, 422, 'Реєстрацію закрито.');

        return DB::transaction(function () use ($tournament, $user, $familyId) {
            $locked = Tournament::query()->lockForUpdate()->findOrFail($tournament->id);
            abort_if(TournamentEntry::query()->where('tournament_id', $locked->id)->where('user_id', $user->id)->exists(), 422, 'Ви вже берете участь.');

            if ($locked->kind === Tournament::BRACKET) {
                abort_if($locked->entries()->count() >= $locked->size, 422, 'Усі місця в сітці зайняті.');
            }

            $family = null;
            if ($locked->entry === 'family') {
                $family = $this->hostableFamilies($locked, $user)->firstWhere('id', $familyId);
                abort_unless($family !== null, 422, 'Записати сім’ю може її власник або лідер, і сім’я має бути з цього сервера.');
                abort_if(TournamentEntry::query()->where('tournament_id', $locked->id)->where('family_id', $family->id)->exists(), 422, 'Цю сім’ю вже записано.');
            }

            return TournamentEntry::query()->create(['tournament_id' => $locked->id, 'user_id' => $user->id, 'family_id' => $family?->id,
                // Хто записався перед самим стартом, той уже тут — підтверджувати не треба.
                'checked_in_at' => $this->checkInOpen($locked) ? now() : null]);
        });
    }

    public function leave(Tournament $tournament, User $user): void
    {
        abort_unless($tournament->status === Tournament::OPEN, 422, 'Турнір уже почався — вийти не можна.');
        TournamentEntry::query()->where('tournament_id', $tournament->id)->where('user_id', $user->id)->delete();
    }

    /** Підтвердити участь: за годину до старту й доки турнір не запущено. */
    public function checkIn(Tournament $tournament, User $user): void
    {
        abort_unless($this->checkInOpen($tournament), 422, 'Підтвердити участь можна за годину до старту.');
        $entry = TournamentEntry::query()->where('tournament_id', $tournament->id)->where('user_id', $user->id)->first();
        abort_if($entry === null, 422, 'Спершу запишіться на турнір.');
        $entry->update(['checked_in_at' => $entry->checked_in_at ?? now()]);
    }

    public function checkInOpen(Tournament $tournament): bool
    {
        return $tournament->kind === Tournament::BRACKET && $tournament->status === Tournament::OPEN
            && $tournament->starts_at->lte(now()->addMinutes(self::CHECK_IN_MINUTES));
    }

    /** Організатор прибирає учасника до старту. */
    public function removeEntry(Tournament $tournament, TournamentEntry $entry): void
    {
        abort_unless($entry->tournament_id === $tournament->id, 404);
        abort_unless($tournament->kind === Tournament::BRACKET && $tournament->status === Tournament::OPEN, 422, 'Турнір уже почався — позначте неявку в матчі.');
        $user = $entry->user;
        $entry->delete();
        $user->notify(new TournamentNotice($tournament, 'Організатор прибрав вас зі списку учасників.'));
    }

    /**
     * Запуск: для сітки — жеребкування й перший раунд; для челенджу — просто відкриває надсилання результатів.
     * З $confirmedOnly у сітку йдуть лише ті, хто підтвердив участь.
     */
    public function start(Tournament $tournament, bool $confirmedOnly = false): void
    {
        $dropped = DB::transaction(function () use ($tournament, $confirmedOnly) {
            // Подвійне натискання не складе дві сітки.
            $locked = Tournament::query()->lockForUpdate()->findOrFail($tournament->id);
            abort_unless($locked->status === Tournament::OPEN, 422, 'Турнір уже запущено.');
            $dropped = [];
            if ($locked->kind === Tournament::BRACKET) {
                $all = $locked->entries()->with('user')->get();
                $entries = ($confirmedOnly ? $all->whereNotNull('checked_in_at') : $all)->shuffle()->values();
                $min = TournamentBrackets::minEntries($locked->format);
                abort_if($entries->count() < $min, 422, $confirmedOnly
                    ? "Підтвердили участь замало людей: потрібно щонайменше {$min}."
                    : "Для цього формату потрібно щонайменше {$min} учасники.");
                foreach ($all->diff($entries) as $entry) {
                    $dropped[] = $entry->user;
                    $entry->delete();
                }
                $entries->each(fn (TournamentEntry $entry, int $i) => $entry->update(['seed' => $i + 1]));
                $this->brackets->build($locked, $entries);
            }
            $locked->update(['status' => Tournament::RUNNING]);

            return $dropped;
        });
        $tournament->refresh();

        Notification::send($dropped, new TournamentNotice($tournament, 'Турнір почався без вас: участь не було підтверджено.'));
        $this->notifyEntrants($tournament, 'Турнір почався — заходьте подивитися сітку.');
    }

    /** Внести переможця матчу; змінити можна, доки учасники не зіграли наступний матч. */
    public function report(Tournament $tournament, TournamentMatch $match, int $winnerId, ?string $score): void
    {
        $this->change($tournament, $match, fn () => $this->brackets->report($tournament, $match, $winnerId, $score));
    }

    /** Неявка: a чи b — технічна перемога суперника, both — матч без переможця. */
    public function noShow(Tournament $tournament, TournamentMatch $match, string $absent): void
    {
        $this->change($tournament, $match, function () use ($tournament, $match, $absent) {
            $winner = $absent === 'a' ? $match->b_entry_id : $match->a_entry_id;
            $absent === 'both' || $winner === null
                ? $this->brackets->bothAbsent($tournament, $match)
                : $this->brackets->report($tournament, $match, $winner, null, $absent);
        });
    }

    /** Перегравання: результат скасовано, матч знову чекає гри. */
    public function replay(Tournament $tournament, TournamentMatch $match): void
    {
        abort_unless($match->played(), 422, 'Цей матч ще не зіграно.');
        $this->change($tournament, $match, fn () => $this->brackets->reopen($tournament, $match));
        $this->notifyMatch($tournament, $match, 'Ваш матч перегравається: попередній результат скасовано.');
    }

    /** Учасник не згоден з результатом: організатор побачить причину й вирішить. */
    public function dispute(Tournament $tournament, TournamentMatch $match, User $user, string $reason): void
    {
        abort_unless($match->tournament_id === $tournament->id, 404);
        abort_unless($match->played(), 422, 'Цей матч ще не зіграно.');
        abort_unless($this->disputable($tournament), 422, 'Оскаржити результат можна під час турніру й протягом доби після нього.');
        abort_unless(TournamentEntry::query()->whereIn('id', [$match->a_entry_id, $match->b_entry_id])->where('user_id', $user->id)->exists(), 403, 'Оскаржити може лише учасник цього матчу.');
        abort_if($match->disputed_at !== null, 422, 'Цей результат уже оскаржено — організатор розглядає.');
        $match->update(['disputed_by' => $user->id, 'dispute_reason' => trim($reason), 'disputed_at' => now()]);
        $tournament->user?->notify(new TournamentNotice($tournament, 'Учасник оскаржив результат матчу — перевірте й вирішіть.', $user->id));
    }

    /** Організатор розглянув і лишив результат. */
    public function keepResult(Tournament $tournament, TournamentMatch $match): void
    {
        abort_unless($match->tournament_id === $tournament->id, 404);
        abort_if($match->disputed_at === null, 422, 'Суперечки щодо цього матчу немає.');
        $match->update(['disputed_by' => null, 'dispute_reason' => null, 'disputed_at' => null]);
        $this->notifyMatch($tournament, $match, 'Організатор розглянув суперечку: результат матчу лишається.');
    }

    public function disputable(Tournament $tournament): bool
    {
        return $tournament->status === Tournament::RUNNING
            || ($tournament->status === Tournament::FINISHED && ($tournament->finished_at?->gt(now()->subDay()) ?? false));
    }

    /** Організатор передав приз — переможець і всі бачать позначку. */
    public function prizeGiven(Tournament $tournament): void
    {
        abort_unless($tournament->status === Tournament::FINISHED && $tournament->prize !== null, 422, 'Приз позначають після завершення турніру.');
        if ($tournament->prize_given_at === null) {
            $tournament->forceFill(['prize_given_at' => now()])->save();
            $this->winnerUser($tournament)?->notify(new TournamentNotice($tournament, 'Організатор позначив, що приз вам передано.'));
        }
    }

    private function winnerUser(Tournament $tournament): ?User
    {
        $id = $tournament->kind === Tournament::BRACKET ? $this->brackets->winnerId($tournament) : ($this->leaderboard($tournament, 1)[0]['entry']['id'] ?? null);

        return $id === null ? null : TournamentEntry::query()->with('user')->whereKey((int) $id)->first()?->user;
    }

    /** Зміна матчу разом зі станом турніру: одна за раз, щоб два організатори не зіпсували сітку. */
    private function change(Tournament $tournament, TournamentMatch $match, callable $action): void
    {
        abort_unless($match->tournament_id === $tournament->id, 404);
        $disputed = DB::transaction(function () use ($tournament, $match, $action) {
            $status = Tournament::query()->lockForUpdate()->findOrFail($tournament->id)->status;
            abort_unless($status === Tournament::RUNNING || $status === Tournament::FINISHED, 422, 'Турнір не триває.');
            $match->refresh();
            $disputed = $match->disputed_at !== null;
            $action();

            return $disputed;
        });
        if ($disputed && $match->done) {
            $this->notifyMatch($tournament, $match, 'Організатор розглянув суперечку й оновив результат матчу.');
        }
        $this->close($tournament);
    }

    /** Завершити турнір, коли зіграно все, або повернути в гру, якщо фінал скасовано. */
    private function close(Tournament $tournament): void
    {
        $before = $tournament->refresh()->status;
        $done = $this->brackets->finished($tournament);
        $tournament->forceFill([
            'status' => $done ? Tournament::FINISHED : Tournament::RUNNING,
            'finished_at' => $done ? ($tournament->finished_at ?? now()) : null,
        ])->save();
        if ($done && $before !== Tournament::FINISHED) {
            $this->announceEnd($tournament, 'Турнір завершено — подивіться, хто переміг.');
        }
    }

    private function announceEnd(Tournament $tournament, string $text): void
    {
        $winner = $this->winnerUser($tournament);
        $this->notifyEntrants($tournament, $text, $winner?->id);
        $winner?->notify(new TournamentNotice($tournament, $tournament->prize === null ? 'Ви перемогли в турнірі!' : "Ви перемогли! Приз: {$tournament->prize}. Його передає організатор."));
    }

    private function notifyMatch(Tournament $tournament, TournamentMatch $match, string $text): void
    {
        $users = User::query()->whereIn('id', TournamentEntry::query()->whereIn('id', array_filter([$match->a_entry_id, $match->b_entry_id]))->select('user_id'))->get();
        Notification::send($users, new TournamentNotice($tournament, $text));
    }

    public function submit(Tournament $tournament, User $user, float $value, ?UploadedFile $proof, ?string $note): TournamentSubmission
    {
        abort_unless($tournament->kind === Tournament::CHALLENGE && $tournament->status === Tournament::RUNNING, 422, 'Челендж зараз не приймає результати.');
        abort_if($tournament->ends_at !== null && $tournament->ends_at->isPast(), 422, 'Челендж уже завершився.');

        $entry = TournamentEntry::query()->where('tournament_id', $tournament->id)->where('user_id', $user->id)->first()
            ?? $this->join($tournament, $user);
        $pending = TournamentSubmission::query()->where('tournament_entry_id', $entry->id)->where('status', TournamentSubmission::PENDING)->count();
        abort_if($pending >= self::PENDING_LIMIT, 422, 'Зачекайте, доки організатор перевірить попередні результати.');

        return TournamentSubmission::query()->create([
            'tournament_id' => $tournament->id,
            'tournament_entry_id' => $entry->id,
            'value' => round($value, 2),
            'proof_path' => $proof ? $this->images->store($proof, 'tournaments', 1920)['path'] : null,
            'note' => filled($note) ? trim((string) $note) : null,
        ]);
    }

    public function review(Tournament $tournament, TournamentSubmission $submission, User $reviewer, bool $approve): void
    {
        abort_unless($submission->tournament_id === $tournament->id, 404);
        abort_unless($submission->status === TournamentSubmission::PENDING, 422, 'Результат уже перевірено.');
        $submission->update(['status' => $approve ? TournamentSubmission::APPROVED : TournamentSubmission::REJECTED, 'reviewed_by' => $reviewer->id]);
        $submission->entry->user->notify(new TournamentNotice($tournament, $approve ? 'Ваш результат у челенджі зараховано' : 'Ваш результат у челенджі відхилено'));
    }

    public function finish(Tournament $tournament): void
    {
        abort_unless($tournament->kind === Tournament::CHALLENGE && $tournament->status === Tournament::RUNNING, 422, 'Завершити вручну можна лише челендж, що триває.');
        $tournament->update(['status' => Tournament::FINISHED, 'ends_at' => min(now(), $tournament->ends_at ?? now())]);
        $tournament->forceFill(['finished_at' => now()])->save();
        $this->announceEnd($tournament, 'Челендж завершено — подивіться таблицю результатів.');
    }

    public function cancel(Tournament $tournament): void
    {
        abort_if($tournament->status === Tournament::FINISHED, 422, 'Завершений турнір не скасувати.');
        $was = $tournament->status;
        $tournament->update(['status' => Tournament::CANCELLED]);
        if ($was !== Tournament::CANCELLED) {
            $this->notifyEntrants($tournament, 'Турнір скасовано організатором.');
        }
    }

    /** Розклад: челенджі стартують і закриваються самі, учасникам сітки — нагадування, зниклі суперники не зупиняють гру. */
    public function tick(): int
    {
        $changed = 0;
        Tournament::query()->where('kind', Tournament::CHALLENGE)->where('status', Tournament::OPEN)->where('starts_at', '<=', now())
            ->each(function (Tournament $t) use (&$changed) {
                $t->update(['status' => Tournament::RUNNING]);
                $changed++;
            });
        Tournament::query()->where('kind', Tournament::CHALLENGE)->where('status', Tournament::RUNNING)->where('ends_at', '<=', now())
            ->each(function (Tournament $t) use (&$changed) {
                $this->finish($t);
                $changed++;
            });

        $waiting = fn () => Tournament::query()->where('kind', Tournament::BRACKET)->where('status', Tournament::OPEN);
        $waiting()->whereNull('reminded_at')->whereBetween('starts_at', [now()->subHour(), now()->addMinutes(self::CHECK_IN_MINUTES)])
            ->each(function (Tournament $t) {
                $t->forceFill(['reminded_at' => now()])->save();
                $users = User::query()->whereIn('id', TournamentEntry::query()->where('tournament_id', $t->id)->whereNull('checked_in_at')->select('user_id'))->get();
                Notification::send($users, new TournamentNotice($t, 'Турнір скоро почнеться — підтвердьте, що ви будете.'));
            });
        $waiting()->with('user')->whereBetween('starts_at', [now()->subHours(3), now()->subHour()])
            ->each(function (Tournament $t) {
                if (Cache::add('tournament-late:'.$t->id, true, now()->addDay())) {
                    $t->user?->notify(new TournamentNotice($t, 'Турнір мав початися годину тому. Запустіть його або скасуйте — учасники чекають.'));
                }
            });

        // Учасник видалив акаунт посеред турніру — сітка йде далі без нього.
        Tournament::query()->where('kind', Tournament::BRACKET)->where('status', Tournament::RUNNING)
            ->whereHas('matches', fn ($q) => $q->where('done', false)->where(fn ($m) => $m->whereNull('a_entry_id')->orWhereNull('b_entry_id')))
            ->each(function (Tournament $t) {
                DB::transaction(fn () => $this->brackets->advance($t));
                $this->close($t);
            });

        return $changed;
    }

    private function notifyEntrants(Tournament $tournament, string $text, ?int $except = null): void
    {
        $users = User::query()->when($except !== null, fn ($q) => $q->whereKeyNot($except))->whereIn('id', TournamentEntry::query()->where('tournament_id', $tournament->id)->select('user_id'))->get();
        Notification::send($users, new TournamentNotice($tournament, $text));
    }

    /**
     * Таблиця челенджу: найкращий підтверджений результат кожного учасника.
     *
     * @return list<array{place: int, entry: array<string, mixed>, value: float}>
     */
    public function leaderboard(Tournament $tournament, int $limit = 100): array
    {
        $best = TournamentSubmission::query()
            ->where('tournament_id', $tournament->id)
            ->where('status', TournamentSubmission::APPROVED)
            ->groupBy('tournament_entry_id')
            ->selectRaw('tournament_entry_id, '.($tournament->lower_is_better ? 'MIN' : 'MAX').'(value) as best, MIN(created_at) as first_at')
            ->orderBy('best', $tournament->lower_is_better ? 'asc' : 'desc')
            ->orderBy('first_at')
            ->limit($limit)
            ->get();
        $entries = TournamentEntry::query()->with(['user', 'family'])->whereIn('id', $best->pluck('tournament_entry_id'))->get()->keyBy('id');

        return array_values($best->values()->map(fn (TournamentSubmission $row, int $i) => [
            'place' => $i + 1,
            'entry' => $entries->get($row->tournament_entry_id)?->toCard(),
            'value' => (float) $row->getAttribute('best'),
        ])->filter(fn (array $row) => $row['entry'] !== null)->all());
    }

    /**
     * @return array<string, mixed>
     */
    public function card(Tournament $tournament): array
    {
        $tournament->loadMissing('server');

        return [
            'id' => $tournament->id,
            'title' => $tournament->title,
            'kind' => $tournament->kind,
            'format' => $tournament->format,
            'entry' => $tournament->entry,
            'status' => $tournament->status,
            'size' => $tournament->size,
            'metric' => $tournament->metric,
            'prize' => $tournament->prize,
            'starts_at' => $tournament->starts_at->toIso8601String(),
            'ends_at' => $tournament->ends_at?->toIso8601String(),
            'entries_count' => (int) ($tournament->entries_count ?? $tournament->entries()->count()),
            'server' => ['slug' => $tournament->server->slug, 'name' => $tournament->server->name, 'icon' => $tournament->server->icon],
        ];
    }

    /**
     * Повний стан для сторінки турніру.
     *
     * @return array<string, mixed>
     */
    public function present(Tournament $tournament, ?User $viewer): array
    {
        $tournament->loadMissing(['server', 'user']);
        $entries = $tournament->entries()->with(['user', 'family'])->orderBy('seed')->orderBy('id')->get();
        // Гість (публічна сторінка й віджет) бачить сітку й результати без дій і прогнозів.
        $mine = $viewer ? $entries->firstWhere('user_id', $viewer->id) : null;
        $manage = $viewer !== null && $tournament->canManage($viewer);
        $cards = $entries->keyBy('id')->map(fn (TournamentEntry $e) => [...$e->toCard(), 'checked_in' => $e->checked_in_at !== null]);

        $rounds = [];
        $lower = [];
        $final = null;
        $groups = [];
        $standings = [];
        $winner = null;
        if ($tournament->kind === Tournament::BRACKET) {
            $matches = $tournament->matches()->orderBy('round')->orderBy('slot')->get();
            $predictionsOn = $viewer !== null && app(Plugins::class)->on('tournament_predictions');
            $picks = $predictionsOn ? app(TournamentPredictions::class)->forMatches($tournament, $viewer) : [];
            $card = fn (TournamentMatch $m) => [
                'id' => $m->id,
                'stage' => $m->stage,
                'group' => $m->group_no,
                'round' => $m->round,
                'slot' => $m->slot,
                'a' => $m->a_entry_id ? $cards->get($m->a_entry_id) : null,
                'b' => $m->b_entry_id ? $cards->get($m->b_entry_id) : null,
                'winner_id' => $m->winner_entry_id,
                'score' => $m->score,
                'done' => $m->done,
                'absent' => $m->absent,
                // Причину суперечки бачать організатор і той, хто оскаржив.
                'dispute' => $m->disputed_at === null ? null : ['reason' => $manage || $viewer?->id === $m->disputed_by ? $m->dispute_reason : null, 'by_entry' => $entries->first(fn (TournamentEntry $e) => $e->user_id === $m->disputed_by && in_array($e->id, [$m->a_entry_id, $m->b_entry_id], true))?->id],
                // Режим глядача: матч наживо й поточний рахунок.
                'live' => $m->live_at !== null && ! $m->done,
                'live_score' => $m->done ? null : $m->live_score,
                'faceit' => $m->faceit_match_id !== null,
                // Прогнози (№260): скільки за кожного й мій вибір; null — прогнози вимкнено.
                'prediction' => $predictionsOn ? ($picks[$m->id] ?? ['a' => 0, 'b' => 0, 'mine' => null]) : null,
            ];
            $byRound = fn ($list) => array_values($list->groupBy('round')->map(fn ($r) => array_values($r->map($card)->all()))->all());
            $stage = fn (string $name) => $matches->where('stage', $name);
            // rounds — основна сітка (плей-оф) або раунди швейцарки: так їх і далі показують застосунок, ПК і віджет.
            $rounds = $byRound($tournament->format === Tournament::SWISS ? $stage(TournamentMatch::SWISS) : $stage(TournamentMatch::UPPER));
            $lower = $byRound($stage(TournamentMatch::LOWER));
            $finalMatch = $stage(TournamentMatch::FINAL)->first();
            $final = $finalMatch ? $card($finalMatch) : null;
            $row = fn (array $r) => [...$r, 'entry' => $cards->get($r['entry_id'])];
            if ($tournament->format === Tournament::SWISS) {
                $standings = array_map($row, $this->brackets->standings($tournament, TournamentMatch::SWISS));
            }
            foreach ($stage(TournamentMatch::GROUP)->groupBy('group_no') as $no => $list) {
                $groups[] = [
                    'no' => (int) $no,
                    'table' => array_map($row, $this->brackets->standings($tournament, TournamentMatch::GROUP, (int) $no)),
                    'matches' => array_values($list->map($card)->all()),
                ];
            }
            $winnerId = $tournament->status === Tournament::FINISHED ? $this->brackets->winnerId($tournament) : null;
            $winner = $winnerId ? $cards->get($winnerId) : null;
        }

        $leaderboard = $tournament->kind === Tournament::CHALLENGE ? $this->leaderboard($tournament) : [];
        if ($tournament->kind === Tournament::CHALLENGE && $tournament->status === Tournament::FINISHED) {
            $winner = $leaderboard[0]['entry'] ?? null;
        }

        $submission = fn (TournamentSubmission $s) => [
            'id' => $s->id,
            'value' => (float) $s->value,
            'note' => $s->note,
            'status' => $s->status,
            'proof_url' => $s->proof_path ? Storage::disk('public')->url($s->proof_path) : null,
            'entry' => $cards->get($s->tournament_entry_id),
            'created_at' => $s->created_at->toIso8601String(),
        ];

        return [
            'tournament' => [
                ...$this->card($tournament),
                'format' => $tournament->format,
                'swiss_rounds' => $tournament->format === Tournament::SWISS ? TournamentBrackets::swissRounds(max(2, $entries->count())) : null,
                'description' => $tournament->description,
                'lower_is_better' => $tournament->lower_is_better,
                'organizer' => $tournament->user?->toCard(),
                'prize_given' => $tournament->prize_given_at !== null,
                'check_in' => $this->checkInOpen($tournament),
                'disputable' => $this->disputable($tournament),
            ],
            'entries' => array_values($cards->all()),
            'rounds' => $rounds,
            'lower' => $lower,
            'final' => $final,
            'groups' => $groups,
            'standings' => $standings,
            'leaderboard' => $leaderboard,
            // Режим глядача: ефір коментатора, моменти турніру, MVP.
            'spectator' => $spectatorOn = app(TournamentSpectator::class)->on(),
            'faceit' => app(Plugins::class)->on('faceit_results') && app(FaceitResults::class)->configured(),
            'broadcast' => $spectatorOn ? app(TournamentSpectator::class)->broadcastFor($tournament, request()->getHost()) : null,
            'moments' => $spectatorOn ? app(TournamentSpectator::class)->moments($tournament, request()->getHost()) : [],
            'mvp' => $spectatorOn ? app(TournamentSpectator::class)->mvp($tournament, $viewer) : null,
            'predictors' => $tournament->kind === Tournament::BRACKET && app(Plugins::class)->on('tournament_predictions')
                ? app(TournamentPredictions::class)->leaders($tournament) : [],
            'winner' => $winner,
            'me' => [
                'entry_id' => $mine?->id,
                'checked_in' => $mine?->checked_in_at !== null,
                'can_manage' => $manage,
                'families' => $viewer === null ? [] : array_values($this->hostableFamilies($tournament, $viewer)->map(fn (Family $f) => ['id' => $f->id, 'name' => $f->name])->all()),
                'submissions' => $mine && $tournament->kind === Tournament::CHALLENGE
                    ? array_values(TournamentSubmission::query()->where('tournament_entry_id', $mine->id)->latest('id')->limit(10)->get()->map($submission)->all())
                    : [],
            ],
            'pending' => $manage && $tournament->kind === Tournament::CHALLENGE
                ? array_values(TournamentSubmission::query()->where('tournament_id', $tournament->id)->where('status', TournamentSubmission::PENDING)->oldest('id')->limit(50)->get()->map($submission)->all())
                : [],
        ];
    }
}
