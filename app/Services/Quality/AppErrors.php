<?php

namespace App\Services\Quality;

use Illuminate\Support\Facades\DB;

/**
 * Звіти про помилки з застосунків: прийом (з очищенням від особистих даних), зведення однакових
 * помилок у групи й позначка «виправлено» з адмінки.
 */
class AppErrors
{
    public const PLATFORMS = ['android', 'pc', 'wear'];

    public const KINDS = ['crash', 'error'];

    /** Скільки днів тримаємо групу без нових випадків. */
    public const KEEP_DAYS = 60;

    /**
     * @param  array{platform: string, app_version: string, kind: string, message: string, stack?: string|null, route?: string|null, os?: string|null, device?: string|null}  $report
     */
    public function record(array $report): void
    {
        $message = self::scrub(mb_substr(trim($report['message']), 0, 2000));
        if ($message === '') {
            return;
        }
        $stack = isset($report['stack']) ? self::scrub(mb_substr((string) $report['stack'], 0, 12000)) : null;
        $fingerprint = self::fingerprint($message, $stack);
        $key = ['fingerprint' => $fingerprint, 'platform' => $report['platform'], 'app_version' => $report['app_version']];
        $now = now();

        DB::transaction(function () use ($key, $report, $message, $stack, $now) {
            // Повернулася після тижня тиші — знову відкрита (закрите людиною й далі лишається закритим для старих версій).
            DB::table('app_errors')->where($key)->where('last_seen_at', '<', $now->copy()->subDays(7))->update(['resolved_at' => null]);
            $updated = DB::table('app_errors')->where($key)->update([
                'count' => DB::raw('count + 1'),
                'last_seen_at' => $now,
                'route' => self::short($report['route'] ?? null, 120),
            ]);
            if ($updated === 0) {
                DB::table('app_errors')->insertOrIgnore([
                    ...$key,
                    'kind' => $report['kind'],
                    'message' => mb_substr($message, 0, 500),
                    'stack' => $stack,
                    'route' => self::short($report['route'] ?? null, 120),
                    'os' => self::short($report['os'] ?? null, 60),
                    'device' => self::short($report['device'] ?? null, 80),
                    'count' => 1,
                    'first_seen_at' => $now,
                    'last_seen_at' => $now,
                ]);
            }
        });
    }

    /**
     * Групи для адмінки: одна помилка в усіх версіях — один рядок (найчастіші й свіжі вгорі).
     *
     * @return list<array<string, mixed>>
     */
    public function groups(string $status = 'open', ?string $platform = null, int $days = 30): array
    {
        $rows = DB::table('app_errors')
            ->where('last_seen_at', '>=', now()->subDays($days))
            ->when($platform, fn ($q, string $p) => $q->where('platform', $p))
            ->orderByDesc('last_seen_at')->limit(2000)->get();

        /** @var array<string, array<string, mixed>> $groups */
        $groups = [];
        foreach ($rows as $row) {
            $g = $groups[$row->fingerprint] ?? [
                'fingerprint' => $row->fingerprint, 'kind' => $row->kind, 'message' => $row->message, 'stack' => $row->stack,
                'route' => $row->route, 'os' => $row->os, 'device' => $row->device, 'platforms' => [], 'versions' => [],
                'count' => 0, 'open' => false, 'first_seen_at' => $row->first_seen_at, 'last_seen_at' => $row->last_seen_at,
            ];
            $g['count'] += (int) $row->count;
            $g['open'] = $g['open'] || $row->resolved_at === null;
            $g['platforms'][$row->platform] = true;
            $g['versions'][$row->app_version] = ($g['versions'][$row->app_version] ?? 0) + (int) $row->count;
            if ($row->first_seen_at < $g['first_seen_at']) {
                $g['first_seen_at'] = $row->first_seen_at;
            }
            if ($row->kind === 'crash') {
                $g['kind'] = 'crash';
            }
            $groups[$row->fingerprint] = $g;
        }

        $out = [];
        foreach ($groups as $g) {
            if (($status === 'open') !== $g['open']) {
                continue;
            }
            arsort($g['versions']);
            $g['platforms'] = array_keys($g['platforms']);
            $g['versions'] = array_map(fn ($v, $c) => ['version' => (string) $v, 'count' => $c], array_keys($g['versions']), $g['versions']);
            $out[] = [...$g, 'report' => self::forDeveloper($g)];
        }
        usort($out, fn (array $a, array $b) => [$b['kind'] === 'crash', $b['count']] <=> [$a['kind'] === 'crash', $a['count']]);

        return array_slice($out, 0, 200);
    }

