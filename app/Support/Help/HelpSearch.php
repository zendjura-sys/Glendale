<?php

namespace App\Support\Help;

/**
 * Пошук статей довідки за питанням людини. Рідкісне слово («двофакторка») важить більше за
 * часте («змінити»), а впевненість показує, чи стаття справді про це: від неї залежить,
 * чи відповідає помічник, чи чесно кличе людину. Приклади — tests/Fixtures/assistant.php.
 */
class HelpSearch
{
    /** Яку частку змісту питання має покрити стаття, щоб вважати її відповіддю. */
    public const CONFIDENT = 0.55;

    private const STOP = [
        'як', 'що', 'де', 'чи', 'або', 'для', 'мені', 'мене', 'мій', 'моя', 'моє', 'мої', 'свій', 'свою', 'своє', 'своя', 'свої', 'можна', 'треба', 'потрібно', 'зробити', 'робити', 'хочу', 'можу', 'бути', 'буде', 'таке', 'такий', 'така', 'це', 'цей',
        'коли', 'чому', 'скільки', 'хто', 'який', 'яка', 'яке', 'які', 'куди', 'звідки', 'при', 'під', 'над', 'після', 'без', 'про', 'від', 'мною', 'собі', 'себе', 'тут', 'там', 'ваш', 'ваша', 'вас', 'вам', 'підкажіть', 'будь', 'ласка', 'привіт', 'дякую', 'допоможіть', 'gamecon', 'сайті', 'сайт',
        'мой', 'моя', 'как', 'где', 'это', 'что', 'почему', 'сделать', 'можно', 'нужно', 'мне', 'меня', 'свой', 'если', 'или', 'когда', 'how', 'the', 'what', 'can', 'and', 'for', 'where', 'why', 'does',
    ];

    /** Те саме іншою мовою чи розмовно → слово, яким написано довідку. */
    private const SYNONYMS = [
        'удал' => 'видалити', 'стере' => 'видалити', 'delet' => 'видалити', 'аккаун' => 'акаунт', 'account' => 'акаунт', 'профил' => 'профіль', 'смени' => 'змінити', 'помен' => 'змінити', 'поміня' => 'змінити', 'change' => 'змінити',
        'password' => 'пароль', 'деньг' => 'повернення', 'грош' => 'повернення', 'кошт' => 'повернення', 'refund' => 'повернення', 'отмен' => 'скасувати', 'cancel' => 'скасувати', 'подпис' => 'підписка', 'subscr' => 'підписка',
        'взлом' => 'сесії', 'злама' => 'сесії', 'hacked' => 'сесії', 'двухфак' => 'двофакторна', 'уведом' => 'сповіщення', 'notific' => 'сповіщення', 'друзья' => 'друзі', 'друзе' => 'друзі', 'семь' => 'сім’я', 'создат' => 'створити', 'create' => 'створити',
        'звонк' => 'дзвінки', 'жалоб' => 'скарги', 'пожал' => 'скарги', 'поскарж' => 'скарги', 'скача' => 'застосунок', 'скачат' => 'застосунок', 'прилож' => 'застосунок', 'программ' => 'застосунок', 'програм' => 'застосунок', 'настро' => 'налаштування', 'темн' => 'тема', 'нікнейм' => 'профіль', 'ник' => 'профіль', 'нік' => 'профіль', 'онлайн' => 'приватність', 'невидим' => 'приватність', 'пк' => 'застосунок', 'pc' => 'застосунок',
        'ефір' => 'стрім', 'трансляц' => 'стрім', 'стрим' => 'стрім', 'stream' => 'стрім', 'заблокува' => 'обмеження', 'забани' => 'обмеження', 'бан' => 'обмеження',
    ];

    /** Дія без предмета («змінити», «знайти») мало що каже про тему питання. */
    private const WEAK = '/^(?:змін|знай|знах|шук|дода|створ|почат|увімк|вимк|забу|прихо|підклю|працю|завант|встан|відкр|постав|дивит|людин|людей|потрап|отрим|включ|выключ|добав|найт|созда|работ|откр)/u';

    /** @var list<array{title: string, url: string, text: string, tokens: array{title: list<string>, summary: list<string>, body: list<string>}}>|null */
    private ?array $index = null;

    public function __construct(private readonly HelpCatalog $help) {}

