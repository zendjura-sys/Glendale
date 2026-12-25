<?php

namespace App\Http\Controllers\Admin;

use App\Enums\ReportOutcome;
use App\Http\Controllers\Controller;
use App\Models\Appeal;
use App\Models\Comment;
use App\Models\Feedback;
use App\Models\ImageFlag;
use App\Models\Message;
use App\Models\MessageReport;
use App\Models\Photo;
use App\Models\PostAttachment;
use App\Models\User;
use App\Models\UserReport;
use App\Models\UserStrike;
use App\Services\Moderation\ContentFilter;
use App\Services\Moderation\MessageReports;
use App\Services\Moderation\NewcomerReview;
use App\Services\Moderation\PeopleModeration;
use App\Services\Moderation\ReporterTrust;
use App\Services\Moderation\ReportSubjects;
use App\Services\Moderation\Strikes;
use App\Services\Moderation\ToxicComments;
use App\Services\PhotoService;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

/**
 * Адмінка → Модерація: скарги на повідомлення, заглушені користувачі, налаштування автомодерації.
 */
class ModerationController extends Controller
{
    public const MUTE_HOURS = [1, 3, 6, 12, 24, 72, 168, 720];

    /** Скільки скарг можна вирішити одним запитом. */
    public const BULK_LIMIT = 100;

    public function __construct(
        private readonly MessageReports $reports,
        private readonly ContentFilter $filter,
        private readonly SiteSettings $settings,
    ) {}

