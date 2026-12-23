<?php

namespace App\Http\Controllers;

use App\Models\FriendChallenge;
use App\Models\Game;
use App\Models\GameAccount;
use App\Models\GameConfig;
use App\Models\InviteLink;
use App\Models\PartyTraining;
use App\Models\TacticBoard;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Party\Challenges;
use App\Services\Party\FreeTime;
use App\Services\Party\PartyExtras;
use App\Services\Party\PlayersNearby;
use App\Services\Party\PlayNow;
use App\Services\Party\ReadyBoard;
use App\Services\Party\Reputation;
use App\Services\Party\Tactics;
use App\Services\Party\Teammates;
use App\Services\Party\Trainings;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * «Паті й гра з друзями»: усе на одному екрані — «Хочу грати зараз», години для гри, тренування,
 * виклики, «Друзі грають», «Хто поруч», пошук друзів з інших платформ, ID в іграх і набір за анкетами.
 */
class PartyHubController extends Controller
{
    public function __construct(private readonly Plugins $plugins) {}

    public function hub(Request $request): JsonResponse|Response
    {
        $user = $this->user($request);
        $on = fn (string $key) => $this->plugins->on($key);
        $profile = app(Teammates::class)->profile($user);
        $data = [
            'features' => array_values(array_filter(['play_now', 'free_time', 'party_trainings', 'tactic_board', 'friends_playing', 'friend_challenges', 'friend_finder', 'players_nearby', 'player_recruit', 'game_accounts', 'teammate_reputation'], $on)),
            'play_now' => $on('play_now') ? app(PlayNow::class)->state($user) : null,
            'games' => $this->gameOptions($user),
            'hours' => $on('free_time') ? ['mine' => app(FreeTime::class)->mine($user), 'best' => app(FreeTime::class)->best($user), 'days' => FreeTime::DAYS] : null,
            'trainings' => $on('party_trainings') ? app(Trainings::class)->forUser($user) : null,
            'challenges' => $on('friend_challenges') ? app(Challenges::class)->forUser($user) : null,
            'friends_playing' => $on('friends_playing') ? app(PartyExtras::class)->friendsPlaying($user) : null,
            'nearby' => $on('players_nearby') ? app(PlayersNearby::class)->state($user) : null,
            'boards' => $on('tactic_board') ? array_values(TacticBoard::query()->where('user_id', $user->id)->where('saved', true)->latest('updated_at')->limit(12)->get()->map(fn ($b) => app(Tactics::class)->card($b, $user, false))->all()) : null,
            'maps' => Tactics::maps(),
            'accounts' => $on('game_accounts') ? $this->accounts($user) : null,
            'platforms' => array_map(fn (array $p, string $k) => ['key' => $k, 'name' => $p[0], 'hint' => $p[1], 'mobile' => $p[2]], GameAccount::PLATFORMS, array_keys(GameAccount::PLATFORMS)),
            'recruit' => $on('player_recruit') ? [
                'on' => (bool) $profile?->recruit,
                'roles' => $profile->roles ?? [],
                'ranks' => $profile->ranks ?? (object) [],
                'hours_week' => $profile?->hours_week,
                'has_profile' => $profile !== null,
                'targets' => app(PartyExtras::class)->recruitTargets($user),
            ] : null,
            'reputation' => $on('teammate_reputation') ? app(Reputation::class)->summary($user) : null,
            'friends' => array_values(User::query()->whereIn('id', app(FriendshipService::class)->friendIds($user))->orderByDesc('last_seen_at')->limit(60)->get()->map->toCard()->all()),
            'challenge_days' => Challenges::DAYS,
        ];

        return $request->expectsJson() ? response()->json($data) : Inertia::render('party/hub', ['hub' => $data]);
    }

    // «Хочу грати зараз»

    public function playNow(Request $request, PlayNow $play): JsonResponse
    {
        $this->plugins->ensure('play_now');

        return response()->json($play->state($this->user($request)));
    }

