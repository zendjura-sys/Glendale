<?php

namespace App\Services\System;

use App\Services\Cinema\CinemaException;
use App\Services\Quality\AppErrors;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Session\TokenMismatchException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

/**
 * Журнал помилок для адмінки: справжні збої (5xx), згруповані за місцем у коді.
 * Очікувані відмови (404, 403, валідація, сесія) сюди не потрапляють; запис не має права зламати відповідь.
 */
class ErrorJournal
{
    /** @var list<class-string> */
    private const IGNORED = [
        ValidationException::class,
        AuthenticationException::class,
        AuthorizationException::class,
        ModelNotFoundException::class,
        TokenMismatchException::class,
        // Плеєр балансера не відповів — це збій чужого сервісу, глядач уже бачить повідомлення.
        CinemaException::class,
    ];

    public function record(Throwable $e): void
    {
        foreach (self::IGNORED as $class) {
            if ($e instanceof $class) {
                return;
            }
        }
        if ($e instanceof HttpExceptionInterface && $e->getStatusCode() < 500) {
            return;
        }

        rescue(function () use ($e) {
            $file = Str::after($e->getFile(), base_path().DIRECTORY_SEPARATOR);
            $fingerprint = sha1($e::class.'|'.$file.'|'.$e->getLine());
            $request = app()->runningInConsole() ? null : request();
            $now = now();
            // Де сталося востаннє: одна помилка (як-от «забракло пам'яті») приходить із різних сторінок і команд.
            $where = $request ? Str::limit($request->fullUrl(), 500, '') : self::command();
            $updated = DB::table('error_logs')->where('fingerprint', $fingerprint)->update([
                'count' => DB::raw('count + 1'),
                'last_seen_at' => $now,
                'url' => $where,
                'method' => $request?->method(),
                'message' => Str::limit($e->getMessage(), 2000),
                'trace' => self::trace($e),
                'release' => (string) config('release.version'),
                // Повторилася після «вирішено» — знову відкрита.
                'resolved_at' => null,
            ]);
            if ($updated === 0) {
                $inserted = DB::table('error_logs')->insertOrIgnore([
                    'fingerprint' => $fingerprint,
                    'class' => Str::limit($e::class, 200, ''),
                    'message' => Str::limit($e->getMessage(), 2000),
                    'file' => Str::limit($file, 300, ''),
                    'line' => $e->getLine(),
                    'trace' => self::trace($e),
                    'release' => (string) config('release.version'),
                    'url' => $where,
                    'method' => $request?->method(),
                    'user_id' => $request?->user()?->id,
                    'count' => 1,
                    'first_seen_at' => $now,
                    'last_seen_at' => $now,
                ]);
                // Нова група помилок — алерт адміністраторам у Telegram.
                if ($inserted > 0) {
                    app(AdminAlerts::class)->newError($e::class, $e->getMessage(), $file, $e->getLine(), $where);
                }
            }
        }, report: false);
    }

    /** Помилка, яка тиждень не повторюється, закривається сама. Повториться — record() відкриє її знову. */
    public function closeStale(): int
    {
        return DB::table('error_logs')->whereNull('resolved_at')->where('last_seen_at', '<', now()->subDays(7))->update(['resolved_at' => now()]);
    }

    /** Текст помилки для розробника: місце, шлях і версія, без пошти, токенів, телефонів і параметрів адрес. */
    public static function forDeveloper(\stdClass $e): string
    {
        return AppErrors::scrub(implode("\n", array_filter([
            'GameCon, сайт '.($e->release ?? '').' · разів: '.$e->count.' · востаннє: '.$e->last_seen_at,
            $e->class.': '.$e->message,
            $e->file.':'.$e->line,
            trim(($e->method ?? '').' '.($e->url ?? '')),
            (string) ($e->trace ?? ''),
        ])));
    }

    /** Кадри стека: файл і рядок; наші — всі, чужі — лише перші три. Аргументів немає: там бувають паролі. */
    private static function trace(Throwable $e): string
    {
        $root = base_path().DIRECTORY_SEPARATOR;
        $lines = [];
        $foreign = 0;
        foreach ($e->getTrace() as $frame) {
            $file = Str::after((string) ($frame['file'] ?? ''), $root);
            if ($file === '' || (str_starts_with($file, 'vendor/') && ++$foreign > 3)) {
                continue;
            }
            $lines[] = $file.':'.($frame['line'] ?? 0).' '.(isset($frame['class']) ? class_basename($frame['class']).'::' : '').$frame['function'];
            if (count($lines) >= 20) {
                break;
            }
        }

        return Str::limit(implode("\n", $lines), 4000);
    }

    /** «console: cinema:sync» — лише назва команди: в аргументах можуть бути паролі. */
    private static function command(): string
    {
        $name = $_SERVER['argv'][1] ?? null;

        return is_string($name) && preg_match('/^[a-z0-9:_-]{1,80}$/i', $name) === 1 ? 'console: '.$name : 'console';
    }
}
