<?php

namespace App\Support;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;

/**
 * Група 1: режим «за обставинами». Поверх обраного режиму людини діють, від сильнішого до слабшого:
 *  1) ручне перемикання з доку — на кілька годин (ручне завжди можливе);
 *  2) правила людини: «у грі» (ПК бачить гру) чи «в години» (дні тижня й час) — перше, що підходить;
 *  3) свій режим для пристрою: телефон, годинник чи ПК окремо.
 * Без нічого з цього — звичайний вибір із «Мій GameCon».
 *
 * @phpstan-type Rule array{id: string, when: string, mode: string, days: list<int>, from: string, to: string}
 */
class ModeRules
{
    /** Пристрої, які мають свій режим (сайт у браузері — звичайний вибір). */
    public const DEVICES = ['phone', 'watch', 'pc'];

    public const DEVICE_NAMES = ['phone' => 'Телефон', 'watch' => 'Годинник', 'pc' => 'ПК-програма'];

    public const MAX_RULES = 6;

    /** Скільки діє ручне перемикання, коли режим вирішують правила чи пристрій. */
    public const OVERRIDE_HOURS = 3;

    public const TZ = 'Europe/Kyiv';

    /** Пристрій поточного запиту: клієнти шлють X-GameCon-Device. */
    public static function device(): ?string
    {
        $device = app()->runningInConsole() && ! app()->runningUnitTests() ? null : request()->header('X-GameCon-Device');

        return is_string($device) && in_array($device, self::DEVICES, true) ? $device : null;
    }

    /**
     * Правила людини, перевірені й упорядковані.
     *
     * @return list<Rule>
     */
    public function rules(User $user): array
    {
        return $this->normalize((array) $user->pref('mode_rules', []));
    }

    /**
     * @param  array<mixed>  $raw
     * @return list<Rule>
     */
    public function normalize(array $raw): array
    {
        $out = [];
        foreach (array_slice($raw, 0, self::MAX_RULES) as $rule) {
            if (! is_array($rule) || ! is_string($rule['mode'] ?? null) || preg_match('/^[a-z0-9-]{2,32}$/', $rule['mode']) !== 1) {
                continue;
            }
            $when = ($rule['when'] ?? null) === 'game' ? 'game' : 'time';
            $time = fn (mixed $v, string $fallback): string => is_string($v) && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $v) === 1 ? $v : $fallback;
            $days = array_values(array_unique(array_filter(array_map('intval', (array) ($rule['days'] ?? [])), fn (int $d) => $d >= 1 && $d <= 7)));
            sort($days);
            $out[] = [
                'id' => is_string($rule['id'] ?? null) && preg_match('/^[a-z0-9]{1,16}$/', $rule['id']) === 1 ? $rule['id'] : substr(md5((string) json_encode($rule)), 0, 8),
                'when' => $when,
                'mode' => $rule['mode'],
                'days' => $days === [] ? [1, 2, 3, 4, 5, 6, 7] : $days,
                'from' => $time($rule['from'] ?? null, '09:00'),
                'to' => $time($rule['to'] ?? null, '18:00'),
            ];
        }

