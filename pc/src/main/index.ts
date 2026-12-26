import { configureCamera } from './camera-registry';
import { cameraPath } from './virtual-camera';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { app, BrowserWindow, desktopCapturer, shell, globalShortcut, ipcMain, Menu, nativeImage, Notification, powerMonitor, screen, session as session_, Tray } from 'electron';
import { cleanHotkeys, defaultHotkeys, HOTKEYS, type HotkeyAction, hotkeyConflict, type HotkeyState, normalizeHotkey } from './hotkeys';
import { loadCore } from './native';
import { hotkeyLabel } from './studio-hotkeys';
import { cpus, hostname, totalmem } from 'node:os';
import { RemoteLaunch } from './remote-launch';
import { type FoundGame, gameId, PlayClock, type PlayTimes, runningGame } from './launcher-files';
import { launchGame, openClientSite, scanGames } from './launchers';
import { OwnGames } from './own-games';
import { GameFinder } from './game-finder';
import { MetricsSampler } from './metrics';
import { pingServer } from './ping';
import { ChatOverlay } from './chat-overlay';
import { BASIC_SETTINGS, chatSettings, type ChatOverlaySettings, deepLink, dotPixels, FpsSession, freshRally, type GameProfile, gpuFromRenderer, isApiPath, isAppPath, newer, profileFor, type RallyNote, type Saver, savesPower, titleKey } from './pure';
import { joinSegments, type RawSegment, ReplayBuffer } from './replay';
import { API_ROOT } from './session';
import { Session } from './session';
import { Snip } from './snip';
import { registerStudio } from './studio';
import { registerBrowserSources } from './browser-source';
import { isModuleId as isModule, type Mode, type ModuleId, WindowManager } from './windows';

/**
 * Установник Squirrel (як у Discord): під час встановлення, оновлення й видалення Windows запускає
 * програму з --squirrel-*; створюємо чи прибираємо ярлики (Пуск, робочий стіл) і одразу виходимо.
 */
