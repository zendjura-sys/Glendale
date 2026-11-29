import { spawn } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { app, BrowserWindow, desktopCapturer, globalShortcut, ipcMain, Menu, nativeImage, Notification, screen, session as session_, Tray } from 'electron';
import { loadCore } from './native';
import { Session } from './session';
import { registerStudio } from './studio';
import { isModuleId as isModule, type Mode, type ModuleId, WindowManager } from './windows';

/**
 * Установник Squirrel (як у Discord): під час встановлення, оновлення й видалення Windows запускає
 * програму з --squirrel-*; створюємо чи прибираємо ярлики (Пуск, робочий стіл) і одразу виходимо.
 */
function handleSquirrel(): boolean {
    const command = process.platform === 'win32' ? process.argv[1] : undefined;
    if (!command?.startsWith('--squirrel-')) return false;
    const update = join(dirname(process.execPath), '..', 'Update.exe');
    const exe = basename(process.execPath);
    const run = (args: string[]): void => {
        spawn(update, args, { detached: true }).on('close', () => app.quit());
    };
    if (command === '--squirrel-install' || command === '--squirrel-updated') run(['--createShortcut', exe]);
    else if (command === '--squirrel-uninstall') run(['--removeShortcut', exe]);
    else app.quit();
    return true;
}

const squirrel = handleSquirrel();
// Один екземпляр: другий запуск лише показує вже відкрите вікно.
if (!squirrel && !app.requestSingleInstanceLock()) app.quit();

const core = loadCore();
let store: InstanceType<typeof core.Store>;
let session: Session;
let windows: WindowManager;
let tray: Tray | null = null;
/** Гра на передньому плані (з ядра) — підпис до скриншота. */
let currentGame: string | null = null;

/** Налаштування програми: оверлей, автозапуск і модулі, які людина сама обрала (з увімкнених їй розділів). */
type Settings = { overlay: 'auto' | 'always' | 'off'; launchAtLogin: boolean; modules: ModuleId[]; sizes?: Record<string, 's' | 'm' | 'l'> };
const defaults: Settings = { overlay: 'auto', launchAtLogin: false, modules: ['feed', 'messenger', 'friends', 'activity'] };
const settings = (): Settings => ({ ...defaults, ...((store.get('settings') as Partial<Settings> | null) ?? {}) });

function registerIpc(): void {
    // Вікно.
    ipcMain.handle('window:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
    ipcMain.handle('window:toggle-maximize', (e) => {
        const win = BrowserWindow.fromWebContents(e.sender);
        if (win) win.isMaximized() ? win.unmaximize() : win.maximize();
    });
    ipcMain.handle('window:close', (e) => {
        const win = BrowserWindow.fromWebContents(e.sender);
        // Хрестик головного вікна — у трей: чати, дзвінки й оверлей працюють далі.
        if (win === windows.main) win?.hide();
        else win?.close();
    });

    // Режими й віджети.
    ipcMain.handle('layout:state', () => windows.snapshot());
    ipcMain.handle('layout:mode', (_e, mode: Mode) => windows.setMode(mode === 'widgets' ? 'widgets' : 'unified'));
    ipcMain.handle('layout:detach', (_e, id: unknown) => isModule(id) && windows.detach(id));
    ipcMain.handle('layout:toggle', (_e, id: unknown) => isModule(id) && windows.toggleWidget(id));
    ipcMain.handle('layout:hide', (_e, id: unknown) => isModule(id) && windows.hideWidget(id));
    ipcMain.handle('layout:pin', (_e, id: unknown, on: boolean) => isModule(id) && windows.pin(id, !!on));
    ipcMain.handle('layout:reset', () => windows.resetLayout());

    // Сесія й API (токен лише в Main).
    ipcMain.handle('session:signed-in', () => session.signedIn);
    ipcMain.handle('session:save', (_e, token: string) => {
        session.save(String(token));
        windows.broadcast('session', true);
    });
    ipcMain.handle('session:logout', async () => {
        await session.request('POST', '/api/v1/logout');
        session.clear();
        windows.broadcast('session', false);
    });
    ipcMain.handle('api', (_e, method: string, path: string, body?: unknown) => {
        if (typeof path !== 'string' || !path.startsWith('/api/')) return { ok: false, status: 400, message: 'Недозволений запит.' };
        return session.request(String(method).toUpperCase(), path, body);
    });

    ipcMain.handle('api:blob', (_e, path: string) => (typeof path === 'string' ? session.blob(path) : null));
    // Перехід на сторінку з віджета: показуємо єдине вікно й відкриваємо там сторінку.
    ipcMain.handle('nav:open', (_e, path: string) => {
        if (typeof path !== 'string' || !path.startsWith('/')) return;
        if (windows.mode === 'widgets') windows.setMode('unified');
        else windows.showMain();
        const send = (): void => void windows.main?.webContents.send('nav:go', path);
        if (windows.main?.webContents.isLoading()) windows.main.webContents.once('did-finish-load', send);
        else send();
    });

    // Синхронізація: подія з одного вікна (нове повідомлення, лайк) — в усі інші.
    ipcMain.on('sync', (e, topic: string, payload: unknown) => windows.broadcast('sync', { topic, payload }, e.sender));

    // Сховище студії (сцени, джерела, мікшер, вихід) — у Rust-ядрі, ключі лише з префіксом studio.
    ipcMain.handle('store:get', (_e, key: string) => (String(key).startsWith('studio') ? store.get(String(key)) : null));
    ipcMain.handle('store:set', (_e, key: string, value: unknown) => {
        if (String(key).startsWith('studio')) store.set(String(key), value);
    });

    // Голосові кімнати: модуль просить зайти — вікно дзвінка бере кімнату й підключається.
    let callRoom: unknown = null;
    ipcMain.handle('call:join', (_e, room: unknown) => {
        callRoom = room;
        const fresh = !windows.call || windows.call.isDestroyed();
        windows.openCall();
        if (!fresh) windows.call?.webContents.send('call:room', room);
    });
    ipcMain.handle('call:room', () => callRoom);
    ipcMain.handle('call:left', () => {
        callRoom = null;
        windows.broadcast('call:state', null);
    });
    ipcMain.on('call:state', (_e, state: unknown) => windows.broadcast('call:state', state));

    // Налаштування програми.
    ipcMain.handle('settings:get', () => settings());
    ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => {
        const next = { ...settings(), ...patch, modules: (patch.modules ?? settings().modules).filter(isModule) };
        store.set('settings', next);
        app.setLoginItemSettings({ openAtLogin: next.launchAtLogin, args: ['--hidden'] });
        if (next.overlay === 'always') windows.setGameOverlay(true);
        if (next.overlay === 'off') windows.setGameOverlay(false);
        windows.broadcast('settings', next);
        windows.broadcast('state', windows.snapshot());
        return next;
    });
}

