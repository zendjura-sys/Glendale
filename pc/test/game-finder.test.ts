import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'gc-finder-')));
const dialog = { showOpenDialog: vi.fn() };
vi.mock('electron', () => ({
    app: { getPath: (name: string) => join(root, `home-${name}`), getFileIcon: () => Promise.reject(new Error('немає')) },
    dialog,
    shell: {},
}));
const { GameFinder } = await import('../src/main/game-finder');
const { OwnGames } = await import('../src/main/own-games');

afterAll(() => rmSync(root, { recursive: true, force: true }));
const put = (path: string): string => {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '');
    chmodSync(file, 0o755);
    return file;
};

describe.runIf(process.platform === 'linux')('пошук ігор без клієнта', () => {
    let data: Record<string, unknown>;
    let ask: ReturnType<typeof vi.fn<(title: string) => void>>;
    const make = (): InstanceType<typeof GameFinder> => {
        const store = { get: (k: string): unknown => data[k] ?? null, set: (k: string, v: unknown): void => void (data[k] = v) };
        const own = new OwnGames(store);
        return new GameFinder({ store, own, library: async () => [{ launcher: 'steam', key: '1', title: 'Уже є', dir: join(root, 'games/Є'), run: { uri: 'x' } }, ...(await own.list())], progress: () => undefined, ask });
    };
    beforeEach(() => {
        data = {};
        ask = vi.fn();
        for (const g of ['Є/a.sh', 'Перша/Перша.x86_64', 'Перша/UnityPlayer.so', 'Друга/Друга.x86_64']) put(`games/${g}`);
        dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [join(root, 'games')] });
    });

    it('нічого не додаємо без позначки; відхилене не повертається, доки не попросять', async () => {
        const finder = make();
        const first = await finder.find('folder', null);
        if (!first || 'error' in first) throw new Error('пошук');
        expect(first.items.map((g) => [g.title, g.folder, g.likely])).toEqual([
            ['Перша', 'Перша', true],
            ['Друга', 'Друга', false],
        ]);
        expect(JSON.stringify(first)).not.toContain(root);
        expect(data['games.own']).toBeUndefined();

        expect(finder.add([first.items[0].id, 'чужий номер'])).toEqual({ added: 1, skipped: 0 });
        expect(data['games.own']).toMatchObject([{ title: 'Перша', file: join(root, 'games/Перша/Перша.x86_64') }]);
        expect(await make().find('folder', null)).toEqual({ items: [], capped: false, hidden: 1 });
        finder.forgetRejected();
        expect(await finder.find('folder', null)).toMatchObject({ hidden: 0, items: [{ title: 'Друга' }] });
    });
    it('скасували вибір теки', async () => {
        dialog.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
        expect(await make().find('folder', null)).toBeNull();
    });
    it('питаємо один раз, після хвилини гри й лише про гру', async () => {
        const game = join(root, 'games/Перша/Перша.x86_64');
        const finder = make();
        await finder.watch(game, 'Перша™', 0);
        await finder.watch(game, 'Перша™', 59_000);
        expect(ask).not.toHaveBeenCalled();
        await finder.watch(game, 'Перша™', 61_000);
        await finder.watch(null, '', 62_000);
        await finder.watch(game, 'Перша™', 70_000);
        await finder.watch(game, 'Перша™', 200_000);
        expect(ask.mock.calls).toEqual([['Перша™']]);

        expect(await make().question()).toMatchObject({ title: 'Перша™', file: 'Перша.x86_64' });
        finder.answer(false);
        expect(await finder.question()).toBeNull();
        expect(await finder.find('folder', null)).toMatchObject({ hidden: 1 });

        await finder.watch(join(root, 'games/Друга/Друга.x86_64'), 'Відео', 0);
        await finder.watch(join(root, 'games/Друга/Друга.x86_64'), 'Відео', 90_000);
        expect(ask).toHaveBeenCalledTimes(1);
    });
});
