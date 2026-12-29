// Бот через шлюз реального часу: без власного сервера й публічної адреси — підійде домашній ПК чи VDS без домену.
// У порталі НЕ задавайте Interactions Endpoint URL і не вмикайте конструктор: тоді команди приходять сюди.
import { buttons, handlers } from './commands.js';
import { Client, EPHEMERAL, Reply } from './gamecon.js';

const client = new Client();

client.on('ready', (me) => console.log(`Бот ${me.username} на зв’язку`));
client.on('reconnecting', (ms) => console.log(`Зв’язок обірвався, перепідключення через ${ms} мс`));
client.on('error', (error) => console.error(error));

// Ті самі обробники команд і кнопок, що й для HTTP-режиму (src/index.js).
client.on('interaction', async (interaction) => {
    let response = { type: Reply.MESSAGE, data: { content: 'Невідома команда.', flags: EPHEMERAL } };
    if (interaction.type === 2 && handlers[interaction.data.name]) {
        response = await handlers[interaction.data.name](interaction);
    } else if (interaction.type === 3) {
        const [action, arg] = String(interaction.data.custom_id).split(':');
        if (buttons[action]) response = await buttons[action](interaction, arg);
    }
    await interaction.respond(response);
});

// Повідомлення: текст бачите в ЛС і коли бота згадали; у всіх каналах — з наміром MESSAGE_CONTENT у порталі.
client.on('messageCreate', async (message) => {
    if (message.author?.bot) return;
    if (message.content?.trim().toLowerCase() === '!ping') await client.reply(message, 'Понг! 🏓');
});

client.on('guildCreate', (guild) => console.log('Бота додали в групу', guild.name));

client.login().catch((error) => {
    console.error(error);
    process.exit(1);
});