    public function playNowStart(Request $request, PlayNow $play): JsonResponse
    {
        $this->plugins->ensure('play_now');
        $data = $request->validate(['game' => ['required', 'string', 'max:120'], 'size' => ['required', 'integer', Rule::in(PlayNow::SIZES)]]);
        $game = Game::query()->published()->where('slug', $data['game'])->firstOrFail();

        return response()->json($play->start($this->user($request), $game, (int) $data['size']));
    }

    public function playNowStop(Request $request, PlayNow $play): JsonResponse
    {
        $this->plugins->ensure('play_now');
        $play->stop($this->user($request));

        return response()->json($play->state($this->user($request)));
    }

    // «Коли я вільний»

    public function hours(Request $request, FreeTime $time): JsonResponse
    {
        $this->plugins->ensure('free_time');
        $data = $request->validate(['slots' => ['present', 'array', 'max:168'], 'slots.*' => ['array', 'size:2'], 'slots.*.*' => ['integer', 'min:0', 'max:23']]);
        $user = $this->user($request);
        $time->save($user, array_values(array_map(fn (array $s) => [(int) $s[0], (int) $s[1]], $data['slots'])));

        return response()->json(['mine' => $time->mine($user), 'best' => $time->best($user), 'days' => FreeTime::DAYS]);
    }

    // Тренування

    public function trainingStore(Request $request, Trainings $trainings): JsonResponse
    {
        $this->plugins->ensure('party_trainings');
        $data = $request->validate([
            'title' => ['required', 'string', 'max:80'],
            'game' => ['nullable', 'string', 'max:120'],
            'weekday' => ['required', 'integer', 'min:0', 'max:6'],
            'time' => ['required', 'date_format:H:i'],
            'friends' => ['array', 'max:9'],
            'friends.*' => ['integer'],
        ]);
        $user = $this->user($request);
        $game = filled($data['game'] ?? null) ? Game::query()->published()->where('slug', $data['game'])->first() : null;
        $trainings->create($user, $data['title'], $game, (int) $data['weekday'], $data['time'], array_values(array_map('intval', $data['friends'] ?? [])));

        return response()->json(['trainings' => $trainings->forUser($user)]);
    }

    public function trainingCheckin(Request $request, PartyTraining $training, Trainings $trainings): JsonResponse
    {
        $this->plugins->ensure('party_trainings');
        $user = $this->user($request);
        $trainings->checkin($training, $user);

        return response()->json(['trainings' => $trainings->forUser($user)]);
    }

    public function trainingLeave(Request $request, PartyTraining $training, Trainings $trainings): JsonResponse
    {
        $this->plugins->ensure('party_trainings');
        $user = $this->user($request);
        $trainings->leave($training, $user);

        return response()->json(['trainings' => $trainings->forUser($user)]);
    }

    // Виклики

    public function challengeStore(Request $request, Challenges $challenges): JsonResponse
    {
        $this->plugins->ensure('friend_challenges');
        $data = $request->validate([
            'title' => ['required', 'string', 'max:100'],
            'game' => ['nullable', 'string', 'max:120'],
            'days' => ['required', 'integer', Rule::in(Challenges::DAYS)],
            'source' => ['required', Rule::in(FriendChallenge::SOURCES)],
            'friends' => ['required', 'array', 'min:1', 'max:11'],
            'friends.*' => ['integer'],
        ]);
        $user = $this->user($request);
        $game = filled($data['game'] ?? null) ? Game::query()->published()->where('slug', $data['game'])->first() : null;
        $challenges->create($user, $data['title'], $game, (int) $data['days'], $data['source'], array_values(array_map('intval', $data['friends'])));

        return response()->json(['challenges' => $challenges->forUser($user)]);
    }

    public function challengeScore(Request $request, FriendChallenge $challenge, Challenges $challenges): JsonResponse
    {
        $this->plugins->ensure('friend_challenges');
        $data = $request->validate(['delta' => ['required', 'integer', Rule::in([1, -1])]]);
        $user = $this->user($request);
        $challenges->bump($challenge, $user, (int) $data['delta']);

        return response()->json(['challenges' => $challenges->forUser($user)]);
    }

