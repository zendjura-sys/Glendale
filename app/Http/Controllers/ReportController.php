<?php

namespace App\Http\Controllers;

use App\Models\MessageReport;
use App\Models\User;
use App\Models\UserReport;
use App\Services\Moderation\PeopleModeration;
use App\Services\Moderation\ReportSubjects;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Скарга на запис, коментар, фото, кліп чи спільноту — і «Мої скарги» з рішеннями. */
class ReportController extends Controller
{
    public function store(Request $request, ReportSubjects $subjects, PeopleModeration $moderation): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', Rule::in(ReportSubjects::types())],
            'id' => ['required', 'integer', 'min:1'],
            'reason' => ['required', Rule::in(array_keys(UserReport::REASONS))],
            'comment' => ['nullable', 'string', 'max:1000'],
        ]);
        $reporter = $request->user();
        [$owner, $excerpt] = $subjects->resolve((string) $data['type'], (int) $data['id'], $reporter);
        $moderation->report($reporter, $owner, $data['reason'], $data['comment'] ?? null, (string) $data['type'], (int) $data['id'], $excerpt);

        return response()->json(['message' => 'Дякуємо! Рішення з’явиться в «Моїх скаргах».'], 201);
    }

    public function index(Request $request): Response
    {
        return Inertia::render('settings/reports', ['reports' => $this->mine($request->user())]);
    }

    /** @return list<array<string, mixed>> */
    private function mine(User $user): array
    {
        $people = UserReport::query()->where('reporter_id', $user->id)->with('user')->latest('updated_at')->limit(50)->get()
            ->map(fn (UserReport $r) => $this->row('u'.$r->id, $r->subject_type, $r->subject_type === 'user' ? ($r->user->name ?? null) : $r->excerpt, UserReport::REASONS[$r->reason] ?? $r->reason, $r));
        $messages = MessageReport::query()->where('reporter_id', $user->id)->with(['message' => fn ($q) => $q->withTrashed()->with('user')])->latest('updated_at')->limit(50)->get()
            // Текст повідомлення не показуємо: його вже могли видалити як порушення.
            ->map(fn (MessageReport $r) => $this->row('m'.$r->id, 'message', $r->message?->user?->name, MessageReport::REASONS[$r->reason] ?? $r->reason, $r));

        return array_values($people->concat($messages)->sortByDesc('updated_at')->take(50)->all());
    }

    /** @return array<string, mixed> */
    private function row(string $id, string $type, ?string $title, string $reason, UserReport|MessageReport $report): array
    {
        return [
            'id' => $id,
            'type' => $type,
            'label' => ReportSubjects::LABELS[$type] ?? $type,
            'title' => $title !== null && $title !== '' ? $title : null,
            'reason' => $reason,
            'status' => $report->status,
            'result' => match (true) {
                $report->status === UserReport::PENDING => null,
                $report->status === UserReport::DISMISSED => 'Порушення не знайшли',
                in_array($report->resolution, ['delete', 'remove'], true) => 'Вміст видалено',
                default => 'Вжили заходів',
            },
            'created_at' => $report->created_at->toIso8601String(),
            'updated_at' => $report->updated_at?->toIso8601String(),
        ];
    }
}
