<?php

namespace App\Http\Controllers;

use App\Models\Movie;
use App\Models\User;
use App\Services\Moderation\ContentFilter;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Живі коментарі на таймкоді: реакції спливають у наступних глядачів у ту саму секунду.
 * Позначені «спойлер» показуються розмитими, доки людина не торкнеться; вимикаються на клієнті.
 * Для фільму season = episode = 0.
 */
class LiveCommentController extends Controller
{
    /** Скільки реакцій віддаємо на серію (найновіші, далі — за часом). */
    public const LIMIT = 1500;

    public function index(Request $request, Movie $movie, int $season, int $episode): JsonResponse
    {
        app(Plugins::class)->ensure('live_comments');
        abort_unless($movie->is_published || $request->user()->isStaff(), 404);

        return response()->json(['items' => $this->items($movie, $request->user(), $season, $episode)]);
    }

    public function store(Request $request, Movie $movie, int $season, int $episode): JsonResponse
    {
        app(Plugins::class)->ensure('live_comments');
        abort_unless($movie->is_published, 404);
        $data = $request->validate([
            'at' => ['required', 'integer', 'min:0', 'max:36000'],
            'body' => ['required', 'string', 'min:1', 'max:200'],
            'spoiler' => ['sometimes', 'boolean'],
        ]);
        $id = DB::table('live_comments')->insertGetId([
            'movie_id' => $movie->id, 'user_id' => $request->user()->id, 'season' => $season, 'episode' => $episode,
            'at' => (int) $data['at'], 'body' => app(ContentFilter::class)->clean(trim($data['body'])),
            'spoiler' => (bool) ($data['spoiler'] ?? false), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return response()->json(['message' => 'Реакцію додано на цей момент.', 'id' => $id, 'items' => $this->items($movie, $request->user(), $season, $episode)]);
    }

    public function destroy(Request $request, Movie $movie, int $season, int $episode, int $comment): JsonResponse
    {
        app(Plugins::class)->ensure('live_comments');
        $row = DB::table('live_comments')->where('id', $comment)->where('movie_id', $movie->id)->first();
        abort_if($row === null, 404);
        $user = $request->user();
        abort_unless((int) $row->user_id === $user->id || $user->isStaff(), 403);
        DB::table('live_comments')->where('id', $comment)->delete();
        if ((int) $row->user_id !== $user->id) {
            Log::info('cinema: live comment removed by staff', ['comment' => $comment, 'by' => $user->id]);
        }

        return response()->json(['message' => 'Реакцію прибрано.', 'items' => $this->items($movie, $user, $season, $episode)]);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function items(Movie $movie, User $viewer, int $season, int $episode): array
    {
        $rows = DB::table('live_comments')->where('movie_id', $movie->id)->where('season', $season)->where('episode', $episode)
            ->orderByDesc('id')->limit(self::LIMIT)->get()->sortBy('at')->values();
        $users = User::query()->whereIn('id', $rows->pluck('user_id')->unique()->all())->get()->keyBy('id');
        $items = [];
        foreach ($rows as $row) {
            $author = $users->get($row->user_id);
            if ($author === null) {
                continue;
            }
            $items[] = [
                'id' => (int) $row->id,
                'at' => (int) $row->at,
                'body' => (string) $row->body,
                'spoiler' => (bool) $row->spoiler,
                'user' => $author->toCard(),
                'mine' => $author->id === $viewer->id || $viewer->isStaff(),
            ];
        }

        return $items;
    }
}
