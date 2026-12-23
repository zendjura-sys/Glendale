<?php

namespace App\Services\Search;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\SQLiteConnection;

/**
 * Пошук, який розуміє людину: відмінки («майнкрафту» → «Майнкрафт»), скорочення («гта», «кс»), іншу розкладку
 * («ghbdsn»), латиницю замість кирилиці й одну помилку в слові. Рівні йдуть від точного до приблизного;
 * беремо перший, на якому щось знайшлося, тож приблизне ніколи не витісняє точного.
 *
 * Рівень — кілька фраз (АБО), фраза — слова (І), слово — варіанти для LIKE (АБО по всіх колонках).
 */
class SmartSearch
{
    /** Як ігри називають у розмові → слова з назви в каталозі. */
    private const NICKNAMES = [
        'кс' => 'counter strike', 'кс2' => 'counter strike 2', 'ксго' => 'counter strike', 'cs' => 'counter strike', 'cs2' => 'counter strike 2',
        'csgo' => 'counter strike', 'контра' => 'counter strike', 'гта' => 'grand theft auto', 'gta' => 'grand theft auto', 'дота' => 'dota',
        'майнкрафт' => 'minecraft', 'майн' => 'minecraft', 'фортнайт' => 'fortnite', 'роблокс' => 'roblox', 'валорант' => 'valorant',
        'пабг' => 'pubg', 'пубг' => 'pubg', 'ліга легенд' => 'league of legends', 'лол' => 'league of legends', 'lol' => 'league of legends',
        'апекс' => 'apex legends', 'варфрейм' => 'warframe', 'раст' => 'rust', 'відьмак' => 'witcher', 'сталкер' => 's.t.a.l.k.e.r', 'stalker' => 's.t.a.l.k.e.r',
        'рдр' => 'red dead redemption', 'rdr' => 'red dead redemption', 'кіберпанк' => 'cyberpunk', 'скайрім' => 'skyrim', 'овервотч' => 'overwatch',
        'геншин' => 'genshin', 'террарія' => 'terraria', 'симс' => 'sims', 'фіфа' => 'fifa', 'мафія' => 'mafia', 'танки' => 'world of tanks',
        'wot' => 'world of tanks', 'колда' => 'call of duty', 'кол оф дьюті' => 'call of duty', 'cod' => 'call of duty', 'елден рінг' => 'elden ring',
        'бравл старс' => 'brawl stars', 'бравл' => 'brawl stars', 'клеш рояль' => 'clash royale', 'рокет ліга' => 'rocket league',
    ];

    /** Закінчення українських і російських слів — від довших до коротших. */
    private const ENDINGS = [
        'ами', 'ями', 'ові', 'еві', 'єві', 'ого', 'ому', 'ими', 'іми', 'ах', 'ях', 'ів', 'їв', 'ей', 'ою', 'ею', 'єю', 'ий', 'ій', 'ої', 'их', 'им', 'ам', 'ям', 'ом', 'ем',
        'а', 'я', 'у', 'ю', 'і', 'ї', 'и', 'е', 'є', 'о', 'й', 'ь',
    ];

    private const TRANSLIT = [
        'щ' => 'shch', 'ж' => 'zh', 'х' => 'kh', 'ц' => 'ts', 'ч' => 'ch', 'ш' => 'sh', 'ю' => 'yu', 'я' => 'ya', 'є' => 'ye', 'ї' => 'yi',
        'а' => 'a', 'б' => 'b', 'в' => 'v', 'г' => 'h', 'ґ' => 'g', 'д' => 'd', 'е' => 'e', 'з' => 'z', 'и' => 'y', 'і' => 'i', 'й' => 'i', 'к' => 'k',
        'л' => 'l', 'м' => 'm', 'н' => 'n', 'о' => 'o', 'п' => 'p', 'р' => 'r', 'с' => 's', 'т' => 't', 'у' => 'u', 'ф' => 'f', 'ь' => '',
    ];

