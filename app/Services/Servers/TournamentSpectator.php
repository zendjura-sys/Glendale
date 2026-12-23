<?php

namespace App\Services\Servers;

use App\Models\Livecast;
use App\Models\Moment;
use App\Models\Tournament;
use App\Models\TournamentEntry;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Services\Moments\ClipLinks;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Режим глядача турніру: коментатор у ефірі (LiveCast GameCon або Twitch/YouTube), матчі «наживо»
 * з поточним рахунком, «Моменти» турніру (кліпи глядачів одразу в стрічці турніру),
 * сторінка гравця й голосування глядачів за MVP після завершення.
 */
class TournamentSpectator
{
    /** Скільки днів після завершення відкрите голосування за MVP. */
    public const MVP_DAYS = 7;

    /** XP за звання MVP турніру. */
    public const MVP_XP = 50;

    public function __construct(private readonly ClipLinks $links) {}

    public function on(): bool
    {
        return app(Plugins::class)->on('tournament_spectator');
    }

    /** Коментатор (нік GameCon) і посилання на трансляцію (Twitch-канал чи YouTube). */
    public function broadcast(Tournament $tournament, ?string $commentator, ?string $stream): void
    {
        $commentatorId = null;
        if (filled($commentator)) {
            $commentatorId = User::query()->where('username', ltrim(trim((string) $commentator), '@'))->value('id');
            if ($commentatorId === null) {
                throw ValidationException::withMessages(['commentator' => 'Немає користувача з таким ніком.']);
            }
        }
        $stream = filled($stream) ? trim((string) $stream) : null;
        if ($stream !== null && $this->streamPlayer($stream, 'gamecon.online') === null) {
            throw ValidationException::withMessages(['stream_url' => 'Підтримуються канал Twitch і трансляція чи відео YouTube.']);
        }
        $tournament->forceFill(['commentator_id' => $commentatorId, 'stream_url' => $stream])->save();
    }

    /** Плеєр трансляції: канал Twitch або відео/ефір YouTube. */
    public function streamPlayer(string $url, string $host): ?string
    {
        if (preg_match('~^https?://(?:www\.|m\.)?twitch\.tv/([A-Za-z0-9_]{3,25})/?$~', $url, $m) === 1) {
            return 'https://player.twitch.tv/?'.http_build_query(['channel' => $m[1], 'parent' => $host, 'autoplay' => 'false']);
        }
        if (preg_match('~^https?://(?:www\.|m\.)?(?:youtube\.com/(?:watch\?(?:.*&)?v=|live/)|youtu\.be/)([\w-]{11})~i', $url, $m) === 1) {
            return 'https://www.youtube-nocookie.com/embed/'.$m[1].'?rel=0';
        }

        return null;
    }

    /** Позначити матч «наживо» й оновити поточний рахунок; зняти позначку. */
    public function live(Tournament $tournament, TournamentMatch $match, bool $live, ?string $score): void
    {
        abort_unless($match->tournament_id === $tournament->id, 404);
        abort_unless($tournament->status === Tournament::RUNNING, 422, 'Турнір не триває.');
        abort_unless($match->a_entry_id !== null && $match->b_entry_id !== null && ! $match->done, 422, 'Наживо можна вести лише матч, де є обидва суперники й немає результату.');
        $match->update([
            'live_at' => $live ? ($match->live_at ?? now()) : null,
            'live_score' => $live && filled($score) ? trim((string) $score) : null,
        ]);
    }

    /** Кліп глядача в «Моменти» турніру (і в загальні «Моменти»). */
    public function addMoment(Tournament $tournament, User $user, string $url, ?string $title): Moment
    {
        abort_unless(in_array($tournament->status, [Tournament::RUNNING, Tournament::FINISHED], true), 422, 'Моменти додаються, коли турнір почався.');
        $clip = $this->links->parse($url);
        abort_if($clip === null, 422, 'Підтримуються посилання на кліпи YouTube, Twitch і Medal.');
        $existing = Moment::query()->where('provider', $clip['provider'])->where('external_id', $clip['external_id'])->first();
        if ($existing instanceof Moment) {
            // Кліп уже є в «Моментах» — просто прив’язуємо його до турніру.
            if ($existing->tournament_id === null) {
                $existing->forceFill(['tournament_id' => $tournament->id])->save();
            }

            return $existing;
        }
        $title = trim((string) $title) ?: ($clip['title'] ?? null) ?: 'Момент турніру «'.$tournament->title.'»';

        return Moment::query()->create([
            'user_id' => $user->id,
            'gta_server_id' => $tournament->gta_server_id,
            'tournament_id' => $tournament->id,
            'provider' => $clip['provider'],
            'external_id' => $clip['external_id'],
            'url' => $clip['url'],
            'embed_url' => $clip['embed'],
            'title' => Str::limit($title, 140, ''),
            'thumbnail' => $clip['thumbnail'],
        ]);
    }

