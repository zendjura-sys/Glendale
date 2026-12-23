<?php

namespace App\Http\Controllers;

use App\Models\GtaServer;
use App\Models\ServerBugReport;
use App\Models\ServerChronicleEntry;
use App\Models\ServerPetition;
use App\Models\ServerSeekPost;
use App\Models\User;
use App\Services\Servers\ServerCommunity;
use App\Services\Servers\ServerSeekBoard;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Спільнота сервера (петиції, баги, хроніка, оцінка адміністрації) і дошка «Шукаємо сервер / бізнес». */
class ServerCommunityController extends Controller
{
    public function __construct(private readonly ServerCommunity $community, private readonly ServerSeekBoard $seek) {}

    public function hub(Request $request, GtaServer $server): JsonResponse
    {
        abort_unless($server->status === GtaServer::STATUS_PUBLISHED, 404);

        return response()->json($this->community->hub($server, $this->user($request)));
    }

    public function petition(Request $request, GtaServer $server): JsonResponse
    {
        $data = $request->validate(['title' => ['required', 'string', 'max:120'], 'body' => ['required', 'string', 'max:1000']]);
        $p = $this->community->petition($server, $this->user($request), $data['title'], $data['body']);

        return response()->json(['id' => $p->id], 201);
    }

    public function vote(Request $request, GtaServer $server, ServerPetition $petition): JsonResponse
    {
        abort_unless($petition->gta_server_id === $server->id, 404);

        return response()->json(['voted' => $this->community->vote($petition, $this->user($request))]);
    }

    public function answer(Request $request, GtaServer $server, ServerPetition $petition): JsonResponse
    {
        abort_unless($petition->gta_server_id === $server->id, 404);
        $data = $request->validate([
            'status' => ['required', Rule::in(['accepted', 'rejected', 'answered'])],
            'answer' => ['required', 'string', 'max:2000'],
        ]);
        $petition->setRelation('server', $server);
        $this->community->answer($petition, $this->user($request), $data['status'], $data['answer']);

        return response()->json(['ok' => true]);
    }

    public function bug(Request $request, GtaServer $server): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:120'],
            'body' => ['required', 'string', 'max:1000'],
            'coords' => ['nullable', 'string', 'max:80'],
            'image' => ['nullable', 'image', 'max:6144'],
        ]);
        $b = $this->community->bug($server, $this->user($request), $data['title'], $data['body'], $data['coords'] ?? null, $request->file('image'));

        return response()->json(['id' => $b->id], 201);
    }

    public function bugStatus(Request $request, GtaServer $server, ServerBugReport $bug): JsonResponse
    {
        abort_unless($bug->gta_server_id === $server->id, 404);
        $data = $request->validate([
            'status' => ['required', Rule::in(array_keys(ServerBugReport::STATUSES))],
            'note' => ['nullable', 'string', 'max:300'],
        ]);
        $bug->setRelation('server', $server);
        $this->community->decideBug($bug, $this->user($request), $data['status'], $data['note'] ?? null);

        return response()->json(['ok' => true]);
    }

    public function chronicle(Request $request, GtaServer $server): JsonResponse
    {
        $data = $request->validate([
            'kind' => ['required', Rule::in(array_keys(ServerChronicleEntry::KINDS))],
            'title' => ['required', 'string', 'max:120'],
            'body' => ['nullable', 'string', 'max:1000'],
            'happened_on' => ['required', 'date', 'before_or_equal:today', 'after:2000-01-01'],
        ]);
        $e = $this->community->chronicleAdd($server, $this->user($request), $data['kind'], $data['title'], $data['body'] ?? null, $data['happened_on']);

        return response()->json(['id' => $e->id, 'status' => $e->status], 201);
    }

    public function chronicleDecide(Request $request, GtaServer $server, ServerChronicleEntry $entry): JsonResponse
    {
        abort_unless($entry->gta_server_id === $server->id, 404);
        $data = $request->validate(['approve' => ['required', 'boolean']]);
        $this->community->chronicleDecide($server, $entry, $this->user($request), (bool) $data['approve']);

        return response()->json(['ok' => true]);
    }

    public function rateAdmin(Request $request, GtaServer $server): JsonResponse
    {
        $data = $request->validate(['score' => ['required', 'integer', 'between:1,5'], 'comment' => ['nullable', 'string', 'max:300']]);
        $this->community->rateAdmin($server, $this->user($request), (int) $data['score'], $data['comment'] ?? null);

        return response()->json(['ok' => true]);
    }

    // ───────────── Дошка «Шукаємо» ─────────────

    public function seek(Request $request): Response
    {
        return Inertia::render('servers/seek', $this->seek->board($this->user($request), $request->string('kind')->toString() ?: null));
    }

    public function seekPost(Request $request): JsonResponse
    {
        /** @var array{owner_type: string, owner_id: int, kind: string, title: string, body: string, platform?: string|null} $data */
        $data = $request->validate([
            'owner_type' => ['required', Rule::in(['family', 'clan'])],
            'owner_id' => ['required', 'integer'],
            'kind' => ['required', Rule::in(array_keys(ServerSeekPost::KINDS))],
            'title' => ['required', 'string', 'max:120'],
            'body' => ['required', 'string', 'max:1000'],
            'platform' => ['nullable', Rule::in(array_keys(GtaServer::PLATFORMS))],
        ]);
        $data['owner_id'] = (int) $data['owner_id'];
        $post = $this->seek->post($this->user($request), $data);

        return response()->json(['id' => $post->id], 201);
    }

    public function seekReply(Request $request, ServerSeekPost $post): JsonResponse
    {
        $data = $request->validate(['server_id' => ['required', 'integer'], 'body' => ['required', 'string', 'max:500']]);
        $this->seek->reply($post, $this->user($request), (int) $data['server_id'], $data['body']);

        return response()->json(['ok' => true]);
    }

    public function seekClose(Request $request, ServerSeekPost $post): JsonResponse
    {
        $this->seek->close($post, $this->user($request));

        return response()->json(['ok' => true]);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_if($user === null, 401);

        return $user;
    }
}
