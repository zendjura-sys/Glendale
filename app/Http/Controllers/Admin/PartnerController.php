<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\PartnerGrant;
use App\Models\User;
use App\Services\Partners\Partners;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Адмінка → «Партнерські програми»: заявки, діючі програми, зміна програми й строку, видача напряму.
 * Кожна дія пише журнал (Partners).
 */
class PartnerController extends Controller
{
    public function __construct(private readonly Partners $partners) {}

    public function index(Request $request): Response
    {
        $status = in_array($request->query('status'), PartnerGrant::STATUSES, true) ? (string) $request->query('status') : PartnerGrant::PENDING;
        $items = PartnerGrant::query()->with(['user:id,name,username,avatar_path', 'reviewer:id,name'])
            ->where('status', $status)->latest('id')->paginate(30)->withQueryString()
            ->through(fn (PartnerGrant $g) => [
                ...Partners::card($g),
                'user' => $g->user ? ['id' => $g->user->id, 'name' => $g->user->name, 'username' => $g->user->username] : null,
                'reviewer' => $g->reviewer?->name,
            ]);

        return Inertia::render('admin/partners', [
            'status' => $status,
            'items' => $items,
            'counts' => collect(PartnerGrant::STATUSES)->mapWithKeys(fn (string $s) => [$s => PartnerGrant::query()->where('status', $s)->count()]),
            'programs' => collect(Partners::programs())->map(fn (array $p, string $key) => ['key' => $key, 'label' => $p['label'], 'hint' => $p['hint'], 'scopes' => array_map(fn (string $s) => config("partners.scopes.{$s}", $s), $p['scopes'])])->values(),
        ]);
    }

    /** Схвалити заявку або змінити діючу програму: програма, строк, коментар. */
    public function update(Request $request, PartnerGrant $grant): RedirectResponse
    {
        $data = $this->validated($request);
        $this->partners->save($grant, $request->user(), $data['program'], $this->until($data), $data['note'] ?? null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Збережено.']);

        return back();
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $this->validated($request) + $request->validate(['username' => ['required', 'string', 'max:60']]);
        $user = User::query()->where('username', ltrim(trim((string) $data['username']), '@'))->first()
            ?? throw ValidationException::withMessages(['username' => 'Людину з таким ніком не знайдено.']);
        $this->partners->grant($user, $request->user(), $data['program'], $this->until($data), $data['note'] ?? null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Програму видано.']);

        return back();
    }

    public function reject(Request $request, PartnerGrant $grant): RedirectResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'max:500']]);
        $this->partners->reject($grant, $request->user(), $data['note']);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Заявку відхилено.']);

        return back();
    }

    public function revoke(Request $request, PartnerGrant $grant): RedirectResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'max:500']]);
        $this->partners->revoke($grant, $request->user(), $data['note']);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Програму завершено.']);

        return back();
    }

    /** @return array{program: string, until?: string|null, note?: string|null} */
    private function validated(Request $request): array
    {
        /** @var array{program: string, until?: string|null, note?: string|null} */
        return $request->validate([
            'program' => ['required', 'string', Rule::in(array_keys(Partners::programs()))],
            'until' => ['nullable', 'date', 'after:today'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);
    }

    /** @param  array{until?: string|null}  $data */
    private function until(array $data): ?Carbon
    {
        return empty($data['until']) ? null : Carbon::parse($data['until'])->endOfDay();
    }
}