    /** @return array{open: int, crashes: int, today: int} */
    public function summary(): array
    {
        $open = DB::table('app_errors')->whereNull('resolved_at')->where('last_seen_at', '>=', now()->subDays(30));

        return [
            'open' => (int) (clone $open)->distinct()->count('fingerprint'),
            'crashes' => (int) (clone $open)->where('kind', 'crash')->distinct()->count('fingerprint'),
            'today' => (int) DB::table('app_errors')->where('last_seen_at', '>=', now()->startOfDay())->sum('count'),
        ];
    }

    /** Позначити групу виправленою (усі версії) або повернути у відкриті. Повертає, скільки рядків змінено. */
    public function resolve(string $fingerprint, bool $resolved = true): int
    {
        return DB::table('app_errors')->where('fingerprint', $fingerprint)->update(['resolved_at' => $resolved ? now() : null]);
    }

    /**
     * Закриває групи, які вже не трапляються: тиждень тиші або найновіша версія працює в людей тиждень без цієї помилки
     * (старі телефони ще довго надсилають виправлене). У новішій версії повториться — з’явиться новий відкритий рядок.
     */
    public function closeStale(): int
    {
        $week = now()->subDays(7);
        $rows = DB::table('app_errors')->select('platform', 'app_version', DB::raw('min(first_seen_at) as seen'))->groupBy('platform', 'app_version')->get();
        $closed = 0;
        foreach (self::PLATFORMS as $platform) {
            $versions = $rows->where('platform', $platform)->all();
            usort($versions, fn (object $a, object $b) => version_compare($b->app_version, $a->app_version));
            $newest = $versions[0] ?? null;
            if ($newest === null || $newest->seen > $week->toDateTimeString()) {
                continue;
            }
            $alive = DB::table('app_errors')->where('platform', $platform)->where('app_version', $newest->app_version)->select('fingerprint');
            $closed += DB::table('app_errors')->where('platform', $platform)->whereNull('resolved_at')
                ->whereNotIn('fingerprint', DB::query()->fromSub($alive, 'alive')->select('fingerprint'))->update(['resolved_at' => now()]);
        }

        // Тиша — за всією групою: інакше рядок старої версії закрився б, а нової лишився.
        $noisy = DB::table('app_errors')->where('last_seen_at', '>=', $week)->select('fingerprint');

        return $closed + DB::table('app_errors')->whereNull('resolved_at')
            ->whereNotIn('fingerprint', DB::query()->fromSub($noisy, 'noisy')->select('fingerprint'))->update(['resolved_at' => now()]);
    }

    /** @param array<string, mixed> $g */
    private static function forDeveloper(array $g): string
    {
        return implode("\n", array_filter([
            'GameCon, '.implode(', ', $g['platforms']).' · '.implode(', ', array_map(fn (array $v) => $v['version'].' ×'.$v['count'], $g['versions'])),
            ($g['kind'] === 'crash' ? 'Падіння: ' : 'Помилка: ').$g['message'],
            implode(' · ', array_filter([$g['route'], $g['device'], $g['os'], 'востаннє: '.$g['last_seen_at']])),
            (string) $g['stack'],
        ]));
    }

    public function prune(): int
    {
        return DB::table('app_errors')->where('last_seen_at', '<', now()->subDays(self::KEEP_DAYS))->delete();
    }

    /**
     * Відбиток групи: текст без чисел і адрес + перші кадри стека з кодом GameCon.
     */
    public static function fingerprint(string $message, ?string $stack): string
    {
        $text = preg_replace(['/\d+/', '/\s+/'], ['#', ' '], mb_strtolower($message)) ?? $message;
        $frames = [];
        foreach (preg_split('/\R/', (string) $stack) ?: [] as $line) {
            if (preg_match('/(package:gamecon\/[^\s:)]+)/', $line, $m) === 1) {
                $frames[] = $m[1];
            }
            if (count($frames) >= 3) {
                break;
            }
        }

        return sha1(mb_substr($text, 0, 300).'|'.implode('|', $frames));
    }

    /** Прибирає особисте: пошту, токени, номери телефонів і параметри адрес. */
    public static function scrub(string $text): string
    {
        return preg_replace([
            '/[\w.+-]+@[\w-]+\.[\w.-]+/u',
            '/\b(Bearer\s+)?(?=[A-Za-z_\-|]*\d)[A-Za-z0-9_\-|]{32,}\b/',
            '/\+\d[\d\s()-]{8,}\d|\b\d{10,}\b/',
            '/(https?:\/\/[^\s?#]+)\?[^\s#]*/',
        ], ['[пошта]', '[токен]', '[телефон]', '$1?…'], $text) ?? $text;
    }

    private static function short(mixed $value, int $max): ?string
    {
        return is_string($value) && trim($value) !== '' ? mb_substr(trim($value), 0, $max) : null;
    }
}
