import { describe, expect, it } from 'vitest';
import { type BotCommand, missingRequired, optionValue, slashMatches } from '../src/renderer/src/components/BotSlash';

const bot = { name: 'Кубик' };
const commands: BotCommand[] = [
    { id: 1, name: 'roll', description: 'Кинути кубик', options: [{ name: 'sides', type: 4, required: true }], bot },
    { id: 2, name: 'rules', options: [], bot },
    { id: 3, name: 'help', bot },
];

describe('Меню «/» ботів на ПК', () => {
    it('показує команди за початком назви', () => {
        expect(slashMatches(commands, '/').map((c) => c.name)).toEqual(['roll', 'rules', 'help']);
        expect(slashMatches(commands, '/ro').map((c) => c.name)).toEqual(['roll']);
        expect(slashMatches(commands, '/RU').map((c) => c.name)).toEqual(['rules']);
        expect(slashMatches(commands, 'привіт /ro')).toEqual([]);
        expect(slashMatches(commands, '/ro\nще')).toEqual([]);
    });

    it('після пробілу лишає тільки точну назву', () => {
        expect(slashMatches(commands, '/roll 6').map((c) => c.name)).toEqual(['roll']);
        expect(slashMatches(commands, '/ro 6')).toEqual([]);
    });

    it('перетворює значення полів і перевіряє обов’язкові', () => {
        expect(optionValue({ name: 'n', type: 4 }, ' 6,7 ')).toBe(6);
        expect(optionValue({ name: 'n', type: 10 }, '2,5')).toBe(2.5);
        expect(optionValue({ name: 'b', type: 5 }, 'true')).toBe(true);
        expect(optionValue({ name: 's', type: 3 }, '  ')).toBeUndefined();
        expect(optionValue({ name: 'n', type: 4 }, 'abc')).toBe('abc');
        const options = commands[0].options ?? [];
        expect(missingRequired(options, {})).toBe(true);
        expect(missingRequired(options, { sides: 6 })).toBe(false);
    });
});