    /**
     * @return list<array{title: string, url: string, text: string, confident: bool}>
     */
    public function find(string $query, int $limit = 4): array
    {
        $terms = self::terms($query);
        $index = $this->index();
        if ($terms === [] || $index === []) {
            return [];
        }
        $total = count($index);
        $weights = [];
        $hits = [];
        foreach ($terms as $n => $variants) {
            $in = [];
            foreach ($index as $i => $article) {
                $hit = max(
                    self::has($article['tokens']['title'], $variants) ? 3.0 : 0.0,
                    self::has($article['tokens']['summary'], $variants) ? 1.6 : 0.0,
                    self::has($article['tokens']['body'], $variants) ? 0.7 : 0.0,
                );
                if ($hit > 0) {
                    $in[$i] = $hit;
                }
            }
            $weights[$n] = log(1 + $total / (count($in) + 0.5)) * (self::weak($variants) ? 0.3 : 1);
            $hits[$n] = $in;
        }
        $sum = array_sum($weights);
        $rows = [];
        foreach ($index as $i => $article) {
            $score = 0.0;
            $covered = 0.0;
            $strong = false;
            foreach ($weights as $n => $weight) {
                $hit = $hits[$n][$i] ?? 0.0;
                $score += $hit * $weight;
                $covered += $hit > 0 ? $weight : 0;
                $strong = $strong || $hit > 1;
            }
            if ($score > 0) {
                $rows[] = ['score' => $score, 'title' => $article['title'], 'url' => $article['url'], 'text' => $article['text'], 'confident' => $strong && $covered / $sum >= self::CONFIDENT];
            }
        }
        usort($rows, fn ($a, $b) => [$b['confident'], $b['score']] <=> [$a['confident'], $a['score']]);

        return array_map(fn (array $r) => ['title' => $r['title'], 'url' => $r['url'], 'text' => $r['text'], 'confident' => $r['confident']], array_slice($rows, 0, $limit));
    }

    /**
     * Основи слів питання разом із синонімами.
     *
     * @return list<list<string>>
     */
    public static function terms(string $query): array
    {
        $out = [];
        foreach (self::words($query) as $word) {
            if ((mb_strlen($word) < 3 && ! in_array($word, ['id', 'пк', 'pc'], true)) || in_array($word, self::STOP, true) || preg_match('/^\d+$/', $word) === 1) {
                continue;
            }
            $stem = self::stem($word);
            $variants = [$stem];
            foreach (self::SYNONYMS as $from => $to) {
                if (str_starts_with($word, $from) && (mb_strlen($from) > 3 || mb_strlen($word) <= mb_strlen($from) + 2)) {
                    $variants[] = self::stem(self::words($to)[0]);
                }
            }
            $out[$stem] = $variants;
        }

        return array_values($out);
    }

    /**
     * Чи є серед слів тексту хоч одна з основ.
     *
     * @param  list<string>  $words
     * @param  list<string>  $stems
     */
    public static function has(array $words, array $stems): bool
    {
        foreach ($stems as $stem) {
            $length = mb_strlen($stem);
            foreach ($words as $word) {
                // Коротка основа («нік», «сім») — лише для коротких слів, а не для «ніколи».
                if (str_starts_with($word, $stem) && ($length > 3 || mb_strlen($word) <= $length + 2)) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * Дія без предмета: сама по собі теми не визначає.
     *
     * @param  list<string>  $variants
     */
    public static function weak(array $variants): bool
    {
        return preg_match(self::WEAK, $variants[0] ?? '') === 1;
    }

    /** @return list<string> */
    public static function words(string $text): array
    {
        // «сім’ю», «сімʼю» і «сім'ю» — одне слово.
        $text = str_replace(['’', 'ʼ', "'", '`'], '', mb_strtolower($text));

        return array_map(strval(...), preg_split('/[^\p{L}\p{N}]+/u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: []);
    }

    private static function stem(string $word): string
    {
        $stem = mb_strlen($word) > 3 ? (string) preg_replace('/(?:[аеиіоуюяїєьйыэё]+|ти|ть|ing)$/u', '', $word) : $word;

        return mb_substr(mb_strlen($stem) >= 3 ? $stem : $word, 0, 6);
    }

    /** @return list<array{title: string, url: string, text: string, tokens: array{title: list<string>, summary: list<string>, body: list<string>}}> */
    private function index(): array
    {
        if ($this->index !== null) {
            return $this->index;
        }
        $this->index = [];
        foreach ($this->help->categories() as $category) {
            foreach ($category['articles'] as $article) {
                $text = self::text($article['blocks']);
                $this->index[] = [
                    'title' => $article['title'],
                    'url' => '/help/'.$category['slug'].'/'.$article['slug'],
                    'text' => $article['summary']."\n".$text,
                    'tokens' => [
                        'title' => array_values(array_unique(self::words($article['title']))),
                        'summary' => array_values(array_unique(self::words($article['summary'].' '.$category['title']))),
                        'body' => array_values(array_unique(self::words($text))),
                    ],
                ];
            }
        }

        return $this->index;
    }

    /** @param  list<array<string, mixed>>  $blocks */
    private static function text(array $blocks): string
    {
        $lines = [];
        foreach ($blocks as $block) {
            if (isset($block['text'])) {
                $lines[] = (string) $block['text'];
            }
            foreach ($block['items'] ?? [] as $item) {
                $lines[] = '• '.$item;
            }
            foreach ($block['pins'] ?? [] as $pin) {
                $lines[] = '• '.$pin['text'];
            }
        }

        return implode("\n", $lines);
    }
}