/** Ігровий оверлей і статус «Граю»: раз на 3 с ядро дивиться, що на передньому плані. */
function watchGames(): void {
    let current: string | null = null;
    let ticks = 0;
    setInterval(() => {
        const game = core.foregroundGame(process.pid);
        const mode = settings().overlay;
        windows.setGameOverlay(mode === 'always' || (mode === 'auto' && game !== null));
        ticks++;
        // Друзям — що за гра (сервер розпізнає гру чи сервер з каталогу); зміна — одразу, інакше раз на ~15 с.
        currentGame = game;
        if (session.signedIn && (game !== current || (game !== null && ticks % 5 === 0))) {
            current = game;
            void session.request('POST', '/api/v1/me/playing/pc', { title: game });
            windows.broadcast('game', game);
        }
    }, 3000);
}

/**
 * Скриншот із гри (Ctrl+Shift+S, діє й у грі): знімок екрана, на якому курсор, у повній роздільності →
 * альбом «Скрини з гри» з назвою гри. Сповіщення: клік відкриває альбом, звідти — у чат чи допис.
 */
async function captureGameShot(): Promise<void> {
    if (!session.signedIn) return;
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const size = { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size }).catch(() => []);
    const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
    if (!source || source.thumbnail.isEmpty()) {
        new Notification({ title: 'GameCon', body: 'Не вдалося зробити знімок екрана.' }).show();
        return;
    }
    const jpeg = source.thumbnail.toJPEG(92);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const res = await session.request('POST', '/api/v1/me/game-shots', {
        __form: true,
        fields: { game: currentGame },
        files: [{ field: 'shot', name: `gamecon-${stamp}.jpg`, type: 'image/jpeg', data: jpeg }],
    });
    if (!res.ok) {
        new Notification({ title: 'Скриншот не збережено', body: res.message }).show();
        return;
    }
    const albumId = (res.data as { album_id?: number } | null)?.album_id;
    const note = new Notification({
        title: 'Скриншот збережено',
        body: currentGame ? `${currentGame} · альбом «Скрини з гри»` : 'Альбом «Скрини з гри»',
        icon: nativeImage.createFromBuffer(jpeg).resize({ width: 256 }),
        silent: true,
    });
    note.on('click', () => {
        windows.setMode('unified');
        if (albumId) windows.main?.webContents.send('nav:go', `/albums/${albumId}`);
    });
    note.show();
    windows.broadcast('sync', { topic: 'photos', payload: { albumId } });
}