        return $out;
    }

    /**
     * Перше правило, що діє зараз.
     *
     * @return Rule|null
     */
    public function matching(User $user, ?CarbonImmutable $now = null): ?array
    {
        $now ??= CarbonImmutable::now(self::TZ);
        $playing = null;
        foreach ($this->rules($user) as $rule) {
            if ($rule['when'] === 'game') {
                $playing ??= $user->playing() !== null;
                if ($playing) {
                    return $rule;
                }

                continue;
            }
            if ($this->inWindow($rule, $now)) {
                return $rule;
            }
        }

        return null;
    }

    /** @param  Rule  $rule */
    private function inWindow(array $rule, CarbonImmutable $now): bool
    {
        $minutes = fn (string $hm): int => (int) substr($hm, 0, 2) * 60 + (int) substr($hm, 3, 2);
        $t = $now->hour * 60 + $now->minute;
        $from = $minutes($rule['from']);
        $to = $minutes($rule['to']);
        $day = $now->dayOfWeekIso;
        if ($from === $to) {
            return in_array($day, $rule['days'], true);
        }
        if ($from < $to) {
            return in_array($day, $rule['days'], true) && $t >= $from && $t < $to;
        }
        // Через північ (22:00–02:00): вечір — за сьогоднішнім днем, ніч — за вчорашнім.
        $yesterday = $day === 1 ? 7 : $day - 1;

        return ($t >= $from && in_array($day, $rule['days'], true)) || ($t < $to && in_array($yesterday, $rule['days'], true));
    }

    /**
     * Свої режими для пристроїв.
     *
     * @return array<string, string>
     */
    public function devices(User $user): array
    {
        $raw = (array) $user->pref('device_modes', []);
        $out = [];
        foreach (self::DEVICES as $device) {
            if (is_string($raw[$device] ?? null) && preg_match('/^[a-z0-9-]{2,32}$/', $raw[$device]) === 1) {
                $out[$device] = $raw[$device];
            }
        }

        return $out;
    }

    /** @return array{mode: string, until: string}|null */
    public function override(User $user): ?array
    {
        $o = $user->pref('mode_override');
        if (! is_array($o) || ! is_string($o['mode'] ?? null) || ! is_string($o['until'] ?? null)) {
            return null;
        }

        return CarbonImmutable::parse($o['until'])->isFuture() ? ['mode' => $o['mode'], 'until' => $o['until']] : null;
    }

    /**
     * Який режим діє зараз і чому. id = null — звичайний вибір людини.
     *
     * @return array{id: string|null, source: string, rule: Rule|null, device: string|null, until: string|null}
     */
    public function resolve(User $user): array
    {
        $device = self::device();
        $override = $this->override($user);
        if ($override !== null) {
            return ['id' => $override['mode'], 'source' => 'manual', 'rule' => null, 'device' => $device, 'until' => $override['until']];
        }
        $rule = $this->matching($user);
        if ($rule !== null) {
            return ['id' => $rule['mode'], 'source' => 'rule', 'rule' => $rule, 'device' => $device, 'until' => null];
        }
        $byDevice = $device !== null ? ($this->devices($user)[$device] ?? null) : null;
        if ($byDevice !== null) {
            return ['id' => $byDevice, 'source' => 'device', 'rule' => null, 'device' => $device, 'until' => null];
        }

        return ['id' => null, 'source' => 'choice', 'rule' => null, 'device' => $device, 'until' => null];
    }

    /** Чи щось, крім звичайного вибору, зараз вирішує режим (тоді перемикання з доку — тимчасове). */
    public function automatic(User $user): bool
    {
        return $this->matching($user) !== null || (($d = self::device()) !== null && isset($this->devices($user)[$d]));
    }

    // ───────── Підказки режиму ─────────

    /** Людина вперлася в схований режимом розділ — запам’ятовуємо (раз на 10 хвилин на розділ). */
    public function miss(User $user, string $module): void
    {
        if (! Cache::add('mode-miss:'.$user->id.':'.$module, 1, 600)) {
            return;
        }
        $misses = (array) $user->pref('mode_misses', []);
        $misses[$module] = min(99, (int) ($misses[$module] ?? 0) + 1);
        $user->mergePref(['mode_misses' => $misses]);
    }

    /**
     * Пропозиція іншого пресета: людина часто впирається в сховані розділи чи додає ті самі поверх режиму,
     * а є пресет, де все це вже є.
     *
     * @return array{mode: string, name: string, covers: list<string>}|null
     */
    public function hint(User $user, NetworkModes $modes): ?array
    {
        $dismissed = $user->pref('mode_hint_dismissed');
        if (is_string($dismissed) && CarbonImmutable::parse($dismissed)->isFuture()) {
            return null;
        }
        $wanted = array_keys(array_filter((array) $user->pref('mode_misses', []), fn ($n) => (int) $n >= 2));
        $wanted = array_values(array_unique([...$wanted, ...array_filter((array) $user->pref('network_extra', []), fn ($k) => is_string($k) && ! str_starts_with($k, 'feature:'))]));
        $current = $modes->for($user)['id'];
        $wanted = array_values(array_diff($wanted, array_diff($modes->for($user)['modules'], (array) $user->pref('network_extra', []))));
        if (count($wanted) < 2) {
            return null;
        }
        $best = null;
        foreach ($modes->available() as $mode) {
            if ($mode['id'] === $current) {
                continue;
            }
            $covers = array_values(array_intersect($wanted, $mode['modules']));
            if (count($covers) < 2) {
                continue;
            }
            if ($best === null || count($covers) > count($best['covers']) || (count($covers) === count($best['covers']) && count($mode['modules']) < $best['size'])) {
                $best = ['mode' => $mode['id'], 'name' => $mode['name'], 'covers' => $covers, 'size' => count($mode['modules'])];
            }
        }
        if ($best === null) {
            return null;
        }
        $names = $modes->moduleNames();

        return ['mode' => $best['mode'], 'name' => $best['name'], 'covers' => array_map(fn (string $k) => (string) ($names[$k] ?? $k), $best['covers'])];
    }

    // ───────── Поділитися режимом ─────────

    /**
     * Код посилання на набір розділів: режим, цілі й додаткові (без особистих даних).
     *
     * @param  array{mode: string, goals: list<string>, extra: list<string>, hidden?: list<string>}  $choice
     */
    public static function shareCode(array $choice): string
    {
        $payload = ['m' => $choice['mode'], 'g' => $choice['goals'], 'e' => $choice['extra'], ...(($choice['hidden'] ?? []) === [] ? [] : ['h' => $choice['hidden']])];

        return rtrim(strtr(base64_encode((string) json_encode($payload)), '+/', '-_'), '=');
    }

    /** @return array{mode: string, goals: list<string>, extra: list<string>, hidden: list<string>}|null */
    public static function decode(string $code): ?array
    {
        if (strlen($code) > 1200 || preg_match('/^[A-Za-z0-9_-]+$/', $code) !== 1) {
            return null;
        }
        $data = json_decode((string) base64_decode(strtr($code, '-_', '+/')), true);
        if (! is_array($data) || ! is_string($data['m'] ?? null)) {
            return null;
        }

        return [
            'mode' => $data['m'],
            'goals' => array_values(array_filter((array) ($data['g'] ?? []), 'is_string')),
            'extra' => array_values(array_filter((array) ($data['e'] ?? []), 'is_string')),
            'hidden' => array_values(array_filter((array) ($data['h'] ?? []), 'is_string')),
        ];
    }
}