    public function index(): Response
    {
        $trust = app(ReporterTrust::class)->for(array_values(array_merge(
            MessageReport::query()->where('status', MessageReport::PENDING)->pluck('reporter_id')->all(),
            UserReport::query()->where('status', UserReport::PENDING)->pluck('reporter_id')->all(),
        )));
        $pending = MessageReport::query()->where('status', MessageReport::PENDING)
            ->with(['reporter', 'message' => fn ($q) => $q->withTrashed()->with(['user', 'conversation'])])
            ->latest('id')->limit(200)->get()
            ->groupBy('message_id')
            ->map(function ($group) use ($trust) {
                /** @var MessageReport $first */
                $first = $group->first();
                $message = $first->message;

                return [
                    'id' => $first->id,
                    'count' => $group->count(),
                    'reasons' => $group->pluck('reason')->unique()->map(fn (string $r) => MessageReport::REASONS[$r] ?? $r)->values(),
                    // Безпека дітей — завжди вгорі черги.
                    'urgent' => $group->contains('reason', 'child_safety'),
                    // Оцінка ШІ (плагін «ai_moderation»): high піднімає скаргу вище.
                    'ai' => $group->pluck('ai_verdict')->filter()->first(),
                    'comments' => $group->pluck('comment')->filter()->values(),
                    'reporters' => $group->map(fn (MessageReport $r) => $r->reporter?->name)->filter()->values(),
                    // Довірений скаржник (часто скаржиться по ділу) піднімає скаргу вище.
                    'trusted' => $group->contains(fn (MessageReport $r) => $trust[$r->reporter_id]['trusted'] ?? false),
                    'created_at' => $first->created_at->toIso8601String(),
                    'message' => $message instanceof Message ? [
                        'id' => $message->id,
                        'body' => $message->body,
                        'type' => $message->type,
                        'deleted' => $message->trashed(),
                        'created_at' => $message->created_at->toIso8601String(),
                        'author' => $message->user?->toCard(),
                        'chat' => $message->conversation->title ?? ($message->conversation->family_id ? 'Чат сім’ї' : 'Особисте листування'),
                    ] : null,
                ];
            })->sortByDesc(fn (array $row) => ($row['urgent'] ? 10 : 0) + ($row['trusted'] ? 4 : 0) + (['high' => 3, 'medium' => 2, 'low' => 1][$row['ai']['severity'] ?? ''] ?? 0))->values();

        $people = UserReport::query()->where('status', UserReport::PENDING)
            ->with(['user', 'reporter'])
            ->latest('id')->limit(200)->get()
            ->groupBy('user_id')
            ->map(function ($group) use ($trust) {
                /** @var UserReport $first */
                $first = $group->first();

                return [
                    'user_id' => $first->user_id,
                    'user' => $first->user?->toCard(),
                    'items' => app(ReportSubjects::class)->cards($group),
                    'count' => $group->count(),
                    'reasons' => $group->pluck('reason')->unique()->map(fn (string $r) => UserReport::REASONS[$r] ?? $r)->values(),
                    'urgent' => $group->contains('reason', 'child_safety'),
                    // Оцінка ШІ (плагін «ai_moderation»): high піднімає скаргу вище.
                    'ai' => $group->pluck('ai_verdict')->filter()->first(),
                    'comments' => $group->pluck('comment')->filter()->values(),
                    'reporters' => $group->map(fn (UserReport $r) => $r->reporter?->name)->filter()->values(),
                    'trusted' => $group->contains(fn (UserReport $r) => $trust[$r->reporter_id]['trusted'] ?? false),
                    'strikes' => $first->user ? app(Strikes::class)->activeCount($first->user) : 0,
                    'created_at' => $first->created_at->toIso8601String(),
                ];
            })->filter(fn (array $row) => $row['user'] !== null)->sortByDesc(fn (array $row) => ($row['urgent'] ? 10 : 0) + ($row['trusted'] ? 4 : 0) + (['high' => 3, 'medium' => 2, 'low' => 1][$row['ai']['severity'] ?? ''] ?? 0))->values();

        $appeals = Appeal::query()->where('status', Appeal::PENDING)->with('user')->oldest('id')->limit(100)->get()
            ->map(fn (Appeal $a) => [
                'id' => $a->id,
                'kind' => Appeal::KINDS[$a->kind] ?? $a->kind,
                'body' => $a->body,
                'user' => $a->user?->toCard(),
                'banned' => (bool) $a->user?->isBanned(),
                'ban_reason' => $a->user?->ban_reason,
                'muted_until' => $a->user?->muted_until?->toIso8601String(),
                'strikes' => $a->user ? app(Strikes::class)->activeCount($a->user) : 0,
                'created_at' => $a->created_at->toIso8601String(),
                // Строк відповіді (SLA): прострочені — першими.
                'due_at' => $a->created_at->addHours(Appeal::SLA_HOURS)->toIso8601String(),
                'overdue' => $a->created_at->addHours(Appeal::SLA_HOURS)->isPast(),
            ])->values();

        $feedback = Feedback::query()->where('status', Feedback::NEW)->with('user')->latest('id')->limit(100)->get()
            ->map(fn (Feedback $f) => [
                'id' => $f->id,
                'kind' => Feedback::KINDS[$f->kind] ?? $f->kind,
                'body' => $f->body,
                'url' => $f->url,
                'user' => $f->user?->toCard(),
                'created_at' => $f->created_at->toIso8601String(),
            ])->values();

        $images = ImageFlag::query()->where('status', ImageFlag::PENDING)->with('user')->latest('id')->limit(60)->get()
            ->map(fn (ImageFlag $flag) => [
                'id' => $flag->id,
                'kind' => $flag->kind,
                'url' => Storage::disk('public')->url($flag->path),
                'score' => $flag->score,
                'user' => $flag->user?->toCard(),
                'href' => ($postId = match ($flag->kind) {
                    'post_image' => PostAttachment::query()->whereKey($flag->subject_id)->value('post_id'),
                    'comment_image' => Comment::query()->whereKey($flag->subject_id)->value('post_id'),
                    default => null,
                }) ? '/posts/'.$postId : null,
                'created_at' => $flag->created_at->toIso8601String(),
            ])->values();

        return Inertia::render('admin/moderation', [
            'queue' => self::queue($pending, $people, $appeals, $images),
            'newcomers' => app(Plugins::class)->on('newcomer_review') ? app(NewcomerReview::class)->queue() : [],
            'reporters' => app(Plugins::class)->on('trusted_reporters') ? app(ReporterTrust::class)->leaders() : [],
            'images' => $images,
            'reports' => $pending,
            'feedback' => $feedback,
            'people' => $people,
            'appeals' => $appeals,
            'muted' => User::query()->where('muted_until', '>', now())->orderBy('muted_until')->limit(100)->get()
                ->map(fn (User $u) => [...$u->toCard(), 'muted_until' => $u->muted_until?->toIso8601String(), 'mute_reason' => $u->mute_reason])->values(),
            'settings' => $this->filter->config(),
            'mute_hours' => self::MUTE_HOURS,
            'bulk_limit' => self::BULK_LIMIT,
            'stats' => [
                'pending' => MessageReport::query()->where('status', MessageReport::PENDING)->distinct('message_id')->count('message_id'),
                'people' => $people->count(),
                'appeals' => $appeals->count(),
                'appeals_overdue' => $appeals->where('overdue', true)->count(),
                'feedback' => $feedback->count(),
                'resolved_week' => MessageReport::query()->where('status', '!=', MessageReport::PENDING)->where('updated_at', '>=', now()->subWeek())->count(),
            ],
        ]);
    }