    // «Друзі грають, а ви ні»

    public function callFriends(Request $request, Game $game, PartyExtras $extras): JsonResponse
    {
        $this->plugins->ensure('friends_playing');
        $party = $extras->callFriends($this->user($request), $game);

        return response()->json(['href' => '/party/'.$party->id, 'id' => $party->id]);
    }

    // «Хто поруч»

    public function nearby(Request $request, PlayersNearby $nearby): JsonResponse
    {
        $this->plugins->ensure('players_nearby');
        /** @var array{city: string, district?: string|null, server?: string|null, meetups?: bool} $data */
        $data = $request->validate([
            'city' => ['required', 'string', 'max:60'],
            'district' => ['nullable', 'string', 'max:60'],
            'server' => ['nullable', 'string', 'max:60'],
            'meetups' => ['boolean'],
        ]);
        $user = $this->user($request);
        $nearby->enable($user, $data);

        return response()->json($nearby->state($user));
    }

    public function nearbyOff(Request $request, PlayersNearby $nearby): JsonResponse
    {
        $this->plugins->ensure('players_nearby');
        $user = $this->user($request);
        $nearby->disable($user);

        return response()->json($nearby->state($user));
    }

    // Пошук друзів зі Steam, Discord, Xbox…

    public function findSteam(Request $request, PlayersNearby $finder): JsonResponse
    {
        $this->plugins->ensure('friend_finder');

        return response()->json($finder->steam($this->user($request)));
    }

    public function findHandles(Request $request, PlayersNearby $finder): JsonResponse
    {
        $this->plugins->ensure('friend_finder');
        $data = $request->validate([
            'platform' => ['required', Rule::in(array_keys(GameAccount::PLATFORMS))],
            'handles' => ['required', 'string', 'max:4000'],
        ]);
        $handles = array_values(array_filter(array_map('trim', preg_split('/[\n,;]+/u', $data['handles']) ?: [])));

        return response()->json($finder->findByHandles($this->user($request), $data['platform'], $handles));
    }

    // ID в іграх

    public function accountSave(Request $request): JsonResponse
    {
        $this->plugins->ensure('game_accounts');
        $data = $request->validate([
            'platform' => ['required', Rule::in(array_keys(GameAccount::PLATFORMS))],
            'value' => ['required', 'string', 'max:64'],
            'note' => ['nullable', 'string', 'max:60'],
        ]);
        $user = $this->user($request);
        abort_if(GameAccount::query()->where('user_id', $user->id)->count() >= 24, 422, 'Можна додати до 24 ID.');
        GameAccount::query()->updateOrCreate(['user_id' => $user->id, 'platform' => $data['platform']], [
            'value' => trim($data['value']), 'value_key' => GameAccount::key($data['value']), 'note' => $data['note'] ?? null,
        ]);

        return response()->json(['accounts' => $this->accounts($user)]);
    }

    public function accountDelete(Request $request, string $platform): JsonResponse
    {
        $this->plugins->ensure('game_accounts');
        $user = $this->user($request);
        GameAccount::query()->where('user_id', $user->id)->where('platform', $platform)->delete();

        return response()->json(['accounts' => $this->accounts($user)]);
    }

    /** Картка гравця на профілі: ID в іграх, конфіги й підсумок репутації. */
    public function playerCard(Request $request, User $user): JsonResponse
    {
        $viewer = $this->user($request);
        abort_if($user->hiddenFrom($viewer) && $viewer->id !== $user->id, 404);
        $configs = $this->plugins->on('game_configs') ? GameConfig::query()->with('game')->where('user_id', $user->id)->orderByDesc('likes_count')->limit(8)->get()
            ->map(fn (GameConfig $c) => ['id' => $c->id, 'kind' => $c->kind, 'title' => $c->title, 'code' => $c->code, 'game' => $c->game?->name, 'likes' => $c->likes_count, 'copies' => $c->copies_count])->values()->all() : [];

        return response()->json([
            'accounts' => $this->plugins->on('game_accounts') && app(FriendshipService::class)->opens($user, $viewer) ? $this->accounts($user) : [],
            'configs' => $configs,
            'reputation' => $this->plugins->on('teammate_reputation') ? app(Reputation::class)->summary($user) : null,
        ]);
    }

