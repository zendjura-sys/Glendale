<?php

namespace App\Services\Auth;

use App\Models\AccessRecovery;
use App\Models\LoginEvent;
use App\Models\SupportTicket;
use App\Models\User;
use App\Notifications\AccessRecoveryNotice;
use App\Notifications\AccountNotice;
use App\Services\Support\SupportDesk;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\ValidationException;

/**
 * Останній спосіб повернути акаунт — через підтримку. Рішення ухвалює адміністратор, але й після нього
 * минає 72 години: власник отримує лист і сповіщення та може все скасувати. Якщо власник тим часом
 * увійшов сам, запит скасовується без його участі.
 */
class AccessRecoveries
{
    public const WAIT_HOURS = 72;

    public const LINK_DAYS = 3;

    public function __construct(private readonly SupportDesk $desk) {}

    /** Відповідь людині однакова завжди: чи є такий акаунт, не розкриваємо. */
    public function ask(string $login, string $email, string $story): void
    {
        $user = self::find($login);
        if ($user === null || $user->isBanned() || $user->isStaff()) {
            // Акаунти персоналу так не повертаємо: надто велика ціна помилки.
            Log::info('security: access recovery ignored', ['known' => $user !== null]);

            return;
        }
        if (AccessRecovery::query()->where('user_id', $user->id)
            ->where(fn ($q) => $q->whereIn('status', AccessRecovery::OPEN)->orWhere('created_at', '>=', now()->subDay()))->exists()) {
            return;
        }
        $ticket = $this->desk->openForGuest($user, 'Повернення доступу до акаунта', $story);
        $request = AccessRecovery::query()->create(['user_id' => $user->id, 'ticket_id' => $ticket->id, 'contact_email' => mb_strtolower($email)]);
        $this->warnOwner($request);
        Log::info('security: access recovery asked', ['user' => $user->id, 'request' => $request->id]);
    }

    public function approve(AccessRecovery $request, User $admin): void
    {
        $this->ensurePending($request);
        $at = now()->addHours(self::WAIT_HOURS);
        $request->update(['status' => AccessRecovery::APPROVED, 'decided_by' => $admin->id, 'release_at' => $at]);
        $this->warnOwner($request);
        $this->mail($request, new AccessRecoveryNotice('approved', url('/'), $at->timezone('Europe/Kyiv')->format('d.m.Y о H:i')));
        Log::info('admin: access recovery approved', ['request' => $request->id, 'user' => $request->user_id, 'by' => $admin->id]);
    }

    public function reject(AccessRecovery $request, User $admin): void
    {
        $this->ensurePending($request);
        $request->update(['status' => AccessRecovery::REJECTED, 'decided_by' => $admin->id]);
        $this->close($request);
        $this->mail($request, new AccessRecoveryNotice('rejected', url('/account-recovery')));
        Log::info('admin: access recovery rejected', ['request' => $request->id, 'user' => $request->user_id, 'by' => $admin->id]);
    }

    /** «Це не я» — з листа чи сповіщення. */
    public function cancel(AccessRecovery $request, string $by = 'owner'): void
    {
        if (! in_array($request->status, AccessRecovery::OPEN, true)) {
            return;
        }
        $request->update(['status' => AccessRecovery::CANCELLED]);
        $this->close($request);
        Log::warning('security: access recovery cancelled', ['request' => $request->id, 'user' => $request->user_id, 'by' => $by]);
    }

    /** Щогодини: кому вже можна надіслати посилання. */
    public function release(): int
    {
        $sent = 0;
        AccessRecovery::query()->with('user')->where('status', AccessRecovery::APPROVED)->where('release_at', '<=', now())
            ->each(function (AccessRecovery $request) use (&$sent) {
                if ($this->ownerActive($request)) {
                    $this->cancel($request, 'owner_login');

                    return;
                }
                $request->update(['status' => AccessRecovery::SENT]);
                $this->mail($request, new AccessRecoveryNotice('link', URL::temporarySignedRoute('recovery.support.open', now()->addDays(self::LINK_DAYS), ['recovery' => $request->id])));
                Log::info('security: access recovery link sent', ['request' => $request->id, 'user' => $request->user_id]);
                $sent++;
            });

        return $sent;
    }

    /** Посилання з листа: щоразу свіжий ключ, доки пароль не змінено. */
    public function resetUrl(AccessRecovery $request): ?string
    {
        if ($request->status !== AccessRecovery::SENT || $this->ownerActive($request)) {
            return null;
        }
        $user = $request->user;

        return url('/reset-password/'.Password::broker()->createToken($user).'?email='.urlencode((string) $user->email));
    }

    public function completed(User $user): void
    {
        AccessRecovery::query()->where('user_id', $user->id)->where('status', AccessRecovery::SENT)->get()
            ->each(function (AccessRecovery $request) {
                $request->update(['status' => AccessRecovery::DONE]);
                $this->close($request);
            });
    }

    /** @return array<string, mixed>|null */
    public function forTicket(SupportTicket $ticket): ?array
    {
        $request = AccessRecovery::query()->where('ticket_id', $ticket->id)->first();
        if ($request === null) {
            return null;
        }

        return [
            'id' => $request->id,
            'status' => $request->status,
            'contact_email' => $request->contact_email,
            'release_at' => $request->release_at?->toIso8601String(),
            'last_login' => LoginEvent::query()->where('user_id', $request->user_id)->where('success', true)->max('created_at'),
        ];
    }

    public static function find(string $login): ?User
    {
        $login = ltrim(mb_strtolower(trim($login)), '@');

        return $login === '' ? null : User::query()->where('email', $login)->orWhere('username', $login)->first();
    }

    private function ownerActive(AccessRecovery $request): bool
    {
        return LoginEvent::query()->where('user_id', $request->user_id)->where('success', true)
            ->where('created_at', '>', $request->created_at)->exists()
            || $request->user->last_seen_at?->gt($request->created_at) === true;
    }

    private function warnOwner(AccessRecovery $request): void
    {
        $user = $request->user;
        $cancel = URL::temporarySignedRoute('recovery.support.cancel', now()->addDays(14), ['recovery' => $request->id]);
        if ($user->email !== null) {
            $user->notify(new AccessRecoveryNotice('owner', $cancel));
        }
        $user->notify(new AccountNotice('recovery_started', null, 'Хтось просить доступ до вашого акаунта',
            'Якщо це не ви — відкрийте сповіщення й скасуйте запит.', (string) parse_url($cancel, PHP_URL_PATH).'?'.parse_url($cancel, PHP_URL_QUERY)));
    }

    private function mail(AccessRecovery $request, AccessRecoveryNotice $notice): void
    {
        Notification::route('mail', $request->contact_email)->notify($notice);
    }

    private function close(AccessRecovery $request): void
    {
        SupportTicket::query()->whereKey($request->ticket_id)->update(['status' => 'closed', 'closed_at' => now()]);
    }

    private function ensurePending(AccessRecovery $request): void
    {
        if ($request->status !== AccessRecovery::PENDING) {
            throw ValidationException::withMessages(['status' => 'Рішення за цим запитом уже ухвалено.']);
        }
    }
}
