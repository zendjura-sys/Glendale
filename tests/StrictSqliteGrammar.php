<?php

namespace Tests;

use Illuminate\Database\Query\Grammars\SQLiteGrammar;

/**
 * SQLite вважає невідомий стовпець у подвійних лапках звичайним текстом: `where "user_id" = 6` мовчки
 * нічого не знаходить, а на MariaDB це «Unknown column» і 500. У зворотних лапках поблажки немає —
 * помилка в назві падає вже в тесті.
 */
class StrictSqliteGrammar extends SQLiteGrammar
{
    protected function wrapValue($value)
    {
        return $value === '*' ? $value : '`'.str_replace('`', '``', $value).'`';
    }
}