    // Анкета гравця для набору

    public function recruitProfile(Request $request): JsonResponse
    {
        $this->plugins->ensure('player_recruit');
        $data = $request->validate([
            'recruit' => ['required', 'boolean'],
            'roles' => ['array', 'max:6'],
            'roles.*' => ['string', 'max:30'],
            'ranks' => ['array', 'max:8'],
            'ranks.*' => ['nullable', 'string', 'max:40'],
            'hours_week' => ['nullable', 'integer', 'min:0', 'max:120'],
        ]);
        $user = $this->user($request);
        $profile = app(Teammates::class)->profile($user);
        abort_if($profile === null, 422, 'Спершу заповніть анкету тімейта: ігри, час і мікрофон.');
        $ranks = [];
        foreach ($data['ranks'] ?? [] as $game => $rank) {
            if (filled($rank)) {
                $ranks[mb_substr((string) $game, 0, 40)] = trim((string) $rank);
            }
        }
        $profile->update([
            'recruit' => (bool) $data['recruit'],
            'roles' => array_values(array_unique(array_filter(array_map('trim', $data['roles'] ?? [])))) ?: null,
            'ranks' => $ranks ?: null,
            'hours_week' => $data['hours_week'] ?? null,
        ]);

        return response()->json(['ok' => true]);
    }

    public function recruits(Request $request, PartyExtras $extras): JsonResponse
    {
        $this->plugins->ensure('player_recruit');
        $data = $request->validate(['game' => ['nullable', 'string', 'max:120'], 'role' => ['nullable', 'string', 'max:30'], 'mic' => ['nullable', 'boolean']]);
        $gameId = filled($data['game'] ?? null) ? Game::query()->where('slug', $data['game'])->value('id') : null;
        $user = $this->user($request);

        return response()->json(['people' => $extras->recruits($user, $gameId, $data['role'] ?? null, (bool) ($data['mic'] ?? false)), 'targets' => $extras->recruitTargets($user)]);
    }

    public function recruit(Request $request, User $player, PartyExtras $extras): JsonResponse
    {
        $this->plugins->ensure('player_recruit');
        $data = $request->validate(['kind' => ['required', Rule::in([InviteLink::FAMILY, InviteLink::CLAN])], 'id' => ['required', 'integer']]);
        $extras->recruit($this->user($request), $player, $data['kind'], (int) $data['id']);

        return response()->json(['message' => 'Запрошення надіслано.']);
    }

    /** @return list<array<string, mixed>> */
    private function accounts(User $user): array
    {
        return array_values(GameAccount::query()->where('user_id', $user->id)->orderBy('platform')->get()->map(fn (GameAccount $a) => [
            'platform' => $a->platform,
            'name' => GameAccount::PLATFORMS[$a->platform][0] ?? $a->platform,
            'hint' => GameAccount::PLATFORMS[$a->platform][1] ?? '',
            'mobile' => GameAccount::PLATFORMS[$a->platform][2] ?? false,
            'value' => $a->value,
            'note' => $a->note,
        ])->all());
    }

    /** @return list<array{slug: string, name: string, cover: string|null}> */
    private function gameOptions(User $user): array
    {
        $mine = collect(app(ReadyBoard::class)->gameOptions($user, 10))->map(fn (array $g) => ['slug' => (string) $g['slug'], 'name' => (string) $g['name'], 'cover' => $g['cover'] ?? null]);
        $popular = Game::query()->published()->whereNotIn('slug', $mine->pluck('slug')->all())->orderByDesc('popularity')->limit(max(0, 12 - $mine->count()))->get()
            ->map(fn (Game $g) => ['slug' => $g->slug, 'name' => $g->name, 'cover' => $g->cover]);

        return array_values($mine->concat($popular)->all());
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