function handleSquirrel(): boolean {
    const command = process.platform === 'win32' ? process.argv[1] : undefined;
    if (!command?.startsWith('--squirrel-')) return false;
    try {
        if (command === '--squirrel-install' || command === '--squirrel-updated') configureCamera(cameraPath());
        if (command === '--squirrel-uninstall') configureCamera(null);
    } catch { /* Retry registration on explicit camera start. */ }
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
/** Режим стримера активний — приходить із вікон програми (`sync: streamer`). */
let streamerActive = false;
let store: InstanceType<typeof core.Store>;
let session: Session;
let windows: WindowManager;
let tray: Tray | null = null;
/** Гра на передньому плані (з ядра) — підпис до скриншота. */
let currentGame: string | null = null;
/** Ігри з останнього пошуку (зі шляхами — вони не виходять з Main) і час у кожній. */
type MyGame = FoundGame & { cover?: string | null; file?: string };
let library: MyGame[] | null = null;
let remoteLaunch: RemoteLaunch | null = null;
let ownGames: OwnGames;
let finder: GameFinder;
let playClock: PlayClock;
/** Кадри для чернетки звіту сім’ї: лежать лише в пам’яті, доки людина сама не збереже чернетку. */
const DRAFT_SHOTS_MAX = 10;
let draftShots: { id: number; game: string | null; at: number; data: Buffer }[] = [];
let chatOverlay: ChatOverlay;
let snip: Snip;
/** Який монітор зараз показують у розмові. */
let sharedDisplay = '';
/** Останні скріни з гри цього запуску (до 6) — щоб одним кліком додати їх до звіту чи допису. */
const recentShots: { name: string; game: string | null; at: number; data: Buffer }[] = [];
let updateReady = false;
let updatePath: string | null = null;
let updateSha: string | null = null;

/** Налаштування програми: оверлей, автозапуск і модулі, які людина сама обрала (з увімкнених їй розділів). */
type Settings = {
    overlay: 'auto' | 'always' | 'off';
    launchAtLogin: boolean;
    /** Менше руху, розмиття й фонових запитів: сама без зарядки, завжди чи ніколи. */
    saver: Saver;
    modules: ModuleId[];
    sizes?: Record<string, 's' | 'm' | 'l'>;
    /** Буфер повтору 30 с: вимкнено, лише в грі чи завжди. */
    replay: 'off' | 'game' | 'always';
    /** Легкий режим: поки йде гра, сховане головне вікно закривається, опитування рідше. */
    lite: boolean;
    /** Профілі оверлею для ігор (ключ — назва гри, «*» — для всіх). */
    profiles: Record<string, Partial<GameProfile>>;
    /** Чати поверх гри: які, де й коли мовчати. */
    chat: ChatOverlaySettings;
    /** Дозвіл запускати гри з телефона: лише на цьому комп’ютері, у копію налаштувань не йде. */
    remoteLaunch: boolean;
};
const defaults: Settings = { ...BASIC_SETTINGS, replay: 'off', lite: false, remoteLaunch: false, profiles: {}, chat: chatSettings(null) };
const settings = (): Settings => {
    const saved = (store.get('settings') as Partial<Settings> | null) ?? {};
    return { ...defaults, ...saved, chat: chatSettings(saved.chat) };
};

/** Ноутбук зараз без зарядки. Настільний комп’ютер завжди каже «ні». */
let onBattery = false;
const saving = (): boolean => savesPower(settings().saver, onBattery);

/** Економія стосується лише вигляду й фонових запитів: дзвінок, ефір і запис про неї не знають. */
function watchPower(): void {
    const set = (battery: boolean): void => {
        onBattery = battery;
        windows.broadcast('power', saving());
    };
    onBattery = powerMonitor.isOnBatteryPower();
    powerMonitor.on('on-battery', () => set(true));
    powerMonitor.on('on-ac', () => set(false));
}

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

    // Перший запуск: три кроки один раз, лише тим, хто щойно поставив програму.
    ipcMain.handle('intro:needed', () => store.get('intro') !== 'done');
    ipcMain.handle('intro:done', () => store.set('intro', 'done'));

    // Режими й віджети.
    ipcMain.handle('layout:state', () => windows.snapshot());
    ipcMain.handle('layout:mode', (_e, mode: Mode) => windows.setMode(mode === 'widgets' ? 'widgets' : 'unified'));
    ipcMain.handle('layout:detach', (_e, id: unknown) => isModule(id) && windows.detach(id));
    ipcMain.handle('layout:toggle', (_e, id: unknown) => isModule(id) && windows.toggleWidget(id));
    ipcMain.handle('layout:hide', (_e, id: unknown) => isModule(id) && windows.hideWidget(id));
    ipcMain.handle('layout:pin', (_e, id: unknown, on: boolean) => isModule(id) && windows.pin(id, !!on));
    ipcMain.handle('layout:reset', () => windows.resetLayout());

    // Чат в окремому вікні.
    ipcMain.handle('conversation:open', (_e, id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0 && windows.openConversation(id));
    ipcMain.handle('conversation:pin', (e, on?: unknown) => windows.pinConversation(e.sender, typeof on === 'boolean' ? on : undefined));

    // Сесія й API (токен лише в Main).
    ipcMain.handle('session:signed-in', () => session.signedIn);
    ipcMain.handle('session:save', (_e, token: string) => {
        session.save(String(token));
        windows.broadcast('session', true);
    });
    ipcMain.handle('session:logout', async () => {
        if (settings().remoteLaunch) {
            // Дозвіл дала ця людина — наступна вирішує сама.
            store.set('settings', { ...settings(), remoteLaunch: false });
            windows.broadcast('settings', settings());
            await remoteLaunch?.forget();
        }
        await session.request('POST', '/api/v1/logout');
        session.clear();
        // Кадри й повідомлення попередньої людини не дістаються наступній.
        draftShots = [];
        chatOverlay.apply(false);
        windows.closeConversations();
        windows.broadcast('session', false);
    });
    ipcMain.handle('api', (_e, method: string, path: string, body?: unknown) => {
        if (!isApiPath(path)) return { ok: false, status: 400, message: 'Недозволений запит.' };
        return session.request(String(method).toUpperCase(), path, body);
    });

    ipcMain.handle('api:blob', (_e, path: string) => (isApiPath(path) ? session.blob(path) : null));
    // Перехід на сторінку з віджета: показуємо єдине вікно й відкриваємо там сторінку.
    ipcMain.handle('nav:open', (_e, path: string) => {
        if (!isAppPath(path)) return;
        if (windows.mode === 'widgets') windows.setMode('unified');
        else windows.showMain();
        const send = (): void => void windows.main?.webContents.send('nav:go', path);
        if (windows.main?.webContents.isLoading()) windows.main.webContents.once('did-finish-load', send);
        else send();
    });

    // Синхронізація: подія з одного вікна (нове повідомлення, лайк) — в усі інші.
    ipcMain.on('sync', (e, topic: string, payload: unknown) => {
        // Режим стримера (вручну чи сам під час ефіру): сповіщення без імен і текстів.
        if (topic === 'streamer') streamerActive = payload === true;
        windows.broadcast('sync', { topic, payload }, e.sender);
    });

    // Сховище студії (сцени, джерела, мікшер, вихід) — у Rust-ядрі, ключі лише з префіксом studio.
    ipcMain.handle('studio:is-open', () => windows.studioOpen);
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
    // Малювання на моєму екрані: масив штрихів — показати, null — прибрати. Вікно розмови закрили — теж прибрати.
    let drawer: Electron.WebContents | null = null;
    ipcMain.on('call:draw', (e, strokes: unknown) => {
        if (!Array.isArray(strokes)) return windows.closeDraw();
        if (drawer !== e.sender) {
            drawer = e.sender;
            e.sender.once('destroyed', () => {
                if (drawer === e.sender) windows.closeDraw();
            });
        }
        const display = screen.getAllDisplays().find((d) => String(d.id) === sharedDisplay) ?? screen.getPrimaryDisplay();
        windows.openDraw(display.bounds).webContents.send('call:draw', strokes);
    });

    // Ігри з лаунчерів: список з диска (і синхронізація з GameCon), запуск.
    ipcMain.handle('games:scan', async () => {
        const games = await refreshLibrary();
        return games.map((g) => ({ launcher: g.launcher, key: g.key, title: g.title, minutes: playClock.minutes(gameId(g)), cover: g.cover ?? null, file: g.file ?? null, missing: !!g.missing }));
    });
    // Вікно називає лише номер запису: що саме запускати, знає Main.
    ipcMain.handle('games:launch', async (_e, id: unknown) => {
        const game = (library ?? (await refreshLibrary())).find((g) => gameId(g) === id);
        return game ? launchGame(game) : { ok: false, reason: 'missing' };
    });
    ipcMain.handle('games:client-site', (_e, launcher: unknown) => openClientSite(launcher));
    ipcMain.handle('games:pick', (e) => ownGames.pick(BrowserWindow.fromWebContents(e.sender)));
    ipcMain.handle('games:take', (_e, path: unknown) => ownGames.take(path));
    ipcMain.handle('games:save', (_e, input: Parameters<OwnGames['save']>[0]) => ownGames.save(input));
    ipcMain.handle('games:remove', (_e, id: unknown) => ownGames.remove(id));
    // Пошук ігор без клієнта: у список — лише те, що людина позначила.
    ipcMain.handle('games:find', (e, kind: unknown) => finder.find(kind, BrowserWindow.fromWebContents(e.sender)));
    ipcMain.handle('games:find-stop', () => finder.stop());
    ipcMain.handle('games:find-add', (_e, ids: unknown) => finder.add(ids));
    ipcMain.handle('games:find-reset', () => finder.forgetRejected());
    ipcMain.handle('games:question', () => finder.question());
    ipcMain.handle('games:answer', (_e, isGame: unknown) => finder.answer(isGame));
    // Показники в куті гри й повтор 30 с.
    ipcMain.handle('hud:toggle', () => toggleHud());
    ipcMain.handle('replay:save', () => saveReplay());
    ipcMain.handle('studio:replay', (_e, segments: RawSegment[], seconds: number, title: string) => saveStudioReplay(segments, seconds, title));
    ipcMain.handle('shots:recent', () => recentShots.map((x) => ({ name: x.name, game: x.game, at: x.at, data: x.data })));
    // Чернетка звіту: кадри з гри (Ctrl+Shift+D), нікуди не надсилаються самі.
    ipcMain.handle('draft:shots', () => draftShots);
    ipcMain.handle('draft:capture', () => captureDraftShot(true));
    ipcMain.handle('draft:remove', (_e, ids: unknown) => {
        const gone = new Set(Array.isArray(ids) ? ids : []);
        draftShots = draftShots.filter((s) => !gone.has(s.id));
    });
    // Чати поверх гри: зразок, список чатів для відповіді, закрити вікно відповіді.
    ipcMain.handle('chat-overlay:preview', () => chatOverlay.preview());
    ipcMain.handle('chat-overlay:targets', () => chatOverlay.targets());
    ipcMain.handle('chat-overlay:rally', () => chatOverlay.rally);
    ipcMain.handle('chat-overlay:close-reply', () => windows.replying && windows.toggleReply());
    ipcMain.handle('game:state', () => ({ game: currentGame, focus: focusActive, hud: !!windows.hud, replay: !!windows.replay }));

    // Оновлення: стан для шапки й «Перезапустити».
    ipcMain.handle('net:ping', (_e, connect: unknown, multiplayer: unknown) => pingServer(connect, typeof multiplayer === 'string' ? multiplayer : undefined));
    ipcMain.handle('update:state', () => updateState);
    ipcMain.handle('update:install', () => installUpdate());

    // Налаштування програми.
    ipcMain.handle('settings:get', () => settings());
    ipcMain.handle('power:saving', () => saving());
    ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => {
        const before = settings().remoteLaunch;
        const next = { ...settings(), ...patch, modules: (patch.modules ?? settings().modules).filter(isModule), chat: chatSettings({ ...settings().chat, ...(patch.chat ?? {}) }) };
        store.set('settings', next);
        if (next.remoteLaunch) void remoteLaunch?.tick();
        else if (before) void remoteLaunch?.forget();
        app.setLoginItemSettings({ openAtLogin: next.launchAtLogin, args: ['--hidden'] });
        if (next.overlay === 'always') windows.setGameOverlay(true);
        if (next.overlay === 'off') windows.setGameOverlay(false);
        applyGameState(currentGame, true);
        windows.broadcast('settings', next);
        windows.broadcast('power', saving());
        windows.broadcast('state', windows.snapshot());
        return next;
    });
}

