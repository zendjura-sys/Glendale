<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\User;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;

/**
 * Шаблони сімей: ранги, ставки звітів, правила звітів, тижневі цілі й статут одним кліком.
 * Є вбудовані стилі й шаблони з вашого сервера — сім’ї, які поділилися своїм налаштуванням.
 * Склад, гроші й історія не змінюються; статут стає новою версією (старі лишаються в історії).
 */
class FamilyTemplates
{
    /** Що саме переносить шаблон із налаштувань сім’ї. */
    private const SETTINGS_KEYS = ['rates', 'reports', 'rating', 'weekly_goals'];

    public const BUILTIN = [
        'crime' => [
            'name' => 'Кримінальна сім’я',
            'note' => 'Бізвари й контракти, жорсткий дедлайн звітів, рейтинг за перемоги.',
            'ranks' => [1 => 'Шнир', 2 => 'Бігунок', 3 => 'Боєць', 4 => 'Стрілок', 5 => 'Бригадир', 6 => 'Смотрящий', 7 => 'Радник', 8 => 'Права рука', 9 => 'Заступник', 10 => 'Дон'],
            'settings' => [
                'rates' => ['bizwar_win' => 700, 'bizwar_loss' => 200, 'contract_light' => 250, 'contract_medium' => 500, 'contract_heavy' => 900],
                'reports' => ['deadline_hours' => 24, 'require_proof' => true],
                'weekly_goals' => [['type' => 'reports', 'target' => 30, 'reward' => null], ['type' => 'events', 'target' => 3, 'reward' => null]],
            ],
            'charter' => "1. Слово сім’ї — закон. Накази старших виконуються без суперечок, обговорення — після.\n2. Бізвар — обов’язковий збір для всіх від рангу «Боєць». Пропуск без причини — догана.\n3. Звіт подається протягом 24 годин зі скріном. Без доказів звіт не приймається.\n4. Склад — спільний. Береш — записуєш, витрачаєш — звітуєш.\n5. Чужим про справи сім’ї не розповідаємо.\n6. Три догани — пониження в ранзі, п’ять — виключення.",
        ],
        'business' => [
            'name' => 'Бізнес-сім’я',
            'note' => 'Контракти й інвестиції, кешбек за вкладення, спокійний темп.',
            'ranks' => [1 => 'Стажер', 2 => 'Працівник', 3 => 'Спеціаліст', 4 => 'Старший спеціаліст', 5 => 'Менеджер', 6 => 'Старший менеджер', 7 => 'Керівник відділу', 8 => 'Директор', 9 => 'Віцепрезидент', 10 => 'Президент'],
            'settings' => [
                'rates' => ['contract_light' => 300, 'contract_medium' => 550, 'contract_heavy' => 900, 'investment_cashback' => 5],
                'reports' => ['deadline_hours' => 72, 'require_proof' => true],
                'weekly_goals' => [['type' => 'reports', 'target' => 40, 'reward' => null], ['type' => 'points', 'target' => 300, 'reward' => null]],
            ],
            'charter' => "1. Ми заробляємо разом: кожен контракт і вкладення — внесок у спільну справу.\n2. Звіти подаються протягом 72 годин зі скріном.\n3. Інвестиції в бізнеси сім’ї повертаються кешбеком за ставкою з налаштувань.\n4. Конфлікти з іншими сім’ями вирішує керівництво — без самодіяльності.\n5. Ввічливість у чаті й грі обов’язкова — ми обличчя сім’ї.\n6. Неактивність понад 14 днів без попередження — розмова з керівником відділу.",
        ],
        'friendly' => [
            'name' => 'Дружня сім’я для новачків',
            'note' => 'М’які правила, довгий дедлайн, цілі на події й спілкування.',
            'ranks' => [1 => 'Гість', 2 => 'Новенький', 3 => 'Свій', 4 => 'Друг', 5 => 'Надійний', 6 => 'Досвідчений', 7 => 'Наставник', 8 => 'Старійшина', 9 => 'Заступник', 10 => 'Лідер'],
            'settings' => [
                'reports' => ['deadline_hours' => 96, 'require_proof' => false],
                'weekly_goals' => [['type' => 'events', 'target' => 2, 'reward' => null], ['type' => 'reports', 'target' => 15, 'reward' => null]],
            ],
            'charter' => "1. Ми допомагаємо одне одному — питай, якщо щось незрозуміло, і відповідай, якщо знаєш.\n2. Новачку дають наставника: він покаже сервер і правила сім’ї.\n3. Приходь на події, коли можеш, — попереджай, якщо не вийде.\n4. Звіти можна подати протягом 4 днів, скрін бажаний.\n5. Без образ і токсичності — ні в чаті, ні в грі.\n6. Сварки вирішуємо розмовою з лідером або заступником.",
        ],
    ];