    private const MAX_WORDS = 5;

    /**
     * Рівні пошуку: ключ — що саме виправили (null — нічого).
     *
     * @return list<array{fixed: string|null, near: bool, phrases: list<list<list<string>>>}>
     */
    public static function levels(string $term, bool $typos = true): array
    {
        $words = self::words($term);
        if ($words === []) {
            return [];
        }
        $phrases = [array_map(self::forms(...), $words)];
        $nickname = self::NICKNAMES[implode(' ', $words)] ?? null;
        if ($nickname !== null) {
            $phrases[] = array_map(fn (string $w) => [self::escape($w)], explode(' ', $nickname));
        }
        $levels = [['fixed' => null, 'near' => false, 'phrases' => $phrases]];

        $swapped = SiteSearch::swapLayout($term);
        if ($swapped !== null && $swapped !== mb_strtolower($term)) {
            $alt = self::words($swapped);
            $phrases = $alt === [] ? [] : [array_map(self::forms(...), $alt)];
            if ($name = self::NICKNAMES[implode(' ', $alt)] ?? null) {
                $phrases[] = array_map(fn (string $w) => [self::escape($w)], explode(' ', $name));
            }
            if ($phrases !== []) {
                $levels[] = ['fixed' => $swapped, 'near' => false, 'phrases' => $phrases];
            }
        }

        $other = array_map(fn (string $w) => array_values(array_unique(array_filter([...self::translit($w)], fn (string $v) => mb_strlen($v) >= 3))), $words);
        if (! in_array([], $other, true)) {
            $levels[] = ['fixed' => null, 'near' => true, 'phrases' => [array_map(fn (array $v) => array_map(self::escape(...), $v), $other)]];
        }

        if ($typos && count($words) <= 3 && array_filter($words, fn (string $w) => mb_strlen($w) >= 4) !== []) {
            $levels[] = ['fixed' => null, 'near' => true, 'phrases' => [array_map(self::typos(...), $words)]];
        }

        return $levels;
    }

    /**
     * Умова одного рівня.
     *
     * @template T of Model
     *
     * @param  Builder<T>  $query
     * @param  list<string>  $columns
     * @param  list<list<list<string>>>  $phrases
     */
    public static function where(Builder $query, array $columns, array $phrases): void
    {
        // SQLite (розробка й тести) не зводить регістр кирилиці — MariaDB робить це сама.
        $cased = $query->getConnection() instanceof SQLiteConnection;
        $query->where(function (Builder $any) use ($columns, $phrases, $cased) {
            foreach ($phrases as $words) {
                $any->orWhere(function (Builder $all) use ($columns, $words, $cased) {
                    foreach ($words as $variants) {
                        $variants = $cased ? array_values(array_unique([...$variants, ...array_map(mb_ucfirst(...), $variants)])) : $variants;
                        $all->where(function (Builder $one) use ($columns, $variants) {
                            foreach ($columns as $column) {
                                foreach ($variants as $variant) {
                                    $one->orWhere($column, 'like', '%'.$variant.'%');
                                }
                            }
                        });
                    }
                });
            }
        });
    }

    /**
     * Для каталогів: накладає перший рівень, на якому в цьому ж запиті (з його фільтрами) щось є.
     *
     * @template T of Model
     *
     * @param  Builder<T>  $query
     * @param  list<string>  $columns
     */
    public static function apply(Builder $query, array $columns, ?string $term): void
    {
        $levels = self::levels(trim((string) $term));
        if ($levels === []) {
            return;
        }
        foreach ($levels as $level) {
            $try = (clone $query)->reorder();
            self::where($try, $columns, $level['phrases']);
            if ($try->exists()) {
                self::where($query, $columns, $level['phrases']);

                return;
            }
        }
        self::where($query, $columns, $levels[0]['phrases']);
    }