/** Ігровий оверлей і статус «Граю»: раз на 3 с ядро дивиться, що на передньому плані. */
let lastSuggested: string | null = null;

/** Голос під гру: друзі вже грають у це ж або є пошук пати — пропонуємо кімнату сповіщенням. */
async function suggestGameRoom(): Promise<void> {
    if (!session.signedIn) return;
    const res = await session.request('GET', '/api/v1/voice/for-game');
    const hint = res.ok ? (res.data as { suggestion?: { title: string; url: string | null; game: string } | null }).suggestion : null;
    if (!hint) return;
    const note = new Notification({ title: `Голос для ${hint.game}`, body: hint.url ? `${hint.title} — приєднатися?` : `${hint.title}. Зберіть кімнату в сім’ї чи клані.`, silent: true });
    note.on('click', () => {
        windows.setMode('unified');
        windows.main?.webContents.send('nav:go', hint.url ?? '/party');
    });
    note.show();
}

/** Яка гра зі списку зараз на екрані; ядро питаємо лише тоді, коли гра змінилася. */
const onScreen = (title: string | null): MyGame | null => (title === null || !library ? null : runningGame(library, core.foregroundExe(), title, titleKey));

function watchGames(): void {
    app.on('will-quit', () => playClock.flush());
    let mine: MyGame | null = null;
    let seen: MyGame[] | null = null;
    let current: string | null = null;
    let ticks = 0;
    setInterval(() => {
        // Поки людина пише швидку відповідь, на передньому плані наше вікно, але гра триває.
        const game = windows.replying ? currentGame : core.foregroundGame(process.pid);
        const mode = settings().overlay;
        windows.setGameOverlay(mode === 'always' || (mode === 'auto' && game !== null));
        ticks++;
        // Друзям — що за гра (сервер розпізнає гру чи сервер з каталогу); зміна — одразу, інакше раз на ~15 с.
        if (game !== currentGame || (library !== seen && !windows.replying)) {
            const ended = game !== currentGame && mine !== null;
            mine = onScreen(game);
            seen = library;
            if (ended && library) void syncLibrary(library);
        }
        playClock.tick(mine && gameId(mine), Date.now());
        if (!windows.replying) void finder.watch(game !== null && !mine && library ? core.foregroundExe() : null, game ?? '').catch(() => undefined);
        currentGame = game;
        if (game !== current) applyGameState(game);
        if (session.signedIn && (game !== current || (game !== null && ticks % 5 === 0))) {
            current = game;
            void session.request('POST', '/api/v1/me/playing/pc', { title: mine?.launcher === 'custom' ? mine.title : game });
            windows.broadcast('game', game);
            if (game !== null && game !== lastSuggested) {
                lastSuggested = game;
                setTimeout(() => void suggestGameRoom(), 6000);
            }
        }
    }, 3000);
}

/** Знімок екрана, на якому курсор, у повній роздільності (звичайний знімок Windows, без доступу до гри). */
async function captureScreen(): Promise<Buffer | null> {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const size = { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size }).catch(() => []);
    const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
    if (!source || source.thumbnail.isEmpty()) {
        new Notification({ title: 'GameCon', body: 'Не вдалося зробити скриншот.' }).show();
        return null;
    }
    return source.thumbnail.toJPEG(92);
}

/**
 * Кадр у чернетку звіту сім’ї (Ctrl+Shift+D). З гри не викидаємо: кадр чекає в програмі, а перегляд,
 * замальовування й збереження — коли людині зручно. На сервер нічого не йде без її кнопки.
 */
