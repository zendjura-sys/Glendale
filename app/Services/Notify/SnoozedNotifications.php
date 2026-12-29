<?php

namespace App\Services\Notify;

use App\Models\Post;
use App\Models\SnoozedNotification;
use App\Models\User;
use App\Services\Push\PushNotifier;
use App\Support\NotifyPrefs;
use App\Support\Plugins\Plugins;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** «Нагадати пізніше» для дзвіночка: рядок зникає зі списку й повертається новим у вибраний час. */
class SnoozedNotifications
{
    private const LIMIT = 100;

    public function __construct(private readonly Plugins $plugins) {}

    /** Дзвінки, тривога, терміновий збір і безпека акаунта чекати не можуть. */
    public static function allowed(string $kind): bool
    {
        return ! str_starts_with($kind, 'air_alert')
            && ! in_array($kind, ['call', 'missed_call', 'call_plan', 'family_rally', 'new_login', 'ban', 'ip_ban', 'broadcast'], true);
    }

    public function on(): bool
    {
        return $this->plugins->on('notify_snooze');
    }

    public function snooze(User $user, string $id, Carbon $at): SnoozedNotification
    {
        $row = $user->notifications()->whereKey($id)->first();
        abort_if($row === null, 404, 'Цього сповіщення вже немає у списку.');
        abort_unless(self::allowed((string) ($row->data['kind'] ?? '')), 422, 'Це сповіщення відкласти не можна.');
        if (SnoozedNotification::query()->where('user_id', $user->id)->count() >= self::LIMIT) {
            throw ValidationException::withMessages(['at' => 'Уже '.self::LIMIT.' відкладених сповіщень. Скасуйте зайві.']);
        }
        $snoozed = DB::transaction(function () use ($user, $row, $at): SnoozedNotification {
            // Два пристрої водночас: рядок забирає той, хто перший його видалив.
            abort_if($user->notifications()->whereKey($row->id)->delete() === 0, 404, 'Цього сповіщення вже немає у списку.');

            return SnoozedNotification::query()->create(['id' => $row->id, 'user_id' => $user->id, 'type' => $row->type, 'data' => $row->data, 'remind_at' => $at]);
        });
        // Зі шторки телефону — теж.
        app(PushNotifier::class)->read($user->id, NotifyGroups::tag($row->data, (string) $row->id));

        return $snoozed;
    }

    /** @return list<array<string, mixed>> найближчі першими */
    public function list(User $user): array
    {
        return array_values(SnoozedNotification::query()->where('user_id', $user->id)->orderBy('remind_at')->get()
            ->map(fn (SnoozedNotification $row) => $this->card($row))->all());
    }

    /** @return array<string, mixed> */
    public function card(SnoozedNotification $row): array
    {
        $actor = isset($row->data['actor_id']) ? User::query()->find((int) $row->data['actor_id']) : null;

        return [
            'id' => $row->id,
            'kind' => (string) ($row->data['kind'] ?? 'generic'),
            'text' => (string) ($row->data['text'] ?? ''),
            'excerpt' => $row->data['excerpt'] ?? null,
            'url' => $row->data['url'] ?? null,
            'actor' => $actor?->toCard(),
            'remind_at' => $row->remind_at->toIso8601String(),
        ];
    }

    /** «Скасувати»: сповіщення одразу знову у списку, без звуку. */
    public function cancel(User $user, string $id): void
    {
        $row = SnoozedNotification::query()->where('user_id', $user->id)->findOrFail($id);
        $this->back($user, $row);
    }

    /** Повертає ті, чий час настав. */
    public function tick(): int
    {
        $sent = 0;
        foreach (SnoozedNotification::query()->where('remind_at', '<=', now())->orderBy('remind_at')->limit(300)->with('user')->get() as $row) {
            $user = $row->user;
            $notification = $user === null ? null : $this->back($user, $row);
            if ($user === null || $notification === null) {
                continue;
            }
            $sent++;
            $kind = (string) ($notification->data['kind'] ?? '');
            // Свій час припав на тихі години — рядок у списку є, телефон мовчить.
            if (! $user->inQuietHours() && NotifyPrefs::allowsKind($user, $kind) && NotifyPrefs::enabled($user, 'push')) {
                rescue(fn () => app(PushNotifier::class)->notification($user, $notification), report: true);
            }
        }

        return $sent;
    }

    /** Знову у список новим рядком. null — його щойно забрав інший процес або запис уже видалено. */
    private function back(User $user, SnoozedNotification $row): ?DatabaseNotification
    {
        return DB::transaction(function () use ($user, $row): ?DatabaseNotification {
            if (SnoozedNotification::query()->whereKey($row->id)->delete() === 0 || $this->gone($row->data)) {
                return null;
            }

            return DatabaseNotification::query()->forceCreate([
                'id' => (string) Str::uuid(),
                'type' => $row->type,
                'notifiable_type' => $user->getMorphClass(),
                'notifiable_id' => $user->id,
                'data' => $row->data,
                'read_at' => null,
            ]);
        });
    }

    /** @param array<string, mixed> $data */
    private function gone(array $data): bool
    {
        $post = (int) ($data['post_id'] ?? (preg_match('#^/posts/(\d+)#', (string) ($data['url'] ?? ''), $m) ? $m[1] : 0));

        return $post > 0 && ! Post::query()->whereKey($post)->exists();
    }
}
