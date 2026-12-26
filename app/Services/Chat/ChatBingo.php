<?php

namespace App\Services\Chat;

use App\Models\User;
use App\Services\Moderation\ContentFilter;

/**
 * «Бінго вечора»: спільний набір фраз, у кожного своє поле 4×4. Клітинку зараховано, коли подію
 * підтвердили двоє; перша закрита лінія перемагає. Без ставок: виграш — лише XP, як у решти ігор чату.
 *
 * Стан їде в meta.game одним повідомленням у реальному часі (ліміт події — 10 КБ), звідси межі
 * на довжину фраз і кількість гравців.
 */
class ChatBingo
{
    public const SIZE = 4;

    public const MIN = 16;

    public const MAX = 20;

    public const LENGTH = 40;

    public const PLAYERS = 20;

    public const CONFIRM = 2;

    public const SETS = [
        'friends' => [
            'Хтось каже «остання катка»', 'У когось лагає інтернет', 'Хтось їсть у мікрофон', '«Мене не чути?»', 'Чути чиюсь клавіатуру',
            'Хтось запізнився на 15 хвилин', 'Кота чутно краще за людей', '«Зараз, одну хвилину»', 'Хтось звинуватив пінг', 'Суперечка, у що грати',
            'Хтось заснув у дзвінку', 'Історія, яку чули всі', 'Перемога в останню секунду', 'Хтось співає', '«Я ж казав!»',
            'Оновлення гри на пів години', 'Хтось вийшов без «бувай»', 'Сміх до сліз', 'Програли й «ще одну»', 'Хтось прийшов із чаєм',
        ],
        'family' => [
            'Хтось упав із даху', 'Лідер сказав «останній раз»', 'Машину розбито за хвилину', 'Хтось забув маску', 'Усі зібралися вчасно',
            'Хтось загубив машину', 'Фото всієї сім’ї', 'Новачок поставив питання', 'Хтось застряг у текстурі', '«Хто взяв мою машину?»',
            'Збір перенесли', 'Хтось вибив двері даремно', 'Затримала поліція', 'Скінчився бензин', 'Усі одягнені однаково',
            'Хтось заблукав на мапі', 'Рація мовчить', 'Аварія біля гаража', 'Жарт лідера засмішив усіх', 'Хтось приїхав на велосипеді',
        ],
        'stream' => [
            'Стример забув мікрофон', '«Чат, що робити?»', 'Стример п’є воду', 'Кіт у кадрі', 'Гра вилетіла',
            'Стример кричить', '«Це все лаги»', 'Чат підказує неправильно', 'Перша смерть за 5 хвилин', 'Хтось питає, що за гра',
            'Стример читає ім’я з помилкою', 'Музика заголосна', 'Стример сміється з себе', 'Дзвонить телефон', '«Останній раз — і спати»',
            'Чат пише лише смайли', 'Стример заблукав', 'Випадкова перемога', 'Загадковий звук за кадром', 'Стример сперечається з ботом',
        ],
    ];

    public function __construct(private readonly ContentFilter $filter) {}

    /**
     * @param  list<string>  $own  свої фрази; порожньо — готовий набір
     * @return array<string, mixed>
     */
    public function start(User $user, string $set, array $own): array
    {
        $phrases = $own === [] ? (self::SETS[$set] ?? self::SETS['friends']) : $this->phrases($own);
        $game = ['kind' => 'bingo', 'phrases' => $phrases, 'boards' => [], 'marks' => [], 'winners' => [], 'lines' => [], 'done' => false, 'by' => $user->id];
        $this->join($game, $user);

        return $game;
    }

