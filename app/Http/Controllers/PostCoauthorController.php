<?php

namespace App\Http\Controllers;

use App\Models\Post;
use App\Models\User;
use App\Services\Feed\PostCoauthors;
use App\Services\PostPresenter;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Співавтор запису: покликати друга, погодитися, вийти. Ті самі дії — на сайті, у застосунку й на ПК. */
class PostCoauthorController extends Controller
{
    public function __construct(private readonly PostCoauthors $coauthors, private readonly PostPresenter $presenter, Plugins $plugins)
    {
        $plugins->ensure(PostCoauthors::PLUGIN);
    }

    /** Друзі, яких автор може покликати. */
    public function index(Request $request, Post $post): JsonResponse
    {
        $user = $this->user($request);
        abort_unless($post->author_id === $user->id, 403);
        $data = $request->validate(['q' => ['nullable', 'string', 'max:60']]);

        return response()->json(['friends' => $this->coauthors->candidates($user, trim((string) ($data['q'] ?? '')))->map(fn (User $u) => $u->toCard())->values()]);
    }

    public function store(Request $request, Post $post): JsonResponse
    {
        $user = $this->user($request);
        abort_unless($post->author_id === $user->id, 403);
        $data = $request->validate(['user_id' => ['required', 'integer']]);
        $this->coauthors->invite($post, $user, User::query()->whereKey((int) $data['user_id'])->firstOrFail());

        return $this->card($post, $user);
    }

    public function accept(Request $request, Post $post): JsonResponse
    {
        $user = $this->user($request);
        $this->coauthors->accept($post, $user);

        return $this->card($post, $user);
    }

    public function destroy(Request $request, Post $post): JsonResponse
    {
        $user = $this->user($request);
        $this->coauthors->remove($post, $user);
        // Запис «лише друзям» після виходу може бути вже не видно — картку віддаємо лише автору.
        if ($post->author_id !== $user->id) {
            return response()->json(['post' => null]);
        }

        return $this->card($post, $user);
    }

    private function card(Post $post, User $user): JsonResponse
    {
        return response()->json(['post' => $this->presenter->one($post->refresh(), $user)]);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
