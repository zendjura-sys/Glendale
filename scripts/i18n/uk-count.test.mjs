// Українська множина (resources/js/lib/uk-count.ts): приклади й той самий список слів у застосунку.
// node --test scripts/i18n/uk-count.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { ukFill } from '../../resources/js/lib/uk-count.ts';

const CASES = [
    ['{n} балів', 2, '2 бали'],
    ['{n} балів', 1, '1 бал'],
    ['{n} балів', 11, '11 балів'],
    ['{n} балів', 112, '112 балів'],
    ['{n} балів', 24, '24 бали'],
    ['до {n} гравців', 4, 'до 4 гравців'],
    ['є в {n} друзів', 2, 'є в 2 друзів'],
    ['Через {n} днів', 3, 'Через 3 дні'],
    ['за {n} секунд', 1, 'за 1 секунду'],
    ['{n} гравці', 5, '5 гравців'],
    ['тривога в {n} регіонах', 1, 'тривога в 1 регіоні'],
    ['тривога в {n} регіонах', 5, 'тривога в 5 регіонах'],
    ['{n} нових багів', 3, '3 нові баги'],
    ['{n} пісень у GameCon', 21, '21 пісня у GameCon'],
    ['{n} глядачів', '1,2 тис.', '1,2 тис. глядачів'],
    ['{n} переглядів', '1 234', '1 234 перегляди'],
    ['{n} секунд тиші', 2, '2 секунди тиші'],
    ['{n} хв', 2, '2 хв'],
    ['за {n} прослуховувань', 1, 'за 1 прослуховування'],
];

for (const [text, n, expected] of CASES) {
    void test(expected, () => assert.equal(ukFill(text, { n }), expected));
}

void test('невідомий параметр лишається', () =>
    assert.equal(ukFill('{x} балів', { n: 1 }), '{x} балів'));

void test('список слів у застосунку той самий', () => {
    const words = (file) =>
        [
            ...fs
                .readFileSync(file, 'utf8')
                .matchAll(
                    /^\s+'?([^':\n]+)'?: [[(]?'([^']+)'(?:, '([^']+)')?/gmu,
                ),
        ].map((m) => m.slice(1).join('|'));
    const site = words('resources/js/lib/uk-count.ts');
    assert.ok(site.length > 40);
    assert.deepEqual(words('mobile/lib/uk_count.dart'), site);
});