async function captureDraftShot(fromWindow = false): Promise<boolean> {
    if (!session.signedIn) return false;
    if (draftShots.length >= DRAFT_SHOTS_MAX) {
        new Notification({ title: 'Кадрів уже 10', body: 'Збережіть чернетку звіту або приберіть зайві.', silent: true }).show();
        return false;
    }
    // Кнопка в програмі: ховаємо своє вікно, щоб на кадрі була гра.
    const main = fromWindow && windows.main?.isVisible() ? windows.main : null;
    if (main) {
        main.hide();
        await new Promise((r) => setTimeout(r, 350));
    }
    const data = await captureScreen();
    main?.show();
    if (!data) return false;
    draftShots = [...draftShots, { id: Date.now(), game: currentGame, at: Date.now(), data }];
    windows.broadcast('draft:changed', draftShots.length);
    if (!fromWindow) {
        const note = new Notification({ title: 'Кадр для звіту зроблено', body: `Кадрів: ${draftShots.length}. Натисніть, щоб переглянути й зберегти чернетку.`, icon: nativeImage.createFromBuffer(data).resize({ width: 256 }), silent: true });
        note.on('click', () => openPage('/pc/report'));
        note.show();
    }
    return true;
}

/**
 * Скриншот із гри (Ctrl+Shift+S, діє й у грі): знімок екрана, на якому курсор, у повній роздільності →
 * альбом «Скріни з гри» з назвою гри. Сповіщення: клік відкриває альбом, звідти — у чат чи допис.
 */