    /**
     * Спільна черга з пріоритетом: безпека дітей, ШІ «серйозно», довірені скаржники, кількість скарг,
     * прострочені апеляції й час очікування. Найважливіше — зверху, щоб модератор брав по порядку.
     *
     * @param  iterable<int, array<string, mixed>>  $reports
     * @param  iterable<int, array<string, mixed>>  $people
     * @param  iterable<int, array<string, mixed>>  $appeals
     * @param  iterable<int, array<string, mixed>>  $images
     * @return list<array{kind: string, id: int, title: string, reason: string, score: int, level: string, created_at: string}>
     */
    public static function queue(iterable $reports, iterable $people, iterable $appeals, iterable $images): array
    {
        $age = fn (mixed $iso): int => min(24, (int) floor((time() - (int) strtotime((string) $iso)) / 3600));
        $ai = fn (mixed $verdict): int => ['high' => 30, 'medium' => 15, 'low' => 5][is_array($verdict) ? ($verdict['severity'] ?? '') : ''] ?? 0;
        $items = [];
        foreach ($reports as $r) {
            $items[] = [
                'kind' => 'report',
                'id' => (int) $r['id'],
                'title' => (string) ($r['message']['author']['name'] ?? 'Повідомлення'),
                'reason' => implode(', ', $r['reasons']->all()),
                'score' => ($r['urgent'] ? 100 : 0) + $ai($r['ai']) + ($r['trusted'] ? 20 : 0) + min(25, (int) $r['count'] * 5) + $age($r['created_at']),
                'created_at' => (string) $r['created_at'],
            ];
        }
        foreach ($people as $p) {
            $items[] = [
                'kind' => 'person',
                'id' => (int) $p['user_id'],
                'title' => (string) ($p['user']['name'] ?? ''),
                'reason' => implode(', ', $p['reasons']->all()),
                'score' => ($p['urgent'] ? 100 : 0) + $ai($p['ai']) + ($p['trusted'] ? 20 : 0) + min(25, (int) $p['count'] * 5) + min(15, (int) $p['strikes'] * 5) + $age($p['created_at']),
                'created_at' => (string) $p['created_at'],
            ];
        }
        foreach ($appeals as $a) {
            $items[] = [
                'kind' => 'appeal',
                'id' => (int) $a['id'],
                'title' => (string) ($a['user']['name'] ?? ''),
                'reason' => (string) $a['kind'],
                'score' => ($a['overdue'] ? 40 : 10) + $age($a['created_at']),
                'created_at' => (string) $a['created_at'],
            ];
        }
        foreach ($images as $i) {
            $items[] = [
                'kind' => 'image',
                'id' => (int) $i['id'],
                'title' => (string) ($i['user']['name'] ?? ''),
                'reason' => 'Зображення',
                'score' => (int) round(((float) $i['score']) * 40) + $age($i['created_at']),
                'created_at' => (string) $i['created_at'],
            ];
        }
        usort($items, fn (array $a, array $b) => $b['score'] <=> $a['score']);

        return array_map(fn (array $item) => [
            ...$item,
            'level' => match (true) {
                $item['score'] >= 100 => 'critical',
                $item['score'] >= 40 => 'high',
                $item['score'] >= 20 => 'medium',
                default => 'low',
            },
        ], array_slice($items, 0, 40));
    }

