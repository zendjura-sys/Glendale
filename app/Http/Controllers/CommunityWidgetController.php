<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\Post;
use App\Support\EmbedCard;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Str;

/** Відкритий блок спільноти для сайту сервера: без входу і без iframe. */
class CommunityWidgetController extends Controller
{
    public function show(Community $community): JsonResponse
    {
        $this->open($community);

        $posts = Post::query()
            ->with('author')
            ->where('wall_type', $community->getMorphClass())
            ->where('wall_id', $community->id)
            ->visibleTo(null)
            ->latest('id')
            ->limit(3)
            ->get()
            ->map(fn (Post $post) => [
                'text' => $post->spoiler ? 'Спойлер' : Str::limit(trim((string) $post->body), 140),
                'author' => $post->author?->name,
                'href' => url('/posts/'.$post->id),
            ])
            ->filter(fn (array $post) => $post['text'] !== '')
            ->values();

        return response()->json([
            'kind' => 'community',
            'name' => $community->name,
            'image' => $community->avatar_url,
            'cta' => 'Спільнота на GameCon',
            'members' => $community->members_count,
            'members_label' => $community->members_count.' учасників',
            'href' => url('/c/'.$community->slug),
            'posts' => $posts,
        ])->header('Access-Control-Allow-Origin', '*')->header('Cache-Control', 'public, max-age=120');
    }

    public function script(Community $community): Response
    {
        $this->open($community);

        return EmbedCard::script(url('/widget/'.$community->slug));
    }

    private function open(Community $community): void
    {
        abort_if($community->isClosed(), 404);
    }
}