    public function __construct(private readonly FamilyCharter $charter) {}

    /**
     * Шаблони для сім’ї: вбудовані й ті, якими поділилися сім’ї того самого сервера (найбільші — першими).
     *
     * @return list<array{key: string, name: string, note: string, source: string, ranks: list<string>}>
     */
    public function list(Family $family): array
    {
        return [...$this->builtin(), ...$this->sharedList($this->shared($family))];
    }

    /**
     * Для створення сім’ї (вітальний шлях): вбудовані шаблони й шаблони сімей кожного сервера.
     *
     * @return array{builtin: list<array{key: string, name: string, note: string, source: string, ranks: list<string>}>, servers: array<int, list<array{key: string, name: string, note: string, source: string, ranks: list<string>}>>}
     */
    public function forCreate(): array
    {
        $servers = [];
        $all = Family::query()->whereIn('status', Family::WORKING)->where('settings->share_template', true)
            ->orderByDesc('members_count')->limit(300)->get();
        foreach ($all->groupBy('server_id') as $serverId => $families) {
            $servers[(int) $serverId] = $this->sharedList($families->take(6));
        }

        return ['builtin' => $this->builtin(), 'servers' => $servers];
    }

    /** @return list<array{key: string, name: string, note: string, source: string, ranks: list<string>}> */
    private function builtin(): array
    {
        $list = [];
        foreach (self::BUILTIN as $key => $t) {
            $list[] = ['key' => $key, 'name' => $t['name'], 'note' => $t['note'], 'source' => 'builtin', 'ranks' => array_values($t['ranks'])];
        }

        return $list;
    }

    /**
     * @param  Collection<int, Family>  $families
     * @return list<array{key: string, name: string, note: string, source: string, ranks: list<string>}>
     */
    private function sharedList(Collection $families): array
    {
        $list = [];
        foreach ($families as $other) {
            $list[] = [
                'key' => 'family:'.$other->id,
                'name' => "[{$other->tag}] {$other->name}",
                'note' => 'Сім’я вашого сервера · '.$other->members_count.' учасн.',
                'source' => 'server',
                'ranks' => array_values($other->rankTitles()),
            ];
        }

        return $list;
    }

    /** @return Collection<int, Family> */
    private function shared(Family $family)
    {
        return Family::query()->where('server_id', $family->server_id)->whereKeyNot($family->id)
            ->whereIn('status', Family::WORKING)->where('settings->share_template', true)
            ->orderByDesc('members_count')->limit(6)->get();
    }

    /** Застосувати шаблон. Повертає назву або null, якщо шаблону немає (чи сім’я перестала ділитися). */
    public function apply(Family $family, string $key, ?User $author): ?string
    {
        if (isset(self::BUILTIN[$key])) {
            $t = self::BUILTIN[$key];
            $ranks = $t['ranks'];
            $settings = $t['settings'];
            $charter = $t['charter'];
            $name = $t['name'];
        } elseif (preg_match('/^family:(\d+)$/', $key, $m) === 1 && ($source = $this->shared($family)->firstWhere('id', (int) $m[1])) instanceof Family) {
            $ranks = $source->rankTitles();
            $settings = Arr::only((array) $source->settings, self::SETTINGS_KEYS);
            $charter = $this->charter->text($source);
            $name = "[{$source->tag}] {$source->name}";
        } else {
            return null;
        }

        $current = (array) $family->settings;
        foreach ($settings as $section => $values) {
            $current[$section] = $section === 'weekly_goals' || ! is_array($values) ? $values : [...(array) ($current[$section] ?? []), ...$values];
        }
        if (isset($settings['weekly_goals'])) {
            $current['weekly_goals'] = array_map(fn (array $g) => [...$g, 'id' => substr(md5(uniqid('', true)), 0, 8)], array_slice((array) $settings['weekly_goals'], 0, WeeklyGoals::MAX));
        }
        $family->forceFill(['rank_titles' => $ranks, 'settings' => $current])->save();
        if ($charter !== null && trim($charter) !== ($this->charter->text($family) ?? '')) {
            $this->charter->save($family, $charter, $this->charter->quiz($family), $this->charter->passPercent($family), $author);
        }

        return $name;
    }

    public function share(Family $family, bool $on): void
    {
        $family->forceFill(['settings' => [...(array) $family->settings, 'share_template' => $on]])->save();
    }

    public function shares(Family $family): bool
    {
        return (bool) ($family->settings['share_template'] ?? false);
    }
}
