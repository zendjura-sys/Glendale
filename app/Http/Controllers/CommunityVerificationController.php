<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\Family;
use App\Services\Communities\Verification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Значок верифікації сім’ї, клану чи гільдії — окремо від створення, за заявкою власника. */
class CommunityVerificationController extends Controller
{
    public function __construct(private readonly Verification $verification) {}

    public function show(Request $request, string $type, int $id): JsonResponse
    {
        $subject = $this->subject($type, $id);
        $state = $this->verification->state($subject);
        if ($subject->owner_id !== $request->user()?->id) {
            unset($state['request'], $state['kinds']);
        }

        return response()->json([...$state, 'can_request' => $subject->owner_id === $request->user()?->id, 'plus' => (bool) $request->user()?->isPlus()]);
    }

    public function store(Request $request, string $type, int $id): JsonResponse
    {
        $subject = $this->subject($type, $id);
        /** @var array{kind: string, note?: string|null, link?: string|null} $data */
        $data = $request->validate([
            'kind' => ['required', 'string', Rule::in(array_keys(Verification::KINDS))],
            'note' => ['nullable', 'string', 'max:1000'],
            'link' => ['nullable', 'url', 'max:500'],
        ]);
        $req = $this->verification->request($request->user(), $subject, $data);

        return response()->json([
            ...$this->verification->state($subject->refresh()),
            'message' => $req->status === 'approved' ? 'Значок видано.' : 'Заявку надіслано — відповімо в сповіщеннях.',
        ]);
    }

    private function subject(string $type, int $id): Family|Clan
    {
        return match ($type) {
            'family' => Family::query()->findOrFail($id),
            'clan', 'guild' => Clan::query()->findOrFail($id),
            default => abort(404),
        };
    }
}