function createTray(): void {
    const icon = nativeImage.createFromPath(join(__dirname, '../../resources/icon.png'));
    tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
    tray.setToolTip('GameCon');
    const menu = (): Menu =>
        Menu.buildFromTemplate([
            { label: 'Відкрити GameCon', click: () => windows.setMode('unified') },
            { label: 'Режим віджетів', type: 'checkbox', checked: windows.mode === 'widgets', click: (i) => windows.setMode(i.checked ? 'widgets' : 'unified') },
            { label: 'Скриншот гри (Ctrl+Shift+S)', click: () => void captureGameShot() },
            { type: 'separator' },
            { label: 'Оверлей у грі: авто', type: 'radio', checked: settings().overlay === 'auto', click: () => store.set('settings', { ...settings(), overlay: 'auto' }) },
            { label: 'Оверлей завжди поверх', type: 'radio', checked: settings().overlay === 'always', click: () => store.set('settings', { ...settings(), overlay: 'always' }) },
            { label: 'Без оверлею', type: 'radio', checked: settings().overlay === 'off', click: () => store.set('settings', { ...settings(), overlay: 'off' }) },
            { type: 'separator' },
            { label: 'Вийти', click: () => app.exit(0) },
        ]);
    tray.setContextMenu(menu());
    tray.on('click', () => windows.setMode('unified'));
    tray.on('right-click', () => tray?.setContextMenu(menu()));
}

/** Глобальні клавіші (діють і в грі): показати GameCon, перемкнути режим віджетів. */
function registerHotkeys(): void {
    globalShortcut.register('CommandOrControl+Shift+G', () => windows.setMode('unified'));
    // Мікрофон у голосовій кімнаті — і просто з гри.
    globalShortcut.register('CommandOrControl+Shift+M', () => windows.call?.webContents.send('call:toggle-mute'));
    globalShortcut.register('CommandOrControl+Shift+S', () => void captureGameShot());
    globalShortcut.register('CommandOrControl+Shift+O', () => windows.setMode(windows.mode === 'widgets' ? 'unified' : 'widgets'));
}

// Другий запуск: «GameCon.exe --shot» (макрос, Stream Deck) — лише скриншот гри, інакше показати вікно.
app.on('second-instance', (_e, argv) => {
    if (argv.includes('--shot')) void captureGameShot();
    else windows?.setMode('unified');
});

app.whenReady().then(() => {
    if (squirrel) return;
    // Демонстрація екрана в дзвінках (getDisplayMedia): весь основний екран зі звуком системи.
    session_.defaultSession.setDisplayMediaRequestHandler((_req, done) => {
        void desktopCapturer.getSources({ types: ['screen'] }).then(
            (sources) => done(sources[0] ? { video: sources[0], audio: process.platform === 'win32' ? 'loopback' : undefined } : {}),
            () => done({}),
        );
    });
    // Плеєри кіно (Kodik, Videoseed…) перевіряють, з якого сайту їх вбудовано: для них програма — це GameCon.
    session_.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://*/*'] }, (details, done) => {
        if (details.resourceType === 'subFrame' && !details.requestHeaders.Referer) details.requestHeaders.Referer = 'https://gamecon.online/';
        done({ requestHeaders: details.requestHeaders });
    });
    store = new core.Store(join(app.getPath('userData'), 'core'));
    session = new Session(store);
    windows = new WindowManager(core, store, () => settings().modules, join(__dirname, '../preload/index.js'), process.env.ELECTRON_RENDERER_URL, join(__dirname, '../renderer/index.html'));
    registerIpc();
    registerStudio(() => windows.openStudio());
    createTray();
    registerHotkeys();
    watchGames();
    const hidden = process.argv.includes('--hidden');
    if (windows.mode === 'widgets') windows.setMode('widgets');
    else if (!hidden) windows.showMain();
    // --open=/families/<slug>: одразу відкрити сторінку в програмі (ярлики, сповіщення).
    const deep = process.argv.find((a) => a.startsWith('--open='))?.slice(7);
    if (deep?.startsWith('/')) windows.main?.webContents.once('did-finish-load', () => setTimeout(() => windows.main?.webContents.send('nav:go', deep), 1500));
    // --studio: одразу відкрити студію LiveCast (ярлик «GameCon Студія»).
    if (process.argv.includes('--studio')) windows.openStudio();
    if (process.argv.includes('--shot')) setTimeout(() => void captureGameShot(), 3000);
});

app.on('will-quit', () => globalShortcut.unregisterAll());
// Програма живе в треї — закриття всіх вікон не завершує її.
app.on('window-all-closed', () => undefined);