    /**
     * @param  list<string>  $own
     * @return list<string>
     */
    private function phrases(array $own): array
    {
        $clean = [];
        foreach ($own as $phrase) {
            $phrase = mb_substr(trim((string) preg_replace('/\s+/u', ' ', $phrase)), 0, self::LENGTH);
            if ($phrase !== '') {
                $clean[mb_strtolower($phrase)] = (string) $this->filter->clean($phrase);
            }
        }
        abort_if(count($clean) < self::MIN, 422, 'Для бінго треба щонайменше '.self::MIN.' різних фраз.');

        return array_slice(array_values($clean), 0, self::MAX);
    }

    /**
     * Без `$phrase` — взяти картку; з ним — «це сталося» (ще раз — зняти свою позначку).
     *
     * @param  array<string, mixed>  $game
     * @return list<int> хто переміг саме цим ходом
     */
    public function move(array &$game, User $user, ?int $phrase): array
    {
        abort_if((bool) $game['done'], 422, 'Гру вже завершено.');
        if ($phrase === null) {
            $this->join($game, $user);

            return [];
        }
        abort_unless(isset($game['boards'][$user->id]), 422, 'Спершу візьміть картку.');
        abort_unless(isset($game['phrases'][$phrase]), 422, 'Такої клітинки немає.');
        /** @var list<int> $marks */
        $marks = $game['marks'][$phrase] ?? [];
        abort_if(count($marks) >= self::CONFIRM, 422, 'Цю клітинку вже підтверджено.');
        $marks = in_array($user->id, $marks, true) ? array_values(array_diff($marks, [$user->id])) : [...$marks, $user->id];
        $game['marks'][$phrase] = $marks;

        return count($marks) >= self::CONFIRM ? $this->winners($game) : [];
    }

    /** @param  array<string, mixed>  $game */
    private function join(array &$game, User $user): void
    {
        if (isset($game['boards'][$user->id])) {
            return;
        }
        abort_if(count($game['boards']) >= self::PLAYERS, 422, 'Усі картки розібрали — зачекайте наступної гри.');
        $board = array_keys($game['phrases']);
        shuffle($board);
        $game['boards'][$user->id] = array_slice($board, 0, self::SIZE ** 2);
    }

    /**
     * Лінію однією фразою можуть закрити кілька людей — перемагають усі вони.
     *
     * @param  array<string, mixed>  $game
     * @return list<int>
     */
    private function winners(array &$game): array
    {
        $ids = [];
        foreach ($game['boards'] as $id => $board) {
            foreach (self::lines() as $line) {
                $open = array_filter($line, fn (int $cell) => count($game['marks'][$board[$cell]] ?? []) < self::CONFIRM);
                if ($open === []) {
                    $ids[] = (int) $id;
                    $game['lines'][$id] = $line;
                    break;
                }
            }
        }
        if ($ids !== []) {
            $game['done'] = true;
            $game['winners'] = User::query()->whereIn('id', $ids)->orderBy('id')->get(['id', 'name', 'first_name'])
                ->map(fn (User $u) => ['id' => $u->id, 'name' => $u->first_name ?: $u->name])->values()->all();
        }

        return $ids;
    }

    /** @return list<list<int>> */
    private static function lines(): array
    {
        $n = self::SIZE;
        $lines = [];
        for ($i = 0; $i < $n; $i++) {
            $lines[] = array_map(fn (int $j) => $i * $n + $j, range(0, $n - 1));
            $lines[] = array_map(fn (int $j) => $j * $n + $i, range(0, $n - 1));
        }
        $lines[] = array_map(fn (int $j) => $j * ($n + 1), range(0, $n - 1));
        $lines[] = array_map(fn (int $j) => ($j + 1) * ($n - 1), range(0, $n - 1));

        return $lines;
    }

    /**
     * Словники з числовими ключами — об’єктами, інакше порожні чи підряд ключі стануть у JSON масивом.
     *
     * @param  array<string, mixed>  $game
     * @return array<string, mixed>
     */
    public static function present(array $game): array
    {
        foreach (['boards', 'marks', 'lines'] as $key) {
            $game[$key] = (object) ($game[$key] ?? []);
        }

        return $game;
    }
}
