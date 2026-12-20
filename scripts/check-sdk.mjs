// Перевіряємо саме файл, який завантажує інтегратор. Мережевих запитів немає.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const catalog = JSON.parse(
    execFileSync(
        'php',
        [
            '-r',
            String.raw`
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
echo json_encode(App\Support\Developer\ApiCatalog::reference(), JSON_THROW_ON_ERROR);
`,
        ],
        { encoding: 'utf8' },
    ),
);
const pending = new Set(
    catalog.operations
        .filter(
            (op) =>
                op.access === 'Bearer' ||
                Object.hasOwn(catalog.scopes, op.access),
        )
        .map((op) => op.method + ' ' + op.path),
);
const count = pending.size;
const calls = [];
let invoked;
const methods = new Map(
    catalog.operations.map((op) => [op.method + ' ' + op.path, op.sdk_method]),
);
const browser = {
    window: {},
    navigator: { language: 'uk' },
    URLSearchParams,
    fetch: async (url, options) => {
        assert.equal(options.headers.Authorization, 'Bearer test-token');
        const { pathname, searchParams } = new URL(url);
        assert.ok(pathname.startsWith(catalog.base));
        const method = options.method ?? 'GET';
        const path = pathname.slice(catalog.base.length - 1);
        const operation = [...pending].find((key) =>
            new RegExp('^' + key.replace(/\{\w+\}/g, '[^/]+') + '$').test(
                method + ' ' + path,
            ),
        );
        assert.ok(operation, method + ' ' + path);
        assert.equal(methods.get(operation), invoked, operation);
        pending.delete(operation);
        calls.push({
            query: Object.fromEntries(searchParams),
            body: options.body && JSON.parse(options.body),
        });
        return { ok: true, status: 200, json: async () => ({ data: [] }) };
    },
};
runInNewContext(readFileSync('resources/sdk/gamecon-sdk.js', 'utf8'), browser);
const sdk = browser.window.GameConSDK;
assert.equal(sdk.version, catalog.version);
assert.throws(() => sdk.client({ token: '' }));
function track(target, prefix = '') {
    return new Proxy(target, {
        get(object, key) {
            const value = object[key];
            if (typeof value !== 'function')
                return track(value, prefix + key + '.');
            return (...args) => {
                invoked = prefix + key;
                return value.apply(object, args);
            };
        },
    });
}
const client = track(sdk.client({ token: 'test-token' }));
await client.account.me();
await client.account.userinfo();
await client.account.profile('player');
await client.account.friends('abc+/=', 10);
assert.deepEqual(calls.at(-1).query, { cursor: 'abc+/=', per_page: '10' });
await client.account.notifications();
await client.account.setStatus('game', 7, 'Рейд', 3);
await client.account.clearStatus();
await client.posts.list();
await client.posts.create('Тест', 'friends');
assert.deepEqual(calls.at(-1).body, { body: 'Тест', visibility: 'friends' });
await client.capabilities();
await client.groups.forum(2, { q: 'А & Б', sort: 'top' });
assert.deepEqual(calls.at(-1).query, { page: '2', q: 'А & Б', sort: 'top' });
await client.groups.list();
await client.groups.clanMembers(1);
await client.groups.familyMembers(1);
await client.groups.manageClanMember(1, 2, 'rank', 3);
await client.chat.conversations();
await client.chat.messages(7, 123);
await client.chat.search(7, 'план + 50%', 'file');
assert.deepEqual(calls.at(-1).query, { q: 'план + 50%', type: 'file' });
await client.chat.send(7, 'Привіт');
await client.chat.direct('player');
await client.joinVoice('room');
await client.music.now();
await client.music.command('pause');
await client.overlay.get();
await client.overlay.save({ enabled: false });
await client.overlay.reset();
await client.onlineFriends();
await client.setPresence('У грі');
await client.invite('player', 'room', undefined, 'Привіт');
assert.equal(calls.at(-1).body.message, 'Привіт');
await client.achievements();
await client.unlockAchievement('first');
await client.leaderboard('time', { friends: false, order: 'asc' });
assert.deepEqual(calls.at(-1).query, { friends: '0', order: 'asc' });
await client.submitScore('time', 10, 'asc');
assert.equal(calls.at(-1).body.order, 'asc');
assert.deepEqual([...pending], []);
console.log(
    `SDK ${sdk.version}: ${count} OAuth operations checked against ${catalog.operations.length} registered routes.`,
);
