<?php

namespace App\Services\Antispam;

use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

/**
 * Підбір паролів: рахуємо лише невдалі входи — з адреси й до пошти. Кілька помилок — форма просить
 * розв’язану задачу HumanCheck, надто багато з однієї адреси — пауза. Людина, що пам’ятає пароль, цього не бачить.
 */
class LoginGuard
{
    /** Помилок з адреси за годину, після яких — пауза. Запас — на спільну мережу гуртожитку чи оператора. */
    public const MAX_PER_IP = 60;

    public function failed(?string $email, ?string $ip): void
    {
        RateLimiter::hit($this->ipKey($ip), 3600);
        if ($email !== null && $email !== '') {
            RateLimiter::hit($this->mailKey($email), 900);
        }
    }

    public function succeeded(string $email): void
    {
        RateLimiter::clear($this->mailKey($email));
    }

    public function ensureAllowed(?string $ip): void
    {
        if (RateLimiter::tooManyAttempts($this->ipKey($ip), self::MAX_PER_IP)) {
            throw ValidationException::withMessages(['email' => 'Забагато невдалих спроб із вашої мережі. Спробуйте пізніше або увійдіть через застосунок.']);
        }
    }

    public function suspicious(?string $email, ?string $ip): bool
    {
        return RateLimiter::attempts($this->ipKey($ip)) >= 3
            || ($email !== null && $email !== '' && RateLimiter::attempts($this->mailKey($email)) >= 5);
    }

    private function ipKey(?string $ip): string
    {
        return 'login-failed:ip:'.$ip;
    }

    private function mailKey(string $email): string
    {
        return 'login-failed:mail:'.hash('sha256', mb_strtolower(trim($email)));
    }
}
