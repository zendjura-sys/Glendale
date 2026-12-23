<?php

namespace App\Support;

/**
 * Прибирає особисте й секретне з тексту перед відправленням у сторонній сервіс (ШІ):
 * пошту, телефони, картки, IBAN, токени, паролі, IP і посилання з ключами.
 * Краще сховати зайве, ніж пропустити: порядок і код замовлення лишаються, довгі числа зникають.
 */
final class PersonalData
{
    public static function mask(string $text): string
    {
        // Невидимі знаки могли б розірвати номер чи пошту навпіл.
        $text = self::replace('/\p{Cf}+/u', '', $text);
        $text = self::replaceWith('~\b[a-z][a-z0-9+.\-]*://[^\s<>"\'«»]+~iu', self::link(...), $text);
        $text = self::replaceWith('~(?<![\w@.\-])(?:[\p{L}\d\-]+\.)+\p{L}{2,}(?::\d+)?[/?][^\s<>"\'«»]*~u', self::link(...), $text);
        $text = self::replace('/[\w.+\-]+@[\w\-]+(?:\.[\w\-]+)+/u', '[пошта]', $text);
        // «пароль: …», «код 123456», «token=…».
        $text = self::replace('/(?<!\p{L})(парол\p{L}*|пін(?:-?код)?|pin|cvv2?|cvc2?|код\p{L}*|ключ\p{L}*|токен\p{L}*|password|pass|token|secret|api[ _\-]?key|code)(\s*[:=]\s*|\s+[\-–—]\s+)\S+/iu', '$1: [приховано]', $text);
        $text = self::replace('/(?<!\p{L})(парол\p{L}*|пін(?:-?код)?|pin|cvv2?|cvc2?|код\p{L}*|ключ\p{L}*|токен\p{L}*|password|pass|token|secret|code)\s+(?=\S*\d)\S{3,}/iu', '$1 [приховано]', $text);
        $text = self::replace('/\bBearer\s+\S+/iu', '[токен]', $text);
        $text = self::replaceWith('/(?<![\w:.])[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?:\.\d{1,3}){0,3}(?![\w:])/iu',
            fn (array $m) => filter_var($m[0], FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) !== false ? '[IP]' : $m[0], $text);
        $text = self::replace('/(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?::\d+)?(?![\d.]\d)/u', '[IP]', $text);
        $text = self::replace('/\bUA(?:[ \-]?\d){27}\b/iu', '[рахунок]', $text);
        // Картка повністю або вже з зірочками.
        $text = self::replace('/(?<![\w])\d{4}[ \-]?\d{2}[\d*xх•]{2}[ \-]?[*xх•]{4}[ \-]?\d{4}(?!\w)/iu', '[картка]', $text);
        $text = self::replace('/(?<![\w+])\d(?:[ \-]?\d){12,18}(?!\w)/u', '[картка]', $text);
        // Токени: довгі рядки, де змішано літери й цифри (JWT, ключі API, UUID).
        $text = self::replace('/(?<![\w\-])(?=[\w\-.|~+\/=]*\d)(?=[\w\-.|~+\/=]*[A-Za-z])[A-Za-z0-9_\-.|~+\/=]{20,}/u', '[токен]', $text);
        $text = self::replace('/(?<![\w])\+\s?\d(?:[\s().\-]{0,3}\d){7,14}(?!\w)/u', '[телефон]', $text);
        $text = self::replace('/(?<![\w])\(?(?:38)?[\s\-(]{0,2}0\d{2}\)?(?:[\s\-.]{0,2}\d){7}(?!\w)/u', '[телефон]', $text);
        $text = self::replace('/(?<![\w])(?:\d{1,2}[\s\-])?\(?\d{3}\)?[\s\-]\d{3}[\s\-]\d{2}[\s\-]?\d{2}(?!\w)/u', '[телефон]', $text);

        return self::replace('/(?<!\w)\d{9,}(?!\w)/u', '[номер]', $text);
    }

    /**
     * Від посилання лишаються сайт і розділ; логін, параметри, якір і схожі на ключ частини шляху — геть.
     *
     * @param  array<int|string, string>  $match
     */
    private static function link(array $match): string
    {
        $url = rtrim($match[0], '.,;:!)]');
        $tail = substr($match[0], strlen($url));
        preg_match('~^([a-z][a-z0-9+.\-]*://)?(?:[^/?#]*@)?([^/?#]*)([^?#]*)(.*)$~isu', $url, $p);
        $host = $p[2] ?? '';
        if (filter_var(self::replace('/:\d+$/', '', trim($host, '[]')), FILTER_VALIDATE_IP) !== false) {
            $host = '[IP]';
        }
        $path = implode('/', array_map(
            fn (string $part) => preg_match('/^(?=.*\d)[\w\-.~%=]{12,}$/u', $part) === 1 || mb_strlen($part) >= 40 ? '[ключ]' : $part,
            explode('/', $p[3] ?? ''),
        ));

        return ($p[1] ?? '').$host.$path.(($p[4] ?? '') !== '' ? '?[приховано]' : '').$tail;
    }

    private static function replace(string $pattern, string $to, string $text): string
    {
        // Зламаний текст (не UTF-8) перевірити неможливо, тож не віддаємо його зовсім.
        return preg_replace($pattern, $to, $text) ?? '[текст приховано]';
    }

    /**
     * @param  callable(array<int|string, string>): string  $to
     */
    private static function replaceWith(string $pattern, callable $to, string $text): string
    {
        return preg_replace_callback($pattern, $to, $text) ?? '[текст приховано]';
    }
}