async function captureGameShot(): Promise<void> {
    if (!session.signedIn) return;
    const jpeg = await captureScreen();
    if (!jpeg) return;
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    recentShots.unshift({ name: `gamecon-${stamp}.jpg`, game: currentGame, at: Date.now(), data: jpeg });
    recentShots.splice(6);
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
        body: currentGame ? `${currentGame} · альбом «Скріни з гри»` : 'Альбом «Скріни з гри»',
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

type Conversation = { id: number; title: string; unread: number; is_muted?: boolean; sound?: string | null; last_message?: { body?: string | null; preview?: string | null; quiet?: boolean } | null };

/** Червона крапка для значка на панелі завдань (Windows), як у Discord. */
function unreadDot(): Electron.NativeImage {
    return nativeImage.createFromBitmap(dotPixels(16), { width: 16, height: 16 });
}

const ralliesShown = new Set<string>();

/**
 * Терміновий збір сім’ї — системним сповіщенням навіть у грі: сервер надсилає його лише тим, хто грає чи в голосовій.
 * Якщо чати вже показано поверх гри, збір видно там.
 */
function rallyNotice(notes: RallyNote[]): void {
    const note = freshRally(notes, ralliesShown, Date.now());
    if (!note) return;
    ralliesShown.add(note.id);
    if (streamerActive || chatOverlay.rally) return;
    const slug = /^\/f\/([^/?]+)/.exec(note.url ?? '')?.[1];
    const popup = new Notification({ title: 'Терміновий збір', body: note.text ?? '' });
    popup.on('click', () => {
        windows.setMode('unified');
        if (slug) windows.main?.webContents.send('nav:go', `/families/${slug}`);
    });
    popup.show();
}

/**
 * Непрочитане, як у Discord: раз на 20 с питаємо чати й сповіщення. Лічильник — у треї, на значку
 * (Windows — червона крапка, macOS/Linux — число), нове повідомлення поки вікно не в фокусі — мигання
 * на панелі завдань і системне сповіщення; клік відкриває саме цю розмову.
 */
function watchUnread(): void {
    let last = new Map<number, number>();
    let first = true;
    const dot = unreadDot();
    const tick = async (): Promise<void> => {
        if (!session.signedIn) return;
        const [chats, notes] = await Promise.all([session.request('GET', '/api/v1/messages'), session.request('GET', '/api/v1/notifications')]);
        const list = chats.ok ? (((chats.data as { conversations?: Conversation[] } | null)?.conversations ?? []) as Conversation[]) : [];
        const messages = list.reduce((n, c) => n + (c.unread > 0 ? 1 : 0), 0);
        const notices = notes.ok ? Number((notes.data as { unread?: number } | null)?.unread ?? 0) : 0;
        const total = messages + notices;
        if (notes.ok) rallyNotice(((notes.data as { notifications?: RallyNote[] } | null)?.notifications ?? []) as RallyNote[]);
        tray?.setToolTip(total ? `GameCon · непрочитаних: ${total}` : 'GameCon');
        app.setBadgeCount(total);
        windows.main?.setOverlayIcon(total ? dot : null, total ? `Непрочитаних: ${total}` : '');
        const focused = BrowserWindow.getFocusedWindow() !== null;
        const fresh = list.filter((c) => !c.is_muted && c.unread > (last.get(c.id) ?? 0));
        last = new Map(list.map((c) => [c.id, c.unread]));
        if (first || fresh.length === 0 || focused) {
            first = false;
            return;
        }
        // Пауза чи «Не турбувати» з будь-якого пристрою: лічильник росте, вікна мовчать.
        if (notes.ok && (notes.data as { silent?: boolean } | null)?.silent) return;
        // «Не турбувати» в грі: без спливаючих сповіщень — після гри прийде зведення.
        if (focusActive) return;
        // Надіслане «без звуку» показуємо тихо й лише коли гучного немає.
        const c = fresh.find((x) => !x.last_message?.quiet && x.sound !== 'off') ?? fresh[0];
        const quiet = c.last_message?.quiet === true || c.sound === 'off';
        // Свій звук чату: системне сповіщення мовчить, мелодію грає вікно програми.
        const own = !quiet && c.sound ? c.sound : null;
        if (own) windows.main?.webContents.send('chat:sound', own);
        const silent = quiet || own !== null;
        if (!quiet) windows.main?.flashFrame(true);
        const note = streamerActive
            ? new Notification({ title: 'GameCon', body: 'Нове повідомлення', silent })
            : new Notification({ title: c.title, body: c.last_message?.preview ?? c.last_message?.body ?? 'Нове повідомлення', silent });
        note.on('click', () => {
            if (windows.raiseConversation(c.id)) return;
            windows.setMode('unified');
            windows.main?.webContents.send('nav:go', `/messages/${c.id}`);
        });
        note.show();
    };
    let n = 0;
    // Легкий режим у грі й економія батареї — раз на хвилину замість 20 с.
    setInterval(() => {
        n++;
        if (!((settings().lite && currentGame !== null) || saving()) || n % 3 === 0) void tick();
    }, 20_000);
    void tick();
}

type UpdateInfo = { available: boolean; url?: string; name?: string; version?: string | null; sha256?: string | null };

/** Стан оновлення для шапки вікна: качаємо (0–1) чи готово до перезапуску. */
type UpdateState = { phase: 'downloading'; progress: number; version: string | null } | { phase: 'ready'; version: string | null } | null;
let updateState: UpdateState = null;
const setUpdate = (state: UpdateState): void => {
    updateState = state;
    windows.broadcast('update', state);
};

/**
 * Автооновлення, як у Discord: перевірка одразу після запуску й раз на 4 год, із того ж посилання, що й
 * завантаження (один установник на сайті). Нова версія (з назви файлу, інакше за sha256) качається у фоні
 * з прогресом у шапці, хеш звіряється, і програма оновлюється сама: коли вікно сховане в трей (не в дзвінку
 * й не в грі) чи під час виходу. Кнопка «Перезапустити» в шапці — для тих, хто хоче одразу.
 */
function watchUpdates(): void {
    if (process.platform !== 'win32' || !app.isPackaged) return;
    let busy = false;
    const check = async (): Promise<void> => {
        if (busy || updateReady) return;
        busy = true;
        try {
            const res = await session.request('GET', '/api/v1/pc/update');
            const info = res.ok ? (res.data as UpdateInfo) : null;
            if (!info?.available || !info.url?.startsWith('https://')) return;
            const known = store.get('update.sha256') as string | null;
            const isNew = info.version ? newer(info.version, app.getVersion()) : !!info.sha256 && !!known && info.sha256 !== known;
            // Без версії в назві: перший запуск запам’ятовує поточний установник як встановлений.
            if (!info.version && info.sha256 && !known) store.set('update.sha256', info.sha256);
            if (!isNew) return;
            const version = info.version ?? null;
            const file = await fetch(info.url, { signal: AbortSignal.timeout(30 * 60_000) });
            if (!file.ok || !file.body) return;
            const total = Number(file.headers.get('content-length') ?? 0);
            const chunks: Uint8Array[] = [];
            let got = 0;
            let shown = -1;
            setUpdate({ phase: 'downloading', progress: 0, version });
            for await (const chunk of file.body as unknown as AsyncIterable<Uint8Array>) {
                chunks.push(chunk);
                got += chunk.length;
                const progress = total ? Math.min(1, got / total) : 0;
                if (Math.round(progress * 100) !== shown) {
                    shown = Math.round(progress * 100);
                    setUpdate({ phase: 'downloading', progress, version });
                }
            }
            const data = Buffer.concat(chunks);
            const sha = createHash('sha256').update(data).digest('hex');
            if (info.sha256 && sha !== info.sha256) {
                setUpdate(null);
                return;
            }
            const path = join(app.getPath('temp'), 'GameCon-Update.exe');
            await writeFile(path, data);
            updatePath = path;
            updateSha = sha;
            updateReady = true;
            setUpdate({ phase: 'ready', version });
        } catch {
            if (!updateReady) setUpdate(null);
        } finally {
            busy = false;
        }
    };
    void check();
    setInterval(() => void check(), 4 * 60 * 60 * 1000);
    // Тихе оновлення: програма в треї, без дзвінка й гри — ставимо одразу.
    setInterval(() => {
        const visible = BrowserWindow.getAllWindows().some((w) => w.isVisible() && !w.isMinimized());
        const inCall = !!windows.call && !windows.call.isDestroyed();
        if (updateReady && !visible && !inCall && currentGame === null) installUpdate();
    }, 60_000);
}

/** Запускає завантажений установник тихо (він закриє стару версію й відкриє нову) і виходить. */
function installUpdate(): void {
    if (!updatePath) return;
    if (updateSha) store.set('update.sha256', updateSha);
    spawn(updatePath, ['--silent'], { detached: true, stdio: 'ignore' }).unref();
    app.exit(0);
}

/** Вихід: якщо оновлення вже завантажене — ставимо його дорогою. */
function quit(): void {
    if (updateReady) installUpdate();
    else app.exit(0);
}

type AlertPrefs = { unit?: { name?: string } | null; status?: { name?: string; level?: string | null }[]; shelter?: boolean };

/**
 * Повітряна тривога в моєму місці (з налаштувань «Мапа тривог») — сповіщення Windows поверх гри:
 * початок (зі звуком) і відбій. Раз на 30 с; немає розділу тривог (не Україна, вимкнено) — нічого.
 * Клік відкриває мапу тривог на сайті.
 */
function watchAlerts(): void {
    let active: string | null = null;
    let first = true;
    const tick = async (): Promise<void> => {
        if (!session.signedIn) return;
        const res = await session.request('GET', '/api/v1/site/alerts/state');
        if (!res.ok) return;
        const prefs = (res.data as { prefs?: AlertPrefs } | null)?.prefs;
        const status = prefs?.status ?? [];
        const now = status.length ? status.map((s) => s.name ?? '').join(', ') : null;
        const place = prefs?.unit?.name ?? 'вашому місці';
        if (!first && now !== active) {
            const note = now
                ? new Notification({ title: `🚨 ${now}`, body: `Тривога у ${place}. Пройдіть в укриття.`, urgency: 'critical' })
                : new Notification({ title: 'Відбій тривоги', body: `У ${place} тривогу скасовано.`, silent: true });
            // Мапа тривог — на сайті (у програмі окремої сторінки немає).
            note.on('click', () => void shell.openExternal(`${API_ROOT}/alerts`));
            note.show();
        }
        first = false;
        active = now;
    };
    setInterval(() => void tick(), 30_000);
    void tick();
}

let replay: ReplayBuffer;
let sampler: MetricsSampler;
let fpsSession: FpsSession | null = null;
let focusActive = false;
/** Ctrl+Shift+F у цій грі: показати/сховати показники всупереч профілю. */
let hudForced: boolean | null = null;
let lastGame: string | null = null;

function openPage(path: string): void {
    windows.setMode('unified');
    const send = (): void => void windows.main?.webContents.send('nav:go', path);
    if (windows.main?.webContents.isLoading()) windows.main.webContents.once('did-finish-load', send);
    else send();
}

/**
 * Гра почалась / закінчилась: профіль гри вирішує, що ввімкнути — показники в куті, буфер повтору,
 * «Не турбувати»; легкий режим звільняє пам’ять. Після гри — FPS у «Чи потягне» і зведення пропущеного.
 */
function applyGameState(game: string | null, settingsChanged = false): void {
    const s = settings();
    const profile = profileFor(s.profiles, game);
    if (game !== null) {
        if (!settingsChanged) {
            lastGame = game;
            hudForced = null;
            fpsSession = new FpsSession();
            if (s.lite) windows.releaseHiddenMain();
            if (profile.focus) void setFocus(true, game);
        }
        const hud = hudForced ?? profile.hud;
        if (hud) windows.openHud(profile.corner, profile.opacity);
        else windows.closeHud();
        windows.hud?.webContents.send('hud:profile', profile);
        chatOverlay.apply(true);
        if (!sampler.running) sampler.start();
        if (s.replay !== 'off' || profile.replay) windows.openReplay();
        return;
    }
    windows.closeHud();
    chatOverlay.apply(false);
    sampler.stop();
    if (s.replay !== 'always') windows.closeReplay();
    if (settingsChanged) return;
    const result = fpsSession?.result();
    const last = lastGame;
    fpsSession = null;
    if (result && last && session.signedIn) void session.request('POST', '/api/v1/site/pc/fps', { title: last, ...result });
    if (focusActive) void setFocus(false, null);
}
/** «Не турбувати» на час гри (на сервері: телефон мовчить, друзі бачать статус); після гри — зведення. */
async function setFocus(on: boolean, game: string | null): Promise<void> {
    if (!session.signedIn) return;
    if (on) {
        const state = await session.request('GET', '/api/v1/site/pc/focus');
        const auto = state.ok ? (state.data as { settings?: { focus_auto?: boolean } }).settings?.focus_auto !== false : false;
        if (!auto) return;
        const res = await session.request('POST', '/api/v1/site/pc/focus', { on: true, game });
        focusActive = res.ok;
        windows.broadcast('focus', focusActive);
        return;
    }
    focusActive = false;
    windows.broadcast('focus', false);
    const res = await session.request('POST', '/api/v1/site/pc/focus', { on: false });
    type Summary = { minutes: number; notifications: number; messages: number; chats: number; people: string[] };
    const sum = res.ok ? (res.data as { summary?: Summary | null }).summary : null;
    if (!sum || (sum.notifications === 0 && sum.messages === 0)) return;
    const parts = [
        sum.messages ? `${sum.messages} повідомл. у ${sum.chats} чатах${sum.people.length ? ` (${sum.people.join(', ')})` : ''}` : null,
        sum.notifications ? `${sum.notifications} сповіщ.` : null,
    ].filter(Boolean);
    const note = new Notification({ title: `Поки ви грали ${sum.minutes} хв`, body: parts.join(' · ') });
    note.on('click', () => openPage(sum.messages ? '/messages' : '/notifications'));
    note.show();
}

function toggleHud(): boolean {
    const profile = profileFor(settings().profiles, currentGame);
    hudForced = !(windows.hud && !windows.hud.isDestroyed());
    if (hudForced) {
        windows.openHud(profile.corner, profile.opacity);
        windows.hud?.webContents.once('did-finish-load', () => windows.hud?.webContents.send('hud:profile', profile));
        if (!sampler.running) sampler.start();
    } else {
        windows.closeHud();
        if (currentGame === null) sampler.stop();
    }
    return hudForced;
}

/** Ctrl+Shift+R: останні 30 секунд — кліпом у «Моменти». */
async function saveReplay(): Promise<void> {
    if (!session.signedIn) return;
    if (!windows.replay) {
        const note = new Notification({ title: 'Повтор вимкнено', body: 'Увімкніть «Повтор 30 секунд» у «Мої ігри» — програма почне тримати буфер гри.' });
        note.on('click', () => openPage('/pc'));
        note.show();
        return;
    }
    const clip = await replay.clip();
    if (!clip) {
        new Notification({ title: 'GameCon', body: 'Буфер ще порожній — зачекайте кілька секунд після старту гри.' }).show();
        return;
    }
    const game = currentGame ?? lastGame;
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const res = await session.request('POST', '/api/v1/site/moments/upload', {
        __form: true,
        fields: { title: game ? `Повтор · ${game}`.slice(0, 140) : `Повтор · ${stamp}`, start: clip.start, end: clip.end },
        files: [{ field: 'video', name: 'gamecon-replay.webm', type: 'video/webm', data: clip.data }],
    });
    const note = new Notification({
        title: res.ok ? 'Повтор збережено' : 'Повтор не збережено',
        body: res.ok ? 'Останні 30 секунд — у «Моментах» за хвилину.' : res.message,
        silent: res.ok,
    });
    note.on('click', () => openPage('/moments'));
    note.show();
}

/**
 * Буфер повтору студії: шматки ефіру (вже зведена картинка й звук) — склеїти, лишити останні seconds секунд,
 * покласти файл у «Відео/GameCon» і, якщо людина увійшла, — кліпом у «Моменти».
 */
async function saveStudioReplay(segments: RawSegment[], seconds: number, title: string): Promise<{ ok: boolean; path: string | null; moment: boolean; message?: string }> {
    const secs = Math.max(10, Math.min(300, Math.round(Number(seconds) || 30)));
    const clip = await joinSegments(Array.isArray(segments) ? segments.slice(-40) : [], secs);
    if (!clip) return { ok: false, path: null, moment: false, message: 'Буфер ще порожній — зачекайте кілька секунд.' };
    const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '-');
    let path: string | null = join(app.getPath('videos'), 'GameCon', `Повтор ${stamp}.webm`);
    try {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, clip.data);
    } catch {
        path = null;
    }
    if (!session.signedIn) return { ok: path !== null, path, moment: false };
    const res = await session.request('POST', '/api/v1/site/moments/upload', {
        __form: true,
        fields: { title: (String(title ?? '').trim() || `Повтор · ${stamp.slice(0, 16)}`).slice(0, 140), start: clip.start, end: clip.end },
        files: [{ field: 'video', name: 'gamecon-replay.webm', type: 'video/webm', data: clip.data }],
    });
    return { ok: res.ok || path !== null, path, moment: res.ok, message: res.ok ? undefined : res.message };
}

