// Стартовий бот GameCon: HTTP-сервер для взаємодій (/interactions) і подій (/events).
import { createServer } from 'node:http';
import { buttons, handlers } from './commands.js';
import { EPHEMERAL, Reply, verifyInteraction, verifyWebhook } from './gamecon.js';

const PORT = Number(process.env.PORT ?? 3000);

const readBody = (req) =>
    new Promise((resolve, reject) => {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', reject);
    });

const json = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
};

async function onInteraction(interaction) {
    if (interaction.type === 1) return { type: Reply.PONG };
    if (interaction.type === 2) {
        const handler = handlers[interaction.data.name];
        if (handler) return handler(interaction);
    }
    if (interaction.type === 3) {
        const [action, arg] = String(interaction.data.custom_id).split(':');
        if (buttons[action]) return buttons[action](interaction, arg);
    }
    return { type: Reply.MESSAGE, data: { content: 'Невідома команда.', flags: EPHEMERAL } };
}

// Події з вебхука: MESSAGE_CREATE, GUILD_CREATE тощо (увімкніть потрібні в картці застосунку).
async function onEvent(event) {
    if (event.event === 'GUILD_CREATE') console.log('Бота додали в групу', event.data.name);
}

createServer(async (req, res) => {
    try {
        if (req.method === 'POST' && req.url === '/interactions') {
            const raw = await readBody(req);
            const ok = verifyInteraction(raw, req.headers['x-signature-ed25519'], req.headers['x-signature-timestamp'], process.env.GAMECON_PUBLIC_KEY);
            if (!ok) return json(res, 401, { error: 'bad signature' });
            return json(res, 200, await onInteraction(JSON.parse(raw.toString('utf8'))));
        }
        if (req.method === 'POST' && req.url === '/events') {
            const raw = await readBody(req);
            const ok = verifyWebhook(raw.toString('utf8'), req.headers['x-gamecon-signature'], req.headers['x-gamecon-timestamp'], process.env.GAMECON_WEBHOOK_SECRET);
            if (!ok) return json(res, 401, { error: 'bad signature' });
            res.writeHead(204).end(); // відповідаємо одразу, обробляємо після
            return void onEvent(JSON.parse(raw.toString('utf8'))).catch(console.error);
        }
        if (req.method === 'GET' && req.url === '/health') return json(res, 200, { ok: true });
        json(res, 404, { error: 'not found' });
    } catch (error) {
        console.error(error);
        json(res, 500, { error: 'internal' });
    }
}).listen(PORT, () => console.log(`Бот слухає :${PORT}`));
