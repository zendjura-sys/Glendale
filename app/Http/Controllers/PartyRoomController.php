<?php

namespace App\Http\Controllers;

use App\Models\PartyMember;
use App\Models\PartyPost;
use App\Models\TacticBoard;
use App\Models\TeammateReview;
use App\Models\User;
use App\Models\UserReport;
use App\Services\Party\InviteCard;
use App\Services\Party\PartyExtras;
use App\Services\Party\Reputation;
use App\Services\Party\RoomBoards;
use App\Services\Party\Tactics;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Єдина картка паті: паті-пас, картка-запрошення, тактична дошка, репутація тімейтів, повтор і підсумок.
 */
class PartyRoomController extends Controller
{
    public function __construct(private readonly Plugins $plugins) {}

    /** Що ще є в паті для глядача (додається до картки паті на всіх клієнтах). */
    public function extras(Request $request, PartyPost $party, Reputation $reputation): JsonResponse
    {
        return response()->json(self::extrasFor($party, $this->user($request)));
    }

    /** @return array<string, mixed> */
    public static function extrasFor(PartyPost $party, User $viewer): array
    {
        $plugins = app(Plugins::class);
        $reputation = app(Reputation::class);
        $inside = $reputation->participant($party, $viewer);
        $party->loadMissing(['members.user', 'user']);
        $started = $party->starts_at === null || $party->starts_at->isPast();
        $board = $inside && $plugins->on('tactic_board') ? TacticBoard::query()->where('party_post_id', $party->id)->where('saved', false)->value('id') : null;
        $mates = $inside ? collect([$party->user, ...$party->members->map(fn (PartyMember $m) => $m->user)])->filter(fn (User $u) => $u->id !== $viewer->id)->values() : collect();
        $given = $inside ? $reputation->given($party, $viewer) : [];

        return [
            'inside' => $inside,
            'invite_card' => $plugins->on('party_invite_card') ? [
                'image' => url('/party/'.$party->id.'/card.png'),
                'text' => app(InviteCard::class)->headline($party),
            ] : null,
            'pass' => $inside && $plugins->on('party_pass') && $party->isOpen(),
            'pass_url' => $inside && $party->pass_code !== null ? url('/pp/'.$party->pass_code) : null,
            'board' => $inside && $plugins->on('tactic_board') ? ['id' => $board] : null,
            'repeat' => $party->user_id === $viewer->id && $plugins->on('party_repeat') ? ['on' => $party->repeat_weekly, 'possible' => $party->starts_at !== null] : null,
            'summary' => $inside && $plugins->on('party_summary') ? [
                'post_id' => $party->summary_post_id,
                'can_post' => $party->user_id === $viewer->id && $party->summary_post_id === null && $started,
                'consent' => $party->user_id === $viewer->id ? true : (bool) $party->members->firstWhere('user_id', $viewer->id)?->summary_ok,
                'is_host' => $party->user_id === $viewer->id,
            ] : null,
            'review' => $inside && $started && $plugins->on('teammate_reputation') ? [
                'tags' => array_map(fn (string $k, string $v) => ['key' => $k, 'label' => $v], array_keys(TeammateReview::TAGS), TeammateReview::TAGS),
                'mates' => array_values($mates->map(fn (User $u) => [...$u->toCard(), 'given' => $given[$u->id] ?? []])->all()),
            ] : null,
        ];
    }

    // Паті-пас

    public function pass(Request $request, PartyPost $party, PartyExtras $extras): JsonResponse
    {
        $this->plugins->ensure('party_pass');

        return response()->json(['url' => $extras->pass($party, $this->user($request))]);
    }

    public function enter(Request $request, string $code, PartyExtras $extras): JsonResponse|RedirectResponse
    {
        $this->plugins->ensure('party_pass');
        $party = $extras->enter($code, $this->user($request));

        return $request->expectsJson() ? response()->json(['id' => $party->id, 'href' => '/party/'.$party->id]) : redirect('/party/'.$party->id.'?pass=1');
    }

    /** Картинка-запрошення — публічна, щоб месенджери показали прев’ю. */
    public function card(PartyPost $party, InviteCard $card): HttpResponse
    {
        abort_unless($this->plugins->onForSite('party_invite_card'), 404);
        $png = Cache::remember('party.card.'.$party->id.'.'.$party->updated_at->timestamp.'.'.$party->members()->count(), now()->addHour(), fn () => base64_encode($card->png($party)));

        return response((string) base64_decode($png), 200, ['Content-Type' => 'image/png', 'Cache-Control' => 'public, max-age=600']);
    }

    // Повтор, підсумок, репутація

    public function repeat(Request $request, PartyPost $party, PartyExtras $extras): JsonResponse
    {
        $this->plugins->ensure('party_repeat');
        $user = $this->user($request);
        $extras->setRepeat($party, $user, $request->validate(['on' => ['required', 'boolean']])['on']);

        return response()->json(self::extrasFor($party->refresh(), $user));
    }

    public function consent(Request $request, PartyPost $party, PartyExtras $extras): JsonResponse
    {
        $this->plugins->ensure('party_summary');
        $user = $this->user($request);
        $extras->consent($party, $user, $request->validate(['ok' => ['required', 'boolean']])['ok']);

        return response()->json(self::extrasFor($party->refresh(), $user));
    }