    /**
     * Спершу назви, що починаються із запиту, далі — де він є цілком, потім решта.
     *
     * @template T of Model
     *
     * @param  Builder<T>  $query
     * @param  'name'|'title'  $column
     */
    public static function rank(Builder $query, string $column, string $term): void
    {
        $safe = self::escape(trim($term));
        $query->orderByRaw($column === 'name'
            ? 'case when name like ? then 0 when name like ? then 1 else 2 end'
            : 'case when title like ? then 0 when title like ? then 1 else 2 end', [$safe.'%', '%'.$safe.'%']);
    }

    /** @return list<string> */
    private static function words(string $term): array
    {
        // Крапки, дефіси й апострофи лишаємо: «S.T.A.L.K.E.R.», «Counter-Strike», «сім’я».
        $clean = (string) preg_replace('/[^\p{L}\p{N}.\'’_@#+-]+/u', ' ', mb_strtolower($term));

        return array_slice(array_values(array_filter(explode(' ', trim($clean)), fn (string $w) => $w !== '')), 0, self::MAX_WORDS);
    }

    /**
     * Слово й воно без відмінкового закінчення.
     *
     * @return list<string>
     */
    private static function forms(string $word): array
    {
        $forms = [self::escape($word)];
        if (mb_strlen($word) >= 5 && preg_match('/^[\p{Cyrillic}\'’]+$/u', $word)) {
            foreach (self::ENDINGS as $ending) {
                if (str_ends_with($word, $ending) && mb_strlen($word) - mb_strlen($ending) >= 4) {
                    $forms[] = self::escape(mb_substr($word, 0, -mb_strlen($ending)));
                    break;
                }
            }
        }

        return $forms;
    }

    /**
     * «petro» ↔ «петро». Зворотний напрям дає два варіанти: «г» пишуть і як h, і як g.
     *
     * @return list<string>
     */
    private static function translit(string $word): array
    {
        if (preg_match('/^\p{Cyrillic}+$/u', $word)) {
            $latin = strtr($word, self::TRANSLIT);

            return [$latin, str_replace('h', 'g', $latin), str_replace(['kh', 'ts', 'yi', 'ye'], ['h', 'c', 'i', 'e'], $latin)];
        }
        if (preg_match('/^[a-z]+$/', $word)) {
            $map = array_flip(array_filter(self::TRANSLIT, fn (string $v) => $v !== ''));
            $map['i'] = 'і';
            $map['g'] = 'г';
            $map['c'] = 'к';
            $map['w'] = 'в';
            $cyrillic = strtr($word, $map);

            return [$cyrillic, str_replace('і', 'и', $cyrillic), strtr($cyrillic, ['и' => 'і'])];
        }

        return [];
    }

    /**
     * Одна помилка в слові: інша, пропущена, зайва буква чи дві переставлені. «_» у LIKE — будь-який знак.
     *
     * @return list<string>
     */
    private static function typos(string $word): array
    {
        $chars = mb_str_split(mb_substr($word, 0, 14));
        $count = count($chars);
        $variants = [self::escape($word)];
        if ($count < 4) {
            return $variants;
        }
        $join = fn (array $list) => implode('', array_map(fn (string $c) => $c === "\0" ? '_' : self::escape($c), $list));
        for ($i = 0; $i < $count; $i++) {
            $variants[] = $join([...array_slice($chars, 0, $i), "\0", ...array_slice($chars, $i + 1)]);
            if ($i > 0) {
                $variants[] = $join([...array_slice($chars, 0, $i), "\0", ...array_slice($chars, $i)]);
                $swap = $chars;
                [$swap[$i - 1], $swap[$i]] = [$swap[$i], $swap[$i - 1]];
                $variants[] = $join($swap);
            }
            if ($count >= 5) {
                $variants[] = $join([...array_slice($chars, 0, $i), ...array_slice($chars, $i + 1)]);
            }
        }

        return array_values(array_unique($variants));
    }

    private static function escape(string $value): string
    {
        return str_replace(['\\', '%', '_'], ['\\\\', '\%', '\_'], $value);
    }
}