    /**
     * Моменти турніру (нові зверху); з entryUserId — лише кліпи цього гравця.
     *
     * @return list<array<string, mixed>>
     */
    public function moments(Tournament $tournament, string $host, ?int $userId = null, int $limit = 12): array
    {
        return array_values(Moment::query()->open()->with('user')->where('tournament_id', $tournament->id)->where('status', 'ready')
            ->when($userId !== null, fn ($q) => $q->where('user_id', $userId))
            ->latest('id')->limit($limit)->get()
            ->map(fn (Moment $m) => [
                'id' => $m->id,
                'title' => $m->title,
                'url' => $m->url,
                'player' => ClipLinks::player($m->embed_url, $host),
                'video' => $m->provider === 'upload' ? $m->url : null,
                'thumbnail' => $m->thumbnail,
                'provider' => Moment::PROVIDERS[$m->provider] ?? $m->provider,
                'likes' => $m->likes_count,
                'user' => $m->user->toCard(),
                'created_at' => $m->created_at->toIso8601String(),
            ])->all());
    }

    /**
     * Ефір турніру: коментатор, його живий LiveCast і плеєр трансляції.
     *
     * @return array<string, mixed>|null
     */
    public function broadcastFor(Tournament $tournament, string $host): ?array
    {
        if ($tournament->commentator_id === null && $tournament->stream_url === null) {
            return null;
        }
        $commentator = $tournament->commentator_id ? User::query()->find($tournament->commentator_id) : null;
        $livecast = $commentator ? Livecast::query()->where('host_id', $commentator->id)->where('status', Livecast::LIVE)->latest('id')->first() : null;

        return [
            'commentator' => $commentator?->toCard(),
            'livecast_id' => $livecast?->id,
            'stream_url' => $tournament->stream_url,
            'player' => $tournament->stream_url ? $this->streamPlayer($tournament->stream_url, $host) : null,
        ];
    }

    public function vote(Tournament $tournament, User $user, int $entryId): void
    {
        abort_unless($this->mvpOpen($tournament), 422, 'Голосування за MVP відкрите тиждень після завершення турніру.');
        $entry = TournamentEntry::query()->where('tournament_id', $tournament->id)->whereKey($entryId)->first();
        abort_if($entry === null, 422, 'Оберіть учасника цього турніру.');
        abort_if($entry->user_id === $user->id, 422, 'За себе голосувати не можна.');
        DB::table('tournament_mvp_votes')->updateOrInsert(
            ['tournament_id' => $tournament->id, 'user_id' => $user->id],
            ['tournament_entry_id' => $entry->id, 'updated_at' => now(), 'created_at' => now()],
        );
    }

    public function mvpOpen(Tournament $tournament): bool
    {
        return $tournament->kind === Tournament::BRACKET && $tournament->status === Tournament::FINISHED
            && ($tournament->finished_at ?? $tournament->updated_at)->greaterThan(now()->subDays(self::MVP_DAYS));
    }

    /**
     * Голоси за MVP: хто веде, мій вибір і чи відкрито.
     *
     * @return array{open: bool, mine: int|null, total: int, leaders: list<array{entry_id: int, votes: int}>, mvp_id: int|null}|null
     */
    public function mvp(Tournament $tournament, ?User $viewer): ?array
    {
        if ($tournament->kind !== Tournament::BRACKET || $tournament->status !== Tournament::FINISHED) {
            return null;
        }
        $rows = DB::table('tournament_mvp_votes')->where('tournament_id', $tournament->id)
            ->groupBy('tournament_entry_id')->selectRaw('tournament_entry_id, COUNT(*) as votes')
            ->orderByDesc('votes')->orderBy('tournament_entry_id')->get();
        $leaders = array_values($rows->map(fn ($r) => ['entry_id' => (int) $r->tournament_entry_id, 'votes' => (int) $r->votes])->all());
        $open = $this->mvpOpen($tournament);

        return [
            'open' => $open,
            'mine' => $viewer ? (($id = DB::table('tournament_mvp_votes')->where('tournament_id', $tournament->id)->where('user_id', $viewer->id)->value('tournament_entry_id')) !== null ? (int) $id : null) : null,
            'total' => (int) $rows->sum('votes'),
            'leaders' => array_slice($leaders, 0, 5),
            // Звання MVP — коли голосування закрито й є лідер.
            'mvp_id' => ! $open ? ($leaders[0]['entry_id'] ?? null) : null,
        ];
    }

