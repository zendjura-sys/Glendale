<?php

namespace App\Services\Analytics;

use App\Models\User;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Що люди справді відкривають (T5): скільки людей за день зайшли в розділ чи скористалися функцією.
 * У базі — лише день, назва функції й два числа. Хто саме, не зберігаємо: повтори за день відсікає
 * ключ у кеші — відбиток, що змінюється щодня й зникає за добу. Нічого не вимикає: рішення — за людиною.
 */
class FeatureUses
{
    public const MODULE = 'module';

    public const PLUGIN = 'plugin';

    public const DAYS = 30;

    public const KEEP_DAYS = 120;

    /** Застосунок каже, який розділ відкрито на екрані (перша частина адреси, без номерів і назв). */
    public const SCREEN = 'X-Screen';

    /** Менше такої частки відвідувань — «майже не користуються». */
    public const RARE_PERCENT = 1.0;

    /** Раніше за два тижні збору й сотні відвідувань висновок випадковий. */
    public const ENOUGH_DAYS = 14;

    public const ENOUGH_VISITS = 100;

    private const ALIASES = ['c' => 'communities', 'f' => 'families', 'watch' => 'cinema'];

    public function touch(string $kind, string $key): void
    {
        $request = request();
        $user = Plugins::viewer();
        if ($user === null || ! $this->opened($request)) {
            return;
        }
        // Статистика не має права зламати сторінку.
        rescue(fn () => $this->count($kind, $key, $user, $request->is('api/*') ? 'app' : 'web'));
    }

    private function count(string $kind, string $key, User $user, string $platform): void
    {
        $day = now('Europe/Kyiv')->toDateString();
        $print = substr(hash_hmac('sha256', "{$user->id}|{$day}|{$kind}|{$key}|{$platform}", (string) config('app.key')), 0, 32);
        if (! Cache::add('use:'.$print, 1, now()->addHours(26))) {
            return;
        }
        $row = ['day' => $day, 'kind' => $kind, 'key' => $key];
        DB::table('feature_uses')->insertOrIgnore($row);
        DB::table('feature_uses')->where($row)->increment($platform);
    }

    /** Людина сама щось відкрила або зробила — не фоновий запит і не завантаження наперед. */
    private function opened(Request $request): bool
    {
        if (! $request->isMethod('GET')) {
            return true;
        }
        if (str_contains(strtolower($request->header('Purpose').$request->header('Sec-Purpose')), 'prefetch')) {
            return false;
        }
        if ($request->is('api/*')) {
            $screen = (string) $request->header(self::SCREEN);
            $path = (string) preg_replace('#^api/v1/(site/)?#', '', $request->path());

            return $screen !== '' && self::section($screen) === self::section($path);
        }
        if ($request->header('X-Inertia') !== null) {
            return $request->header('X-Inertia-Partial-Data') === null;
        }

        return ! $request->expectsJson();
    }

    private static function section(string $path): string
    {
        $first = explode('/', trim($path, '/'))[0];

        return self::ALIASES[$first] ?? $first;
    }

    /**
     * @return array{visits: int, days: int, enough: bool, rows: list<array{kind: string, key: string, name: string, group: string, enabled: bool, web: int, app: int, share: float, rare: bool, seen: bool}>}
     */
    public function report(): array
    {
        $from = now('Europe/Kyiv')->subDays(self::DAYS - 1)->toDateString();
        $since = DB::table('feature_uses')->min('day');
        $start = max($from, (string) $since);
        // Відвідування — людина за день: з ним і порівнюємо.
        $visits = $since === null ? 0 : DB::table(
            DB::table('user_active_days')->where('day', '>=', $start)->select('user_id', 'day')->distinct(), 'v'
        )->count();
        $days = $since === null ? 0 : (int) now('Europe/Kyiv')->startOfDay()->diffInDays($start, true) + 1;
        $enough = $days >= self::ENOUGH_DAYS && $visits >= self::ENOUGH_VISITS;

        $sums = DB::table('feature_uses')->where('day', '>=', $from)->groupBy('kind', 'key')
            ->get(['kind', 'key', DB::raw('sum(web) as web'), DB::raw('sum(app) as app')])->keyBy(fn (object $r) => $r->kind.'.'.$r->key);
        $seen = DB::table('feature_uses')->distinct()->get(['kind', 'key'])->map(fn (object $r) => $r->kind.'.'.$r->key)->flip();

        $items = [
            ...app(ModuleManager::class)->all()->filter(fn (array $m) => $m['available'])
                ->map(fn (array $m) => ['kind' => self::MODULE, 'key' => $m['key'], 'name' => $m['name'], 'group' => 'Розділи', 'enabled' => $m['enabled']])->values()->all(),
            ...array_map(fn (array $p) => ['kind' => self::PLUGIN, 'key' => $p['key'], 'name' => $p['name'], 'group' => $p['group'], 'enabled' => $p['enabled']], app(Plugins::class)->catalog()),
        ];
        $rows = [];
        foreach ($items as $item) {
            $id = $item['kind'].'.'.$item['key'];
            $web = (int) ($sums[$id]->web ?? 0);
            $app = (int) ($sums[$id]->app ?? 0);
            $share = $visits > 0 ? min(100.0, round(($web + $app) * 100 / $visits, 1)) : 0.0;
            $rows[] = [
                ...$item, 'web' => $web, 'app' => $app, 'share' => $share,
                // Чого лічильник ніколи не бачив, про те й не судимо: частину функцій видно лише всередині сторінок.
                'seen' => isset($seen[$id]),
                'rare' => $enough && $item['enabled'] && isset($seen[$id]) && $share < self::RARE_PERCENT,
            ];
        }
        usort($rows, fn (array $a, array $b) => [$b['web'] + $b['app'], $a['name']] <=> [$a['web'] + $a['app'], $b['name']]);

        return ['visits' => $visits, 'days' => $days, 'enough' => $enough, 'rows' => $rows];
    }

    public function prune(): void
    {
        DB::table('feature_uses')->where('day', '<', now('Europe/Kyiv')->subDays(self::KEEP_DAYS)->toDateString())->delete();
    }
}
