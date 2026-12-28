<?php

namespace App\Services\Moderation;

/**
 * Звести хитрі написання до звичайних: латинські літери й цифри серед кириличних («пи3да», «cyка»),
 * невидимі символи, слова по літерах («х у й»). Сам допис не змінюється — це лише для перевірки.
 */
class PlainWords
{
    private const LOOKALIKES = [
        'a' => 'а', 'b' => 'в', 'c' => 'с', 'e' => 'е', 'h' => 'н', 'i' => 'і', 'k' => 'к', 'm' => 'м', 'o' => 'о', 'p' => 'р', 't' => 'т', 'x' => 'х', 'y' => 'у',
        '0' => 'о', '3' => 'з', '4' => 'ч', '6' => 'б', '@' => 'а',
    ];

    /** Символ на символ: довжина та сама, тож знайдене місце можна замаскувати в справжньому тексті. */
    public static function sameLength(string $text): string
    {
        return (string) preg_replace_callback('/[\p{L}\p{N}@]+/u', function (array $m): string {
            $word = $m[0];
            // Чиста латиниця, ніки на кшталт «Alex2003» і числа лишаються як є.
            if (preg_match('/\p{Cyrillic}/u', $word) !== 1 || preg_match('/^\p{Cyrillic}+$/u', $word) === 1) {
                return $word;
            }

            return strtr(self::lower($word), self::LOOKALIKES);
        }, $text);
    }

    public static function of(string $text): string
    {
        // Невидимі символи, м’який перенос і знак наголосу.
        $text = (string) preg_replace('/[\x{AD}\x{200B}-\x{200F}\x{2060}\x{FEFF}\x{0301}]/u', '', $text);
        $text = self::sameLength(self::lower($text));

        // «х у й», «f.u.c.k» — щонайменше три окремі літери поспіль.
        return (string) preg_replace_callback('/(?<![\p{L}\p{N}])\p{L}(?:[ .\-_*]{1,2}\p{L}(?![\p{L}\p{N}])){2,}/u',
            fn (array $m) => (string) preg_replace('/[^\p{L}]/u', '', $m[0]), $text);
    }

    /** Нижній регістр без зміни довжини. */
    private static function lower(string $text): string
    {
        $lower = mb_strtolower($text);

        return mb_strlen($lower) === mb_strlen($text) ? $lower : $text;
    }
}