    /** Скільки разів людина ставала MVP турніру (для досягнень). */
    public function mvpWins(User $user): int
    {
        $closed = Tournament::query()->where('kind', Tournament::BRACKET)->where('status', Tournament::FINISHED)
            ->where('finished_at', '<=', now()->subDays(self::MVP_DAYS))
            ->whereIn('id', TournamentEntry::query()->where('user_id', $user->id)->select('tournament_id'))
            ->pluck('id');
        $wins = 0;
        foreach ($closed as $id) {
            $top = DB::table('tournament_mvp_votes')->where('tournament_id', $id)->groupBy('tournament_entry_id')
                ->selectRaw('tournament_entry_id, COUNT(*) as votes')->orderByDesc('votes')->orderBy('tournament_entry_id')->first();
            if ($top !== null && TournamentEntry::query()->whereKey($top->tournament_entry_id)->value('user_id') === $user->id) {
                $wins++;
            }
        }

        return $wins;
    }

    /**
     * Сторінка гравця турніру: матчі, перемоги й поразки, голоси MVP і його моменти.
     *
     * @return array<string, mixed>
     */
    public function player(Tournament $tournament, TournamentEntry $entry, ?User $viewer, string $host): array
    {
        abort_unless($entry->tournament_id === $tournament->id, 404);
        $entry->loadMissing(['user', 'family']);
        $cards = TournamentEntry::query()->with(['user', 'family'])->where('tournament_id', $tournament->id)->get()->keyBy('id')->map(fn (TournamentEntry $e) => $e->toCard());
        $matches = TournamentMatch::query()->where('tournament_id', $tournament->id)
            ->where(fn ($q) => $q->where('a_entry_id', $entry->id)->orWhere('b_entry_id', $entry->id))
            ->orderBy('id')->get();
        $list = [];
        $wins = 0;
        $losses = 0;
        foreach ($matches as $m) {
            $opponent = $m->a_entry_id === $entry->id ? $m->b_entry_id : $m->a_entry_id;
            $result = ! $m->done ? ($m->live_at ? 'live' : 'upcoming') : ($opponent === null ? 'bye' : ($m->winner_entry_id === $entry->id ? 'win' : 'loss'));
            $wins += $result === 'win' ? 1 : 0;
            $losses += $result === 'loss' ? 1 : 0;
            $list[] = [
                'id' => $m->id,
                'stage' => $m->stage,
                'group' => $m->group_no,
                'round' => $m->round,
                'opponent' => $opponent ? $cards->get($opponent) : null,
                'result' => $result,
                'score' => $m->done ? $m->score : $m->live_score,
            ];
        }
        $mvp = $this->mvp($tournament, $viewer);
        $votes = 0;
        foreach ($mvp['leaders'] ?? [] as $row) {
            if ($row['entry_id'] === $entry->id) {
                $votes = $row['votes'];
            }
        }
        $winnerId = $tournament->status === Tournament::FINISHED ? app(TournamentBrackets::class)->winnerId($tournament) : null;

        return [
            'tournament' => app(Tournaments::class)->card($tournament),
            'entry' => $cards->get($entry->id),
            'stats' => ['played' => $wins + $losses, 'wins' => $wins, 'losses' => $losses, 'champion' => $winnerId === $entry->id],
            'matches' => $list,
            'mvp' => $mvp === null ? null : [
                'open' => $mvp['open'],
                'votes' => $votes,
                'is_mvp' => $mvp['mvp_id'] === $entry->id,
                'mine' => $mvp['mine'] === $entry->id,
                'can_vote' => $mvp['open'] && $viewer !== null && $viewer->id !== $entry->user_id,
            ],
            'moments' => $entry->family_id === null ? $this->moments($tournament, $host, $entry->user_id, 6) : [],
        ];
    }

    /**
     * Для «Зараз» у лобі: матчі наживо в турнірах, де я граю.
     *
     * @return list<array<string, mixed>>
     */
    public function nowFor(User $user): array
    {
        $ids = TournamentEntry::query()->where('user_id', $user->id)->pluck('tournament_id')->all();
        if ($ids === []) {
            return [];
        }
        $matches = TournamentMatch::query()->whereIn('tournament_id', $ids)->whereNotNull('live_at')->where('done', false)
            ->latest('live_at')->limit(3)->get();
        $tournaments = Tournament::query()->whereIn('id', $matches->pluck('tournament_id')->all())->where('status', Tournament::RUNNING)->get()->keyBy('id');
        $entries = TournamentEntry::query()->with(['user', 'family'])->whereIn('id', [...$matches->pluck('a_entry_id')->all(), ...$matches->pluck('b_entry_id')->all()])->get()->keyBy('id');

        return array_values($matches->filter(fn (TournamentMatch $m) => $tournaments->has($m->tournament_id))->map(fn (TournamentMatch $m) => [
            'id' => $m->id,
            'tournament' => ['id' => $m->tournament_id, 'title' => $tournaments[$m->tournament_id]->title],
            'a' => $entries->get($m->a_entry_id)?->toCard(),
            'b' => $entries->get($m->b_entry_id)?->toCard(),
            'score' => $m->live_score,
            'href' => '/tournaments/'.$m->tournament_id,
        ])->all());
    }
}