/** Залізо для «Чи потягне мій ПК»: якщо людина ще не вказала — заповнюємо самі (процесор, відеокарта, пам’ять). */
async function detectHardware(): Promise<void> {
    if (!session.signedIn) return;
    const mine = await session.request('GET', '/api/v1/site/games/pc');
    const pc = mine.ok ? (mine.data as { pc?: { cpu?: string | null; gpu?: string | null } }).pc : null;
    if (!mine.ok || pc?.cpu || pc?.gpu) return;
    const info = (await app.getGPUInfo('complete').catch(() => null)) as { auxAttributes?: { glRenderer?: string } } | null;
    const gpu = gpuFromRenderer(info?.auxAttributes?.glRenderer);
    const cpu = cpus()[0]?.model.replace(/\s+/g, ' ').trim() ?? null;
    await session.request('PUT', '/api/v1/site/games/pc', { cpu, gpu, ram: Math.round(totalmem() / 1024 ** 3) });
}

/** Номер цього комп’ютера: за ним сервер розрізняє списки ігор і команди з телефона. */
function deviceId(): string {
    const saved = store.get('remote.device') as string | null;
    if (saved) return saved;
    const id = randomUUID();
    store.set('remote.device', id);
    return id;
}
const computerName = (): string => hostname().slice(0, 60) || 'Комп’ютер';

