<?php

namespace App\Services\Party;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\Game;
use App\Models\InviteLink;
use App\Models\PartyMember;
use App\Models\PartyPost;
use App\Models\Post;
use App\Models\ReadyToPlay;
use App\Models\TeammateProfile;
use App\Models\User;
use App\Notifications\PartyInvite;
use App\Notifications\PartyNotice;
use App\Services\Clans\ClanService;
use App\Services\Families\FamilyGate;
use App\Services\Friends\FriendList;
use App\Services\FriendshipService;
use App\Services\InviteLinks;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * Паті-пас, картка-запрошення, повторюване паті, підсумок у стрічці, «Друзі грають, а ви ні»
 * й набір у клани/сім’ї за анкетами гравців.
 */
class PartyExtras
{
    public function __construct(
        private readonly FriendshipService $friendships,
        private readonly PartyBoard $board,
        private readonly Teammates $teammates,
    ) {}

    /** Паті-пас: одне посилання на вечір — голосова, тактична дошка й чат паті. */
    public function pass(PartyPost $party, User $user): string
    {
        abort_unless(app(Reputation::class)->participant($party, $user), 403);
        if ($party->pass_code === null) {
            $party->update(['pass_code' => Str::lower(Str::random(10))]);
        }

        return url('/pp/'.$party->pass_code);
    }

    /** Перехід за паті-пасом: людина стає учасником (якщо є місце) і потрапляє на єдину картку паті. */
    public function enter(string $code, User $user): PartyPost
    {
        $party = PartyPost::query()->where('pass_code', $code)->firstOrFail();
        abort_unless($party->isOpen(), 410, 'Паті вже завершилася.');
        if (! app(Reputation::class)->participant($party, $user)) {
            $this->board->join($party, $user, null);
        }

        return $party;
    }

    /** Повтор щотижня: у той самий час через 7 днів — нове паті з тими самими людьми. */
    public function setRepeat(PartyPost $party, User $user, bool $on): void
    {
        abort_unless($party->user_id === $user->id, 403);
        abort_if($on && $party->starts_at === null, 422, 'Спершу вкажіть час паті.');
        $party->update(['repeat_weekly' => $on]);
    }

    public function spawnRepeats(): int
    {
        $n = 0;
        PartyPost::query()->with(['members.user', 'user', 'game'])->where('repeat_weekly', true)->whereNotNull('starts_at')
            ->where('starts_at', '<=', now())->where('starts_at', '>', now()->subDays(8))
            ->whereNotExists(fn ($q) => $q->from('party_posts as next')->whereColumn('next.repeat_of_id', 'party_posts.id'))
            ->each(function (PartyPost $old) use (&$n) {
                $starts = UserTime::addWeeks($old->starts_at);
                $next = PartyPost::query()->create([
                    ...$old->only(['user_id', 'game_id', 'gta_server_id', 'title', 'note', 'platform', 'roles', 'slots', 'mic_required', 'language', 'age_min', 'style']),
                    'starts_at' => $starts, 'expires_at' => $starts->copy()->addHours(PartyBoard::HOURS),
                    'repeat_weekly' => true, 'repeat_of_id' => $old->id,
                ]);
                $old->update(['repeat_weekly' => false]);
                foreach ($old->members as $m) {
                    PartyMember::query()->create(['party_post_id' => $next->id, 'user_id' => $m->user_id, 'role' => $m->role]);
                    $local = $starts->copy()->setTimezone(UserTime::zone($m->user));
                    $m->user->notify(new PartyNotice('party_repeat', 'Паті «'.$next->title.'» знову '.FreeTime::DAYS[$local->dayOfWeekIso - 1].', '.$local->format('H:i'), '/party/'.$next->id, 'Повторюване паті — ви вже в складі.', $old->user));
                }
                $n++;
            });

        return $n;
    }

    /** Учасник погоджується (чи ні) бути в підсумку паті в стрічці. */
    public function consent(PartyPost $party, User $user, bool $ok): void
    {
        if ($party->user_id === $user->id) {
            $user->mergePref(['party_summary_ok' => $ok]);

            return;
        }
        abort_unless($party->hasMember($user), 403);
        PartyMember::query()->where('party_post_id', $party->id)->where('user_id', $user->id)->update(['summary_ok' => $ok]);
    }

