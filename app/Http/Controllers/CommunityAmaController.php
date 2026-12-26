<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\CommunityAma;
use App\Models\CommunityAmaQuestion;
use App\Models\CommunityLog;
use App\Models\CommunityMember;
use App\Models\User;
use App\Notifications\AccountNotice;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * AMA в спільноті (група 15): «питайте що завгодно». Керівник оголошує AMA й гостя-відповідача;
 * учасники ставлять питання заздалегідь і голосують за найкращі; відповіді закріплюються нагорі.
 */
class CommunityAmaController extends Controller
{
    private const RECENT_DAYS = 14;

    public function index(Request $request, Community $community): JsonResponse
    {
        app(Plugins::class)->ensure('community_ama');
        $user = $request->user();
        // Гість-відповідач може й не бути учасником.
        abort_unless($this->member($user, $community) || CommunityAma::query()->where('community_id', $community->id)->where('host_id', $user->id)->exists(), 403);
        $amas = CommunityAma::query()->with('host')->where('community_id', $community->id)
            ->where(fn ($q) => $q->where('status', '!=', CommunityAma::DONE)->orWhere('updated_at', '>=', now()->subDays(self::RECENT_DAYS)))
            ->orderByRaw("CASE status WHEN 'live' THEN 0 WHEN 'open' THEN 1 ELSE 2 END")->latest('id')->limit(5)->get();
        $out = [];
        foreach ($amas as $ama) {
            $out[] = $this->state($ama, $user);
        }

        return response()->json(['amas' => $out, 'can_manage' => $this->manages($user, $community)]);
    }

    public function store(Request $request, Community $community): JsonResponse
    {
        app(Plugins::class)->ensure('community_ama');
        $user = $request->user();
        abort_unless($this->manages($user, $community), 403);
        $data = $request->validate([
            'title' => ['required', 'string', 'min:3', 'max:160'],
            'host' => ['nullable', 'string', 'max:60'],
            'starts_at' => ['nullable', 'date', 'after:now'],
        ], [], ['title' => 'тема', 'host' => 'гість', 'starts_at' => 'час']);
        $host = $user;
        if (filled($data['host'] ?? null)) {
            $host = User::query()->where('username', ltrim((string) $data['host'], '@'))->first();
            abort_if($host === null, 422, 'Не знайшли людину з таким ніком.');
        }
        abort_if(CommunityAma::query()->where('community_id', $community->id)->where('status', '!=', CommunityAma::DONE)->count() >= 3, 422, 'Уже йдуть три AMA — завершіть одну.');
        $ama = CommunityAma::query()->create([
            'community_id' => $community->id,
            'host_id' => $host->id,
            'created_by' => $user->id,
            'title' => trim($data['title']),
            'starts_at' => isset($data['starts_at']) ? UserTime::parse($data['starts_at']) : null,
            'status' => CommunityAma::OPEN,
        ]);
        CommunityLog::record($community, $user, 'ama.create', $host->id === $user->id ? null : $host, $ama->title);
        if ($host->id !== $user->id) {
            $host->notify(new AccountNotice('community_ama', $user, 'кличе вас відповідати на AMA «'.$ama->title.'»', $community->name, '/c/'.$community->slug.'?ama='.$ama->id));
        }

        return response()->json(['ama' => $this->state($ama->load('host'), $user), 'message' => 'AMA оголошено — учасники вже можуть питати.']);
    }

    /** Стан: open (збираємо питання) → live (відповідаємо) → done (архів). */
    public function status(Request $request, Community $community, CommunityAma $ama): JsonResponse
    {
        app(Plugins::class)->ensure('community_ama');
        $user = $request->user();
        abort_unless($ama->community_id === $community->id && $this->runs($user, $ama), 403);
        $data = $request->validate(['status' => ['required', 'in:open,live,done']]);
        $ama->forceFill(['status' => $data['status']])->save();
        CommunityLog::record($community, $user, 'ama.status', null, $ama->title.' → '.$data['status']);

        return response()->json(['ama' => $this->state($ama->load('host'), $user)]);
    }

    public function ask(Request $request, Community $community, CommunityAma $ama): JsonResponse
    {
        app(Plugins::class)->ensure('community_ama');
        $user = $request->user();
        abort_unless($ama->community_id === $community->id && $this->member($user, $community), 403);
        abort_if($ama->status === CommunityAma::DONE, 422, 'AMA уже завершено.');
        $data = $request->validate(['body' => ['required', 'string', 'min:3', 'max:500']], [], ['body' => 'питання']);
        abort_if(CommunityAmaQuestion::query()->where('community_ama_id', $ama->id)->where('user_id', $user->id)->count() >= 5, 422, 'Можна поставити до 5 питань.');
        $question = CommunityAmaQuestion::query()->create(['community_ama_id' => $ama->id, 'user_id' => $user->id, 'body' => trim($data['body'])]);

        return response()->json(['question' => $this->question($question->load('user'), [], $user, $ama)], 201);
    }