/** Бібліотека ігор → GameCon (друзі бачать, у кого гра є; на сайті й у телефоні — той самий список). */
async function syncLibrary(games: MyGame[]): Promise<void> {
    if (!session.signedIn) return;
    const list = games.slice(0, 400).map((g) => {
        const id = gameId(g);
        const played = [g.last_played_at, playClock.times[id]?.at].filter((d): d is string => !!d).sort().pop() ?? null;
        return { launcher: g.launcher, key: g.key, title: g.title.slice(0, 160), last_played_at: played, minutes: playClock.minutes(id) };
    });
    await session.request('PUT', '/api/v1/site/pc/library', { games: list, device: deviceId(), name: computerName(), system: process.platform });
}

/** Знайти ігри заново (лаунчери й свої) і надіслати список. */
async function refreshLibrary(): Promise<MyGame[]> {
    const games: MyGame[] = [...(await scanGames()), ...(await ownGames.list())];
    library = games;
    void syncLibrary(games);
    return games;
}

/** Запуск із телефона: поки це дозволено, раз на 4 секунди питаємо, чи є команда. */
function watchRemoteLaunch(): void {
    remoteLaunch = new RemoteLaunch({
        request: (method, path, body) => session.request(method, path, body),
        allowed: () => session.signedIn && settings().remoteLaunch === true,
        device: deviceId(),
        name: computerName(),
        games: async () => (library ?? (await refreshLibrary())).filter((g) => !g.missing).slice(0, 400).map(gameId),
        launch: async (id) => {
            const game = library?.find((g) => gameId(g) === id);
            if (!game) return { ok: false, reason: 'missing' };
            const res = await launchGame(game);
            new Notification({ title: game.title, body: res.ok ? 'Запускаємо: ви попросили з телефона.' : 'З телефона попросили запустити гру, але не вийшло.' }).show();
            return res;
        },
    });
    const poll = (): void => void remoteLaunch?.tick().catch(() => undefined);
    setInterval(poll, 4000);
    poll();
}

function createTray(): void {
    const icon = nativeImage.createFromPath(join(__dirname, '../../resources/icon.png'));
    tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
    tray.setToolTip('GameCon');
    const menu = (): Menu =>
        Menu.buildFromTemplate([
            { label: 'Відкрити GameCon', click: () => windows.setMode('unified') },
            { label: 'Режим віджетів', type: 'checkbox', checked: windows.mode === 'widgets', click: (i) => windows.setMode(i.checked ? 'widgets' : 'unified') },
            { label: withKey('Скриншот гри', 'shot'), click: () => void captureGameShot() },
            { label: withKey('Шматочок екрана в чат', 'snip'), click: () => hotkeyActions.snip() },
            { label: withKey('Кадр у чернетку звіту', 'draft'), click: () => void captureDraftShot() },
            { label: 'Чернетка звіту', click: () => openPage('/pc/report') },
            { label: withKey('Повтор 30 секунд', 'replay'), click: () => void saveReplay() },
            { label: withKey('Показники в грі', 'hud'), click: () => toggleHud() },
            { label: 'Мої ігри', click: () => openPage('/pc') },
            { type: 'separator' },
            { label: 'Оверлей у грі: авто', type: 'radio', checked: settings().overlay === 'auto', click: () => store.set('settings', { ...settings(), overlay: 'auto' }) },
            { label: 'Оверлей завжди поверх', type: 'radio', checked: settings().overlay === 'always', click: () => store.set('settings', { ...settings(), overlay: 'always' }) },
            { label: 'Без оверлею', type: 'radio', checked: settings().overlay === 'off', click: () => store.set('settings', { ...settings(), overlay: 'off' }) },
            { type: 'separator' },
            ...(updateReady ? [{ label: 'Перезапустити й оновити', click: installUpdate }] : []),
            { label: 'Вийти', click: quit },
        ]);
    tray.setContextMenu(menu());
    tray.on('click', () => windows.setMode('unified'));
    tray.on('right-click', () => tray?.setContextMenu(menu()));
}

/** Глобальні клавіші (діють і в грі): поєднання людина змінює в Налаштування → Клавіші. */
const hotkeyActions: Record<HotkeyAction, () => void> = {
    show: () => windows.setMode('unified'),
    widgets: () => windows.setMode(windows.mode === 'widgets' ? 'unified' : 'widgets'),
    // Мікрофон у голосовій кімнаті — і просто з гри.
    mute: () => windows.call?.webContents.send('call:toggle-mute'),
    talk: () => windows.call?.webContents.send('call:ptt'),
    reply: () => session.signedIn && windows.toggleReply(),
    shot: () => void captureGameShot(),
    snip: () => session.signedIn && void snip.toggle(),
    draft: () => void captureDraftShot(),
    replay: () => void saveReplay(),
    hud: () => void toggleHud(),
};
/** «Скриншот гри (Ctrl+Shift+S)» — з чинним поєднанням або без нього, якщо вимкнено. */
const withKey = (label: string, action: HotkeyAction): string => {
    const key = hotkeys.keys[action];
    return key ? `${label} (${hotkeyLabel(key, process.platform === 'darwin')})` : label;
};
let hotkeys: HotkeyState = { keys: defaultHotkeys(), taken: [] };
/** Лише свої поєднання: клавіші студії (studio.ts) живуть окремо. */
let registered: string[] = [];