    /** Підсумок паті в стрічку автора: хто був (лише ті, хто погодився), скільки грали, гра. */
    public function summary(PartyPost $party, User $user, ?string $note): Post
    {
        abort_unless($party->user_id === $user->id, 403);
        abort_if($party->summary_post_id !== null, 422, 'Підсумок уже опубліковано.');
        abort_if($party->starts_at !== null && $party->starts_at->isFuture(), 422, 'Паті ще не почалася.');
        $party->loadMissing(['members.user', 'game']);
        $start = $party->starts_at ?? $party->created_at;
        $end = $party->closed_at ?? now();
        $minutes = max(1, (int) $start->diffInMinutes(min($end, $start->copy()->addHours(12))));
        $names = $party->members->filter(fn (PartyMember $m) => $m->summary_ok)->map(fn (PartyMember $m) => '@'.$m->user->username)->values()->all();
        $lines = ['🎮 Паті «'.$party->title.'»'.($party->game ? ' · '.$party->game->name : '')];
        $lines[] = '⏱ Грали '.($minutes >= 60 ? intdiv($minutes, 60).' год '.($minutes % 60).' хв' : $minutes.' хв');
        if ($names !== []) {
            $lines[] = '👥 Разом з '.implode(', ', $names);
        }
        if (filled($note)) {
            $lines[] = trim((string) $note);
        }
        $post = Post::query()->create([
            'author_id' => $user->id, 'wall_type' => $user->getMorphClass(), 'wall_id' => $user->id,
            'body' => implode("\n", $lines), 'visibility' => Post::VISIBILITY_FRIENDS, 'comments_enabled' => true,
        ]);
        $party->update(['summary_post_id' => $post->id]);

        return $post;
    }

    /**
     * «Друзі грають, а ви ні»: ігри, у які грають друзі (зараз, «готовий грати», анкета), а ви — ні.
     *
     * @return list<array{game: array<string, mixed>, now: int, friends: list<array<string, mixed>>}>
     */
    public function friendsPlaying(User $user, int $limit = 8): array
    {
        // «Невидимих» тут немає: інакше плашка видала б, у що вони грають.
        $ids = array_values(array_diff($this->friendships->friendIds($user), app(FriendList::class)->zones($user)['hidden']));
        if ($ids === []) {
            return [];
        }
        $byGame = [];
        $now = [];
        foreach (User::query()->whereIn('id', $ids)->where('playing_kind', 'game')->where('playing_until', '>', now())->get(['id', 'playing_ref_id']) as $f) {
            if ($f->playing_ref_id !== null) {
                $byGame[(int) $f->playing_ref_id][$f->id] = true;
                $now[(int) $f->playing_ref_id][$f->id] = true;
            }
        }
        foreach (ReadyToPlay::query()->whereIn('user_id', $ids)->whereNotNull('game_id')->where('until', '>', now())->get(['user_id', 'game_id']) as $r) {
            $byGame[(int) $r->game_id][$r->user_id] = true;
            $now[(int) $r->game_id][$r->user_id] = true;
        }
        foreach (TeammateProfile::query()->whereIn('user_id', $ids)->get(['user_id', 'games']) as $p) {
            foreach ($p->games ?? [] as $gid) {
                $byGame[(int) $gid][$p->user_id] = true;
            }
        }
        $mine = array_flip(array_map('intval', $this->teammates->profile($user)->games ?? []));
        if ($user->playing_kind === 'game' && $user->playing_ref_id !== null) {
            $mine[(int) $user->playing_ref_id] = true;
        }
        $byGame = array_diff_key($byGame, $mine);
        uksort($byGame, fn (int $a, int $b) => [count($now[$b] ?? []), count($byGame[$b])] <=> [count($now[$a] ?? []), count($byGame[$a])]);
        $byGame = array_slice($byGame, 0, $limit, true);
        $games = Game::query()->published()->whereIn('id', array_keys($byGame))->get()->keyBy('id');
        $users = User::query()->whereIn('id', array_unique(array_merge(...array_map('array_keys', array_values($byGame)) ?: [[]])))->get()->keyBy('id');
        $out = [];
        foreach ($byGame as $gid => $people) {
            $game = $games->get($gid);
            if ($game === null) {
                continue;
            }
            $out[] = [
                'game' => ['id' => $game->id, 'slug' => $game->slug, 'name' => $game->name, 'cover' => $game->cover],
                'now' => count($now[$gid] ?? []),
                'friends' => array_values(array_filter(array_map(fn (int $id) => $users->get($id) ? [...$users->get($id)->toCard(), 'now' => isset($now[$gid][$id])] : null, array_slice(array_keys($people), 0, 6)))),
            ];
        }

        return $out;
    }

    /** «Покликати в паті»: нове паті в цю гру й запрошення друзям, які в неї грають. */
    public function callFriends(User $user, Game $game): PartyPost
    {
        $row = collect($this->friendsPlaying($user, 30))->firstWhere('game.id', $game->id);
        abort_if($row === null, 422, 'Друзі зараз у цю гру не грають.');
        $party = $this->board->create($user, ['title' => 'Гра в '.$game->name, 'slots' => min(5, count($row['friends']) + 1), 'game_id' => $game->id, 'starts_at' => Carbon::now()]);
        // Друзям — пряме запрошення (анкета тімейта не потрібна).
        foreach (User::query()->whereIn('id', array_column($row['friends'], 'id'))->whereNotIn('id', Reputation::blockedIds($user))->get() as $friend) {
            $friend->notify(new PartyInvite($user, $party));
        }

        return $party;
    }

