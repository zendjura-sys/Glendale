<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\ServerPartnership;
use App\Services\Servers\ServerPartnerships;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Адмінка → «Сервери-партнери»: заявки власників, рішення з причиною й журнал. Грошей тут немає. */
class ServerPartnershipController extends Controller
{
    public function __construct(private readonly ServerPartnerships $partnerships) {}

    public function index(Request $request): Response
    {
        $status = in_array($request->query('status'), ServerPartnership::STATUSES, true) ? (string) $request->query('status') : ServerPartnership::PENDING;
        $items = ServerPartnership::query()->with(['server', 'user:id,name,username'])
            ->where('status', $status)->latest('id')->paginate(30)->withQueryString()
            ->through(fn (ServerPartnership $p) => [
                'id' => $p->id,
                'status' => $p->status,
                'message' => $p->message,
                'review_note' => $p->review_note,
                'created_at' => $p->created_at->toIso8601String(),
                'history' => $p->history ?? [],
                'server' => $p->server ? [
                    ...$p->server->only(['name', 'slug', 'players_online']),
                    'icon' => $p->server->icon,
                    'verified' => $p->server->verified_at !== null,
                    'same_owner' => $p->server->owner_id === $p->user_id,
                ] : null,
                'user' => $p->user?->only(['name', 'username']),
            ]);

        return Inertia::render('admin/server-partners', [
            'status' => $status,
            'items' => $items,
            'counts' => collect(ServerPartnership::STATUSES)->mapWithKeys(fn (string $s) => [$s => ServerPartnership::query()->where('status', $s)->count()]),
        ]);
    }

    public function approve(Request $request, ServerPartnership $partnership): RedirectResponse
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:500']]);
        $this->partnerships->approve($partnership, $request->user(), $data['note'] ?? null);

        return $this->done('Сервер став партнером.');
    }

    public function reject(Request $request, ServerPartnership $partnership): RedirectResponse
    {
        $this->partnerships->reject($partnership, $request->user(), $this->reason($request));

        return $this->done('Заявку відхилено.');
    }

    public function revoke(Request $request, ServerPartnership $partnership): RedirectResponse
    {
        $this->partnerships->revoke($partnership, $request->user(), $this->reason($request));

        return $this->done('Партнерство завершено.');
    }

    private function reason(Request $request): string
    {
        return trim((string) $request->validate(['note' => ['required', 'string', 'min:3', 'max:500']], ['note.required' => 'Вкажіть причину: власник побачить її в сповіщенні.'])['note']);
    }

    private function done(string $message): RedirectResponse
    {
        Inertia::flash('toast', ['type' => 'success', 'message' => $message]);

        return back();
    }
}
