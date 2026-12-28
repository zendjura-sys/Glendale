<?php

namespace App\Services\Antispam;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Непомітна перевірка «це людина»: браузер сам розв’язує маленьку задачу, поки людина заповнює форму.
 * Людині — частки секунди й жодних картинок; тому, хто надсилає тисячі форм, — тисячі таких задач,
 * і з кожною наступною з тієї ж адреси вони важчі. Без сторонніх сервісів і без стеження.
 */
class HumanCheck
{
    /** Скільки хвилин діє задача. */
    public const MINUTES = 30;

    public const BASE_BITS = 13;

    public const MAX_BITS = 20;

    /** Нових акаунтів на сайті за 10 хвилин, після яких задачі важчають для всіх. */
    public const SURGE = 30;

    public function enabled(): bool
    {
        return (bool) config('antifraud.human_check', true);
    }

    /** @return array{task: string, bits: int} */
    public function issue(?string $ip): array
    {
        $key = 'human:issued:'.$ip;
        RateLimiter::hit($key, 600);
        $issued = RateLimiter::attempts($key);
        $bits = self::BASE_BITS + match (true) {
            $issued > 40 => 6,
            $issued > 15 => 4,
            $issued > 5 => 2,
            default => 0,
        };
        if ($this->surge()) {
            $bits += 2;
        }
        $bits = min(self::MAX_BITS, $bits);
        $body = now()->addMinutes(self::MINUTES)->getTimestamp().'.'.$bits.'.'.Str::random(20);

        return ['task' => $body.'.'.$this->sign($body), 'bits' => $bits];
    }

    /** Відповідь — задача, крапка, знайдене число. Кожна придатна один раз. */
    public function passes(?string $answer): bool
    {
        if (! is_string($answer) || ! preg_match('/^(\d{10})\.(\d{1,2})\.([A-Za-z0-9]{20})\.([a-f0-9]{64})\.(\d{1,12})$/D', $answer, $m)) {
            return false;
        }
        $body = $m[1].'.'.$m[2].'.'.$m[3];
        if (! hash_equals($this->sign($body), $m[4]) || (int) $m[1] < now()->getTimestamp()) {
            return false;
        }
        if (! self::solved($answer, (int) $m[2])) {
            return false;
        }

        return Cache::add('human:used:'.$m[3], true, self::MINUTES * 60);
    }

    public function ensure(Request $request): void
    {
        if ($this->enabled() && ! $this->passes($request->input('human'))) {
            throw ValidationException::withMessages(['email' => 'Не вдалося перевірити браузер. Оновіть сторінку й спробуйте ще раз.']);
        }
    }

    /** Новий акаунт: лічимо для всього сайту, щоб помітити наліт. Повертає true рівно тоді, коли поріг перейдено. */
    public function registered(): bool
    {
        RateLimiter::hit('human:registered', 600);

        return RateLimiter::attempts('human:registered') === self::SURGE + 1;
    }

    public function surge(): bool
    {
        return RateLimiter::attempts('human:registered') > self::SURGE;
    }

    public static function solved(string $text, int $bits): bool
    {
        $hash = hash('sha256', $text, true);
        $head = unpack('N', $hash);

        return is_array($head) && $bits > 0 && $bits <= 32 && ($head[1] >> (32 - $bits)) === 0;
    }

    private function sign(string $body): string
    {
        return hash_hmac('sha256', 'human|'.$body, (string) config('app.key'));
    }
}