    /**
     * Набір за анкетами: хто відкритий до запрошень кланів і сімей.
     *
     * @return list<array<string, mixed>>
     */
    public function recruits(User $viewer, ?int $gameId, ?string $role, bool $mic): array
    {
        $blocked = Reputation::blockedIds($viewer);
        $profiles = TeammateProfile::query()->with('user')->where('recruit', true)->where('visible', true)
            ->where('user_id', '!=', $viewer->id)->whereNotIn('user_id', $blocked)
            ->when($mic, fn ($q) => $q->where('mic', true))
            ->latest('updated_at')->limit(200)->get()
            ->filter(fn (TeammateProfile $p) => ($gameId === null || in_array($gameId, $p->games ?? [], true))
                && ($role === null || in_array(mb_strtolower($role), array_map('mb_strtolower', $p->roles ?? []), true)))
            ->take(40)->values();
        $rep = app(Reputation::class);
        $names = $this->teammates->gameNames($profiles->flatMap(fn (TeammateProfile $p) => $p->games ?? [])->all());

        return array_values($profiles->map(fn (TeammateProfile $p) => [
            ...$p->user->toCard(),
            'games' => array_values(array_filter(array_map(fn ($id) => $names[$id] ?? null, $p->games ?? []))),
            'roles' => $p->roles ?? [],
            'ranks' => $p->ranks ?? (object) [],
            'hours_week' => $p->hours_week,
            'mic' => $p->mic,
            'times' => array_values(array_map(fn ($t) => TeammateProfile::TIMES[$t] ?? $t, $p->times ?? [])),
            'skill' => $p->skill ? (TeammateProfile::SKILLS[$p->skill] ?? $p->skill) : null,
            'reputation' => $rep->summary($p->user)['level'],
        ])->sortBy(fn (array $c) => $c['reputation'] === 'bad' ? 1 : 0)->values()->all());
    }

    /**
     * Куди людина може кликати: сім’ї та клани, де вона керує складом.
     *
     * @return list<array{kind: string, id: int, name: string}>
     */
    public function recruitTargets(User $user): array
    {
        $out = [];
        $gate = app(FamilyGate::class);
        foreach (Family::query()->whereIn('id', FamilyMember::query()->where('user_id', $user->id)->select('family_id'))->get() as $family) {
            $member = $gate->member($family, $user);
            if ($member && $gate->can($member, $family, 'members.manage')) {
                $out[] = ['kind' => InviteLink::FAMILY, 'id' => $family->id, 'name' => $family->name];
            }
        }
        $clans = app(ClanService::class);
        foreach (Clan::query()->whereIn('id', ClanMember::query()->where('user_id', $user->id)->select('clan_id'))->get() as $clan) {
            $member = $clans->member($clan, $user);
            if ($member && $clans->can($member, $clan, 'members.manage')) {
                $out[] = ['kind' => InviteLink::CLAN, 'id' => $clan->id, 'name' => $clan->name];
            }
        }

        return $out;
    }

    /** Покликати гравця з анкети однією кнопкою: запрошувальне посилання в сповіщенні. */
    public function recruit(User $from, User $to, string $kind, int $id): void
    {
        $profile = TeammateProfile::query()->where('user_id', $to->id)->where('recruit', true)->first();
        abort_if($profile === null, 422, 'Гравець не шукає клан чи сім’ю.');
        abort_if(in_array($to->id, Reputation::blockedIds($from), true), 403);
        $link = app(InviteLinks::class)->issue($from, $kind, $id);
        $name = $kind === InviteLink::FAMILY ? Family::query()->whereKey($id)->value('name') : Clan::query()->whereKey($id)->value('name');
        $to->notify(new PartyNotice('party_invite', $from->name.' кличе вас у '.($kind === InviteLink::FAMILY ? 'сім’ю' : 'клан').' «'.$name.'»', '/join/'.$link->token, 'За вашою анкетою гравця.', $from));
    }

    /**
     * Живі блоки лобі (Пошук паті): підбір «Хочу грати зараз», тренування сьогодні, активний виклик, гра друзів.
     *
     * @return array<string, mixed>
     */
    public function nowFor(User $user): array
    {
        $plugins = app(Plugins::class);
        $play = $plugins->on('play_now') ? app(PlayNow::class)->state($user) : null;
        $training = $plugins->on('party_trainings') ? collect(app(Trainings::class)->forUser($user))->first(fn (array $t) => $t['today'] && ! $t['checked']) : null;
        $challenge = $plugins->on('friend_challenges') ? collect(app(Challenges::class)->forUser($user))->first(fn (array $c) => ! $c['closed']) : null;
        $friends = $plugins->on('friends_playing') ? collect($this->friendsPlaying($user, 3))->first(fn (array $g) => $g['now'] > 0) : null;

        return [
            'play_now' => $play !== null && ($play['searching'] || $play['party'] !== null) ? $play : null,
            'training' => $training,
            'challenge' => $challenge,
            'friends_playing' => $friends,
        ];
    }
}