function releaseHotkeys(): void {
    for (const accelerator of registered) globalShortcut.unregister(accelerator);
    registered = [];
}

function registerHotkeys(): HotkeyState {
    releaseHotkeys();
    hotkeys = { keys: cleanHotkeys(store.get('hotkeys')), taken: [] };
    for (const { id } of HOTKEYS) {
        const accelerator = hotkeys.keys[id];
        if (!accelerator) continue;
        if (globalShortcut.register(accelerator, hotkeyActions[id])) registered.push(accelerator);
        else hotkeys.taken.push(id);
    }
    windows.broadcast('hotkeys', hotkeys);
    return hotkeys;
}

function registerHotkeyIpc(): void {
    ipcMain.handle('hotkeys:get', () => hotkeys);
    ipcMain.handle('hotkeys:pause', (e, on: boolean) => {
        if (!on) return void registerHotkeys();
        releaseHotkeys();
        // Вікно закрили посеред вибору — клавіші повертаються.
        e.sender.once('destroyed', registerHotkeys);
    });
    ipcMain.handle('hotkeys:set', (_e, action: HotkeyAction, accelerator: unknown) => {
        const next = accelerator === null ? null : normalizeHotkey(accelerator);
        if (HOTKEYS.some((h) => h.id === action) && (accelerator === null || (next && !hotkeyConflict(hotkeys.keys, action, next)))) {
            store.set('hotkeys', { ...hotkeys.keys, [action]: next });
        }
        return registerHotkeys();
    });
    ipcMain.handle('hotkeys:import', (_e, raw: unknown) => {
        store.set('hotkeys', cleanHotkeys(raw));
        return registerHotkeys();
    });
    ipcMain.handle('hotkeys:reset', () => {
        store.set('hotkeys', {});
        return registerHotkeys();
    });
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
            (sources) => {
                sharedDisplay = sources[0]?.display_id ?? '';
                // Без звуку (Mac, Linux) ключа audio не має бути зовсім: на `undefined` Electron відмовляє в показі.
                done(sources[0] ? { video: sources[0], ...(process.platform === 'win32' && { audio: 'loopback' as const }) } : {});
            },
            () => done({}),
        );
    });
    // Плеєри кіно (Kodik, Videoseed…) перевіряють, з якого сайту їх вбудовано: для них програма — це GameCon.
    session_.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://*/*'] }, (details, done) => {
        if (details.resourceType === 'subFrame' && !details.requestHeaders.Referer) details.requestHeaders.Referer = 'https://gamecon.online/';
        done({ requestHeaders: details.requestHeaders });
    });
    store = new core.Store(join(app.getPath('userData'), 'core'));
    ownGames = new OwnGames(store);
    finder = new GameFinder({
        store,
        own: ownGames,
        library: async () => library ?? refreshLibrary(),
        progress: (seen, found) => windows.broadcast('games:find-progress', { seen, found }),
        ask: (title) => {
            const note = new Notification({ title: `Схоже, ви граєте в ${title}`, body: 'Додати до ваших ігор? Натисніть, щоб відповісти.', silent: true });
            note.on('click', () => {
                windows.setMode('unified');
                windows.main?.webContents.send('nav:go', '/pc');
            });
            note.show();
        },
    });
    playClock = new PlayClock((store.get('games.time') as PlayTimes | null) ?? {}, (times) => store.set('games.time', times));
    session = new Session(store);
    windows = new WindowManager(core, store, () => settings().modules, join(__dirname, '../preload/index.js'), process.env.ELECTRON_RENDERER_URL, join(__dirname, '../renderer/index.html'));
    snip = new Snip({ windows: () => windows, playing: () => currentGame !== null });
    chatOverlay = new ChatOverlay({
        session,
        windows,
        settings: () => settings().chat,
        streaming: () => streamerActive,
        replyKey: () => hotkeys.keys.reply?.replace('CommandOrControl', process.platform === 'darwin' ? 'Cmd' : 'Ctrl') ?? null,
        hudCorner: () => (windows.hud ? profileFor(settings().profiles, currentGame).corner : null),
    });
    // Уже користувалися програмою до цього запуску — знайомити не треба.
    if (session.signedIn || store.get('settings') != null || store.get('hotkeys') != null) store.set('intro', 'done');
    registerIpc();
    registerStudio(() => windows.openStudio());
    registerBrowserSources();
    createTray();
    registerHotkeyIpc();
    registerHotkeys();
    watchPower();
    watchGames();
    watchRemoteLaunch();
    watchUnread();
    watchAlerts();
    watchUpdates();
    replay = new ReplayBuffer(() => windows.replay?.webContents ?? null);
    sampler = new MetricsSampler((m) => {
        windows.hud?.webContents.send('hud:metrics', m);
        if (m.fps !== null && m.low !== null) fpsSession?.add({ fps: m.fps, low: m.low });
    });
    if (settings().replay === 'always') windows.openReplay();
    setTimeout(() => void detectHardware(), 15_000);
    setTimeout(() => void refreshLibrary(), 30_000);
    setInterval(() => void refreshLibrary(), 6 * 60 * 60 * 1000);
    const hidden = process.argv.includes('--hidden');
    if (windows.mode === 'widgets') windows.setMode('widgets');
    else if (!hidden) windows.showMain();
    // --open=/families/<slug>: одразу відкрити сторінку в програмі (ярлики, сповіщення).
    const deep = deepLink(process.argv);
    if (deep) windows.main?.webContents.once('did-finish-load', () => setTimeout(() => windows.main?.webContents.send('nav:go', deep), 1500));
    // --studio: одразу відкрити студію LiveCast (ярлик «GameCon Студія»).
    if (process.argv.includes('--studio')) windows.openStudio();
    if (process.argv.includes('--shot')) setTimeout(() => void captureGameShot(), 3000);
});

app.on('will-quit', () => globalShortcut.unregisterAll());
// Програма живе в треї — закриття всіх вікон не завершує її.
app.on('window-all-closed', () => undefined);
// Mac: клік по значку в доку повертає вікно.
app.on('activate', () => windows?.setMode('unified'));
