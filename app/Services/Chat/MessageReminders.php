<?php

namespace App\Services\Chat;

use App\Models\Message;
use App\Models\MessageReminder;
use App\Models\User;
use App\Notifications\MessageReminderNotice;
use App\Services\MessengerPresenter;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Особисті нагадування про повідомлення чату. */
class MessageReminders
{
    public const PRESETS = ['hour', 'evening', 'tomorrow'];

    private const LIMIT = 100;

    public function __construct(private readonly MessengerPresenter $presenter) {}

    /** Повторне нагадування про те саме повідомлення змінює час. */
    public function set(User $user, Message $message, ?string $preset, ?string $at): MessageReminder
    {
        $time = $preset !== null ? $this->preset($user, $preset) : UserTime::parse((string) $at);
        if ($time->lessThan(now()->addSeconds(30)) || $time->greaterThan(now()->addYear())) {
            throw ValidationException::withMessages(['at' => 'Виберіть час від хвилини до року наперед.']);
        }
        $reminder = MessageReminder::query()->firstOrNew(['user_id' => $user->id, 'message_id' => $message->id]);
        if (! $reminder->exists && MessageReminder::query()->where('user_id', $user->id)->count() >= self::LIMIT) {
            throw ValidationException::withMessages(['at' => 'Уже '.self::LIMIT.' нагадувань. Скасуйте зайві.']);
        }
        $reminder->fill(['remind_at' => $time])->save();

        return $reminder;
    }

    /** Готові варіанти — за годинником людини й не в її тихі години. Точний час, вибраний самою людиною, не рухаємо. */
    private function preset(User $user, string $preset): Carbon
    {
        $now = now(UserTime::zone($user));
        $time = match ($preset) {
            'evening' => $now->copy()->setTime(19, 0),
            'tomorrow' => $now->copy()->addDay()->setTime(9, 0),
            default => $now->copy()->addHour(),
        };
        if ($time->lessThan($now->copy()->addMinutes(10))) {
            $time = $time->copy()->addDay();
        }
        if ($user->inQuietHours($time)) {
            $end = $time->copy()->setTimeFromTimeString((string) $user->pref('quiet_to', '08:00'));
            $end = $end->lessThanOrEqualTo($time) ? $end->addDay() : $end;
            // Тиша цілодобово — лишаємо вибраний час.
            $time = $user->inQuietHours($end) ? $time : $end;
        }

        return Carbon::instance($time->utc());
    }

    /**
     * Мої нагадування, найближчі першими. Текст видаленого чи зниклого повідомлення не показуємо.
     *
     * @return list<array<string, mixed>>
     */
    public function list(User $user): array
    {
        $rows = MessageReminder::query()->where('user_id', $user->id)->orderBy('remind_at')
            ->with(['message.user', 'message.attachments', 'message.conversation'])->get();

        return array_values($rows->map(fn (MessageReminder $row) => $this->card($user, $row))->all());
    }

    /** @return array<string, mixed> */
    public function card(User $user, MessageReminder $row): array
    {
        $message = $this->visible($user, $row->message) ? $row->message : null;

        return [
            'id' => $row->id,
            'message_id' => $row->message_id,
            'conversation_id' => $message?->conversation_id,
            'remind_at' => $row->remind_at->toIso8601String(),
            'author' => $message?->user?->first_name,
            'preview' => $message === null ? null : Str::limit($this->presenter->preview($message), 120),
            'url' => $message === null ? null : $this->url($message),
        ];
    }

    /** Надсилає ті, чий час настав. */
    public function tick(): int
    {
        if (! app(Plugins::class)->on('message_reminders')) {
            return 0;
        }
        $sent = 0;
        $due = MessageReminder::query()->where('remind_at', '<=', now())->orderBy('remind_at')->limit(300)
            ->with(['user', 'message.user', 'message.attachments', 'message.conversation'])->get();
        foreach ($due as $row) {
            // Спершу видаляємо: два процеси не надішлють те саме двічі.
            if (MessageReminder::query()->whereKey($row->id)->where('remind_at', $row->remind_at)->delete() === 0) {
                continue;
            }
            $message = $row->message;
            if ($row->user === null || $message === null || $message->conversation?->participantFor($row->user) === null) {
                continue;
            }
            $row->user->notify($this->notice($row->user, $message));
            $sent++;
        }

        return $sent;
    }

    private function notice(User $user, Message $message): MessageReminderNotice
    {
        if (! $this->visible($user, $message)) {
            return new MessageReminderNotice('Ви просили нагадати про повідомлення, але його вже немає.', '/messages/'.$message->conversation_id);
        }
        $from = $message->user_id === $user->id ? 'ваше повідомлення' : 'повідомлення від '.($message->user->first_name ?? 'учасника');
        // Зникне само — тексту не лишаємо й у сповіщенні.
        $text = $message->expires_at !== null ? "Нагадування: {$from}" : "Нагадування: {$from} — ".Str::limit($this->presenter->preview($message), 120);

        return new MessageReminderNotice($text, $this->url($message));
    }

    private function url(Message $message): string
    {
        return "/messages/{$message->conversation_id}?m={$message->id}";
    }

    private function visible(User $user, ?Message $message): bool
    {
        return $message !== null && ! $message->trashed()
            && ($message->expires_at === null || $message->expires_at->isFuture())
            && $message->conversation?->participantFor($user) !== null;
    }
}