    public function resolve(Request $request, MessageReport $report): RedirectResponse
    {
        $data = $request->validate([
            'action' => ['required', Rule::in(['delete', 'mute', 'dismiss'])],
            'hours' => ['nullable', 'required_if:action,mute', 'integer', Rule::in(self::MUTE_HOURS)],
            'reason' => ['nullable', 'string', 'max:200'],
        ]);
        $user = $request->user();
        abort_unless($user instanceof User, 401);
        $outcome = $this->reports->resolve($report, $user, (string) $data['action'], isset($data['hours']) ? (int) $data['hours'] : null, $data['reason'] ?? null);
        if ($outcome === ReportOutcome::Already) {
            return $this->alreadyDecided();
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => match ($data['action']) {
            'delete' => 'Повідомлення видалено.',
            'mute' => 'Повідомлення видалено, автора заглушено.',
            default => 'Скаргу відхилено.',
        }]);

        return back();
    }

    public function resolvePerson(Request $request, User $user, PeopleModeration $moderation): RedirectResponse
    {
        $data = $request->validate([
            'action' => ['required', Rule::in(['remove', 'ban', 'mute', 'strike', 'dismiss'])],
            'hours' => ['nullable', 'required_if:action,mute', 'integer', Rule::in(self::MUTE_HOURS)],
            'reason' => ['nullable', 'string', 'max:200'],
            // Рішення з черги скарг: якщо їх уже розглянули, вдруге не карати.
            'pending' => ['nullable', 'boolean'],
        ]);
        $moderator = $request->user();
        abort_unless($moderator instanceof User, 401);
        $outcome = $moderation->resolve($user, $moderator, (string) $data['action'], isset($data['hours']) ? (int) $data['hours'] : null, $data['reason'] ?? null, (bool) ($data['pending'] ?? false));
        if ($outcome === ReportOutcome::Already) {
            return $this->alreadyDecided();
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => match ($data['action']) {
            'ban' => "{$user->name} заблоковано.",
            'mute' => "{$user->name} не зможе писати до кінця терміну.",
            'remove' => 'Вміст видалено, автор отримує страйк.',
            'strike' => "{$user->name} отримує страйк.",
            default => 'Скарги відхилено.',
        }]);

        return back();
    }

    /**
     * Одне рішення для кількох вибраних скарг: той самий код, що й для однієї, по черзі.
     * Відповідь каже, скільки вирішено, скільки вже було розглянуто й скільки пропущено через безпеку дітей.
     */
    public function bulk(Request $request, PeopleModeration $moderation): RedirectResponse
    {
        $type = $request->validate(['type' => ['required', Rule::in(['reports', 'people'])]])['type'];
        $data = $request->validate([
            'action' => ['required', Rule::in($type === 'reports' ? ['delete', 'mute', 'dismiss'] : ['remove', 'ban', 'mute', 'strike', 'dismiss'])],
            'ids' => ['required', 'array', 'min:1', 'max:'.self::BULK_LIMIT],
            'ids.*' => ['integer', 'min:1', 'distinct'],
            'hours' => ['nullable', 'required_if:action,mute', 'integer', Rule::in(self::MUTE_HOURS)],
            'reason' => ['nullable', 'string', 'max:200'],
        ]);
        $moderator = $request->user();
        abort_unless($moderator instanceof User, 401);
        $action = (string) $data['action'];
        $hours = isset($data['hours']) ? (int) $data['hours'] : null;
        $reason = $data['reason'] ?? null;
        $ids = array_map(intval(...), $data['ids']);
        $found = ($type === 'reports' ? MessageReport::query() : User::query())->whereKey($ids)->get()->keyBy('id');

        $counts = ['done' => 0, 'already' => 0, 'protected' => 0, 'failed' => 0];
        foreach ($ids as $id) {
            $item = $found->get($id);
            try {
                $outcome = match (true) {
                    $item instanceof MessageReport => $this->reports->resolve($item, $moderator, $action, $hours, $reason, bulk: true),
                    $item instanceof User => $moderation->resolve($item, $moderator, $action, $hours, $reason ?? $this->reasons($item), requirePending: true, bulk: true),
                    default => ReportOutcome::Already,
                };
                $counts[$outcome->value]++;
            } catch (Throwable $e) {
                // Збій на одній скарзі не зупиняє решту; вона лишається в черзі.
                report($e);
                $counts['failed']++;
            }
        }
        Log::info('admin: bulk report decision', ['type' => $type, 'action' => $action, 'by' => $moderator->id, ...$counts]);

        $parts = ['Вирішено: '.$counts['done']];
        if ($counts['protected'] > 0) {
            $parts[] = 'пропущено через безпеку дітей: '.$counts['protected'].' (розгляньте кожну окремо)';
        }
        if ($counts['already'] > 0) {
            $parts[] = 'уже розглянуто раніше: '.$counts['already'];
        }
        if ($counts['failed'] > 0) {
            $parts[] = 'не вдалося: '.$counts['failed'];
        }
        Inertia::flash('toast', [
            'type' => $counts['done'] === count($ids) ? 'success' : 'warning',
            'message' => implode(', ', $parts).'.',
        ]);

        return back();
    }

    /** Причини відкритих скарг на людину — пояснення за замовчуванням, як у картці однієї скарги. */
    private function reasons(User $user): string
    {
        return UserReport::query()->where('user_id', $user->id)->where('status', UserReport::PENDING)->pluck('reason')->unique()
            ->map(fn (string $r) => UserReport::REASONS[$r] ?? $r)->implode(', ');
    }

    private function alreadyDecided(): RedirectResponse
    {
        Inertia::flash('toast', ['type' => 'info', 'message' => 'Цю скаргу вже розглянуто.']);

        return back();
    }

    public function answerAppeal(Request $request, Appeal $appeal, PeopleModeration $moderation): RedirectResponse
    {
        $data = $request->validate([
            'accept' => ['required', 'boolean'],
            'reply' => ['nullable', 'string', 'max:1000'],
        ]);
        $moderator = $request->user();
        abort_unless($moderator instanceof User, 401);
        abort_if($appeal->status !== Appeal::PENDING, 422, 'Оскарження вже розглянуто.');
        $moderation->answer($appeal, $moderator, (bool) $data['accept'], $data['reply'] ?? null);
        Inertia::flash('toast', ['type' => 'success', 'message' => $data['accept'] ? 'Оскарження прийнято.' : 'Оскарження відхилено.']);

        return back();
    }

    public function resolveImage(Request $request, ImageFlag $flag): RedirectResponse
    {
        $data = $request->validate(['action' => ['required', Rule::in(['keep', 'remove'])]]);
        if ($data['action'] === 'remove') {
            if ($flag->kind === 'photo' && ($photo = Photo::query()->find($flag->subject_id))) {
                app(PhotoService::class)->delete($photo);
            } elseif ($flag->kind === 'post_image' && ($attachment = PostAttachment::query()->find($flag->subject_id))) {
                $attachment->delete();
            } elseif ($flag->kind === 'comment_image') {
                Comment::query()->whereKey($flag->subject_id)->update(['image_path' => null]);
            }
            Storage::disk('public')->delete($flag->path);
        } elseif ($flag->kind === 'comment_image' && ($comment = Comment::query()->find($flag->subject_id)) && $request->user() instanceof User) {
            app(ToxicComments::class)->restore($comment, $request->user());
        }
        $flag->update(['status' => $data['action'] === 'remove' ? ImageFlag::REMOVED : ImageFlag::KEPT]);
        Log::info('admin: image flag resolved', ['flag' => $flag->id, 'action' => $data['action'], 'user' => $flag->user_id, 'by' => $request->user()?->id]);
        Inertia::flash('toast', ['type' => 'success', 'message' => $data['action'] === 'remove' ? 'Фото видалено.' : 'Фото залишено з розмиттям.']);

        return back();
    }

    public function readFeedback(Request $request, Feedback $feedback): RedirectResponse
    {
        $feedback->update(['status' => Feedback::READ]);
        Log::info('admin: feedback read', ['feedback' => $feedback->id, 'by' => $request->user()?->id]);

        return back();
    }

    public function unmute(Request $request, User $user): RedirectResponse
    {
        $this->reports->unmute($user);
        Log::info('admin: user unmuted', ['user' => $user->id, 'by' => $request->user()?->id]);
        Inertia::flash('toast', ['type' => 'success', 'message' => "{$user->name} знову може писати."]);

        return back();
    }

    public function settings(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'profanity' => ['required', Rule::in(['mask', 'block', 'off'])],
            'extra_words' => ['nullable', 'string', 'max:2000'],
            'flood_limit' => ['required', 'integer', 'min:0', 'max:200'],
            'repeat_limit' => ['required', 'integer', 'min:0', 'max:50'],
            'new_account_link_hours' => ['required', 'integer', 'min:0', 'max:720'],
            'toxic' => ['required', Rule::in(['off', 'soft', 'strict'])],
        ]);
        $words = array_values(array_unique(array_filter(array_map(fn ($w) => mb_strtolower(trim($w)), preg_split('/[\n,]+/', (string) ($data['extra_words'] ?? '')) ?: []))));
        $this->settings->put(['moderation' => [
            'profanity' => $data['profanity'],
            'extra_words' => array_slice($words, 0, 200),
            'flood_limit' => (int) $data['flood_limit'],
            'repeat_limit' => (int) $data['repeat_limit'],
            'new_account_link_hours' => (int) $data['new_account_link_hours'],
            'toxic' => $data['toxic'],
        ]]);
        Log::info('admin: moderation settings', ['admin' => $request->user()->id, 'toxic' => $data['toxic'], 'profanity' => $data['profanity']]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Налаштування автомодерації збережено.']);

        return back();
    }

    /** Довіра до скаржника: true/false — вручну, null — автоматично за точністю скарг. */
    public function trust(Request $request, User $user): RedirectResponse
    {
        $data = $request->validate(['trusted' => ['nullable', 'boolean']]);
        $user->mergePref(['trusted_reporter' => $data['trusted'] ?? null]);
        Log::info('admin: reporter trust', ['user' => $user->id, 'trusted' => $data['trusted'] ?? null, 'by' => $request->user()?->id]);

        return back();
    }

    public function revokeStrike(Request $request, UserStrike $strike): RedirectResponse
    {
        $moderator = $request->user();
        abort_unless($moderator instanceof User, 401);
        app(Strikes::class)->revoke($strike, $moderator);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Страйк знято.']);

        return back();
    }

    /** Новачка переглянуто — з черги прибираємо. */
    public function reviewed(Request $request, User $user): RedirectResponse
    {
        app(NewcomerReview::class)->markReviewed($user, $request->user());

        return back();
    }
}
