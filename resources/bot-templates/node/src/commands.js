// Команди бота: опис для реєстрації (npm run register) і обробники.
// Додайте свою команду: опис у definitions і функцію в handlers — і знову npm run register.
import { api, EPHEMERAL, Reply } from './gamecon.js';

export const definitions = [
    { name: 'ping', description: 'Перевірити, що бот живий' },
    {
        name: 'roll',
        description: 'Кинути кубик',
        options: [{ name: 'sides', description: 'Скільки граней (2–100)', type: 4, required: false }],
    },
    {
        name: 'mute',
        description: 'Тимчасово заборонити писати (потрібне право тайм-ауту)',
        options: [
            { name: 'user', description: 'Кого', type: 6, required: true },
            { name: 'minutes', description: 'На скільки хвилин', type: 4, required: true },
            { name: 'reason', description: 'Причина', type: 3, required: false },
        ],
    },
];

const option = (interaction, name) => interaction.data.options?.find((o) => o.name === name)?.value;
const rollButton = (sides) => [
    { type: 1, components: [{ type: 2, style: 1, label: 'Ще раз', custom_id: `roll:${sides}` }] },
];

export const handlers = {
    ping: () => ({ type: Reply.MESSAGE, data: { content: 'Понг! 🏓', flags: EPHEMERAL } }),

    roll: (interaction) => {
        const sides = Math.min(100, Math.max(2, Number(option(interaction, 'sides') ?? 6)));
        const value = 1 + Math.floor(Math.random() * sides);
        return { type: Reply.MESSAGE, data: { content: `🎲 ${value} (d${sides})`, components: rollButton(sides) } };
    },

    // Модерація: PATCH /guilds/{id}/members/{id}. Бот не може обмежити власника чи адміністраторів.
    mute: async (interaction) => {
        if (!interaction.guild_id) {
            return { type: Reply.MESSAGE, data: { content: 'Лише в групах.', flags: EPHEMERAL } };
        }
        const userId = option(interaction, 'user');
        const minutes = Math.min(40320, Math.max(1, Number(option(interaction, 'minutes'))));
        const reason = option(interaction, 'reason') ?? `від ${interaction.member.user.global_name}`;
        const until = new Date(Date.now() + minutes * 60_000).toISOString();
        try {
            await api('PATCH', `/guilds/${interaction.guild_id}/members/${userId}`, { communication_disabled_until: until }, reason);
            return { type: Reply.MESSAGE, data: { content: `Готово: тайм-аут на ${minutes} хв.`, flags: EPHEMERAL } };
        } catch {
            return { type: Reply.MESSAGE, data: { content: 'Не вийшло: перевірте права бота.', flags: EPHEMERAL } };
        }
    },
};

/** Кнопки: custom_id виду "дія:параметр". */
export const buttons = {
    roll: (interaction, sides) => {
        const value = 1 + Math.floor(Math.random() * Number(sides));
        return { type: Reply.UPDATE, data: { content: `🎲 ${value} (d${sides})`, components: rollButton(sides) } };
    },
};