    public function summary(Request $request, PartyPost $party, PartyExtras $extras): JsonResponse
    {
        $this->plugins->ensure('party_summary');
        $data = $request->validate(['note' => ['nullable', 'string', 'max:300']]);
        $post = $extras->summary($party, $this->user($request), $data['note'] ?? null);

        return response()->json(['post_id' => $post->id, 'href' => '/posts/'.$post->id]);
    }

    public function review(Request $request, PartyPost $party, User $mate, Reputation $reputation): JsonResponse
    {
        $this->plugins->ensure('teammate_reputation');
        $data = $request->validate(['tags' => ['required', 'array', 'min:1', 'max:3'], 'tags.*' => [Rule::in(array_keys(TeammateReview::TAGS))]]);
        $user = $this->user($request);
        $reputation->review($party, $user, $mate, $data['tags']);

        return response()->json(self::extrasFor($party, $user));
    }

    // Тактична дошка

    public function boardStore(Request $request, Tactics $tactics, RoomBoards $rooms): JsonResponse
    {
        $this->plugins->ensure('tactic_board');
        $data = $request->validate([
            'room' => ['nullable', 'string', 'regex:/^(room|call)-\d{1,18}$/'],
            'map' => ['required_without:room', Rule::in(array_keys(Tactics::MAPS))],
            'title' => ['nullable', 'string', 'max:80'],
            'party' => ['nullable', 'integer'],
        ]);
        $user = $this->user($request);
        if (isset($data['room'])) {
            return response()->json($tactics->card($rooms->open($user, $data['room']), $user));
        }
        $party = isset($data['party']) ? PartyPost::query()->whereKey((int) $data['party'])->firstOrFail() : null;
        $board = $tactics->create($user, $data['map'], $data['title'] ?? (Tactics::MAPS[$data['map']][1] ?? 'Дошка'), $party);

        return response()->json($tactics->card($board, $user));
    }

    public function board(Request $request, TacticBoard $board, Tactics $tactics): JsonResponse|Response
    {
        $this->plugins->ensure('tactic_board');
        $user = $this->user($request);
        abort_unless($tactics->canEdit($board, $user), 403);
        // Наживо: клієнт питає ?v=<версія> — якщо нічого не змінилося, коротка відповідь.
        if ($request->expectsJson() && (int) $request->query('v', -1) === $board->version) {
            return response()->json(['version' => $board->version, 'same' => true]);
        }
        $card = $tactics->card($board, $user);

        return $request->expectsJson() ? response()->json($card) : Inertia::render('party/board', ['board' => $card, 'maps' => Tactics::maps(), 'tools' => Tactics::TOOLS]);
    }

    public function draw(Request $request, TacticBoard $board, Tactics $tactics): JsonResponse
    {
        $this->plugins->ensure('tactic_board');
        /** @var array{tool: string, color: string, points: list<array{float, float}>} $data */
        $data = $request->validate([
            'tool' => ['required', Rule::in(Tactics::TOOLS)],
            'color' => ['required', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'points' => ['required', 'array', 'min:1', 'max:200'],
            'points.*' => ['array', 'size:2'],
            'points.*.*' => ['numeric', 'between:0,1'],
        ]);
        $user = $this->user($request);

        return response()->json($tactics->card($tactics->draw($board, $user, $data), $user));
    }

    public function undo(Request $request, TacticBoard $board, Tactics $tactics): JsonResponse
    {
        $this->plugins->ensure('tactic_board');
        $user = $this->user($request);

        return response()->json($tactics->card($tactics->undo($board, $user), $user));
    }

    public function clear(Request $request, TacticBoard $board, Tactics $tactics): JsonResponse
    {
        $this->plugins->ensure('tactic_board');
        $user = $this->user($request);

        return response()->json($tactics->card($tactics->clear($board, $user), $user));
    }

    /** Своє тло: скріншот гри чи мапи. Порожній запит прибирає його. */
    public function boardImage(Request $request, TacticBoard $board, Tactics $tactics, RoomBoards $rooms): JsonResponse
    {
        $this->plugins->ensure('tactic_board');
        $user = $this->user($request);
        abort_unless($tactics->canEdit($board, $user), 403);
        $request->validate(['image' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:10240']]);

        return response()->json($tactics->card($rooms->setImage($board, $user, $request->file('image')), $user));
    }

    public function showBoardImage(Request $request, TacticBoard $board, Tactics $tactics): StreamedResponse
    {
        $user = $this->user($request);
        // Модератор бачить тло за скаргою.
        abort_unless($tactics->canEdit($board, $user) || ($user->isStaff() && UserReport::query()->where('subject_type', 'tactic_board')->where('subject_id', $board->id)->exists()), 403);
        abort_if($board->image_path === null || ! Storage::disk('local')->exists($board->image_path), 404);

        return Storage::disk('local')->response($board->image_path, null, ['Cache-Control' => 'private, max-age=86400', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function saveBoard(Request $request, TacticBoard $board, Tactics $tactics): JsonResponse
    {
        $this->plugins->ensure('tactic_board');
        $data = $request->validate(['title' => ['required', 'string', 'max:80']]);
        $user = $this->user($request);

        return response()->json($tactics->card($tactics->save($board, $user, $data['title']), $user));
    }

    public function destroyBoard(Request $request, TacticBoard $board, RoomBoards $rooms): JsonResponse
    {
        $this->plugins->ensure('tactic_board');
        abort_unless($board->user_id === $this->user($request)->id && $board->saved, 403);
        $rooms->delete($board);

        return response()->json(['ok' => true]);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
