<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Clan;
use App\Models\CommunityVerification;
use App\Models\Family;
use App\Services\Communities\Verification;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Черга заявок на значок верифікації спільнот. Кожне рішення пишеться в журнал. */
class CommunityVerificationController extends Controller
{
    public function __construct(private readonly Verification $verification) {}

    public function index(Request $request): Response
    {
        $status = in_array($request->query('status'), ['pending', 'approved', 'rejected', 'revoked'], true) ? (string) $request->query('status') : 'pending';
        $items = CommunityVerification::query()->with('user')->where('status', $status)->latest('id')->paginate(30)->withQueryString();

        return Inertia::render('admin/community-verifications', [
            'status' => $status,
            'items' => $items->through(function (CommunityVerification $r) {
                $subject = $this->verification->subject($r);

                return [
                    ...Verification::card($r),
                    'user' => $r->user?->only(['id', 'name', 'username']),
                    'subject' => $subject ? [
                        'type' => Verification::type($subject),
                        'id' => $subject->id,
                        'name' => $subject->name,
                        'tag' => $subject->tag,
                        'url' => ($subject instanceof Family ? '/families/' : '/clans/').$subject->slug,
                        'verified' => Verification::isVerified($subject),
                    ] : null,
                ];
            }),
            'counts' => CommunityVerification::query()->selectRaw('status, count(*) as c')->groupBy('status')->pluck('c', 'status'),
        ]);
    }

    public function approve(Request $request, CommunityVerification $verification): RedirectResponse
    {
        abort_unless($verification->status === CommunityVerification::STATUS_PENDING, 422, 'Заявку вже розглянуто.');
        $this->verification->approve($verification, $request->user(), $request->string('note')->limit(500)->toString() ?: null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Значок видано.']);

        return back();
    }

    public function reject(Request $request, CommunityVerification $verification): RedirectResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'max:500']]);
        abort_unless($verification->status === CommunityVerification::STATUS_PENDING, 422, 'Заявку вже розглянуто.');
        $this->verification->reject($verification, $request->user(), $data['note']);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Заявку відхилено.']);

        return back();
    }

    public function revoke(Request $request, string $type, int $id): RedirectResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'max:500']]);
        $subject = $type === 'family' ? Family::query()->findOrFail($id) : Clan::query()->findOrFail($id);
        $this->verification->revoke($subject, $request->user(), $data['note']);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Значок знято.']);

        return back();
    }
}