    /** Голос за питання; повторне натискання знімає голос. */
    public function vote(Request $request, Community $community, CommunityAma $ama, CommunityAmaQuestion $question): JsonResponse
    {
        app(Plugins::class)->ensure('community_ama');
        $user = $request->user();
        abort_unless($ama->community_id === $community->id && $question->community_ama_id === $ama->id && $this->member($user, $community), 403);
        abort_if($ama->status === CommunityAma::DONE, 422, 'AMA уже завершено.');
        $voted = DB::transaction(function () use ($question, $user) {
            $deleted = DB::table('community_ama_votes')->where('community_ama_question_id', $question->id)->where('user_id', $user->id)->delete();
            if ($deleted === 0) {
                DB::table('community_ama_votes')->insert(['community_ama_question_id' => $question->id, 'user_id' => $user->id, 'created_at' => now()]);
            }
            $question->forceFill(['votes' => DB::table('community_ama_votes')->where('community_ama_question_id', $question->id)->count()])->save();

            return $deleted === 0;
        });

        return response()->json(['votes' => $question->votes, 'voted' => $voted]);
    }

    /** Відповідь гостя чи керівника — закріплюється нагорі, автор питання отримує сповіщення. */
    public function answer(Request $request, Community $community, CommunityAma $ama, CommunityAmaQuestion $question): JsonResponse
    {
        app(Plugins::class)->ensure('community_ama');
        $user = $request->user();
        abort_unless($ama->community_id === $community->id && $question->community_ama_id === $ama->id && $this->runs($user, $ama), 403);
        $data = $request->validate(['answer' => ['required', 'string', 'min:1', 'max:4000']], [], ['answer' => 'відповідь']);
        $first = $question->answered_at === null;
        $question->forceFill(['answer' => trim($data['answer']), 'answered_at' => $question->answered_at ?? now()])->save();
        if ($ama->status === CommunityAma::OPEN) {
            $ama->forceFill(['status' => CommunityAma::LIVE])->save();
        }
        CommunityLog::record($community, $user, 'ama.answer', $question->user, mb_substr($question->body, 0, 120));
        if ($first && $question->user_id !== $user->id) {
            $question->user->notify(new AccountNotice('community_ama', $user, 'відповів на ваше питання в AMA «'.$ama->title.'»', mb_substr($question->answer ?? '', 0, 140), '/c/'.$community->slug.'?ama='.$ama->id));
        }

        return response()->json(['question' => $this->question($question->load('user'), [], $user, $ama), 'message' => 'Відповідь закріплено.']);
    }

    public function destroy(Request $request, Community $community, CommunityAma $ama, CommunityAmaQuestion $question): JsonResponse
    {
        app(Plugins::class)->ensure('community_ama');
        $user = $request->user();
        abort_unless($ama->community_id === $community->id && $question->community_ama_id === $ama->id, 404);
        $own = $question->user_id === $user->id && $question->answered_at === null;
        abort_unless($own || $this->manages($user, $community), 403);
        if (! $own) {
            CommunityLog::record($community, $user, 'ama.delete', $question->user, mb_substr($question->body, 0, 120));
        }
        $question->delete();

        return response()->json(['ok' => true]);
    }

    /**
     * Відповіді — нагорі (закріплені, новіші першими), далі питання за голосами.
     *
     * @return array<string, mixed>
     */
    private function state(CommunityAma $ama, User $viewer): array
    {
        $questions = CommunityAmaQuestion::query()->with('user')->where('community_ama_id', $ama->id)
            ->orderByRaw('answered_at IS NULL')->orderByDesc('answered_at')->orderByDesc('votes')->orderBy('id')->limit(200)->get();
        $mine = DB::table('community_ama_votes')->whereIn('community_ama_question_id', $questions->pluck('id')->all())
            ->where('user_id', $viewer->id)->pluck('community_ama_question_id')->all();
        $items = [];
        foreach ($questions as $question) {
            $items[] = $this->question($question, $mine, $viewer, $ama);
        }

        return [
            'id' => $ama->id,
            'title' => $ama->title,
            'status' => $ama->status,
            'starts_at' => $ama->starts_at?->toIso8601String(),
            'host' => $ama->host->toCard(),
            'can_answer' => $this->runs($viewer, $ama),
            'answered' => $questions->whereNotNull('answered_at')->count(),
            'questions' => $items,
        ];
    }

    /**
     * @param  list<int|string>|array<int, mixed>  $mine
     * @return array<string, mixed>
     */
    private function question(CommunityAmaQuestion $question, array $mine, User $viewer, CommunityAma $ama): array
    {
        return [
            'id' => $question->id,
            'body' => $question->body,
            'user' => $question->user->toCard(),
            'votes' => $question->votes,
            'voted' => in_array($question->id, array_map('intval', $mine), true),
            'answer' => $question->answer,
            'answered_at' => $question->answered_at?->toIso8601String(),
            'pinned' => $question->answered_at !== null,
            'can_delete' => ($question->user_id === $viewer->id && $question->answered_at === null) || $this->manages($viewer, $ama->community),
        ];
    }

    private function runs(User $user, CommunityAma $ama): bool
    {
        return $ama->host_id === $user->id || $this->manages($user, $ama->community);
    }

    private function member(?User $user, Community $community): bool
    {
        return $user !== null && ($community->membershipFor($user)?->status === CommunityMember::STATUS_ACTIVE || $user->isStaff());
    }

    private function manages(?User $user, Community $community): bool
    {
        return $user !== null && ((bool) $community->membershipFor($user)?->isManager() || $user->isStaff());
    }
}
