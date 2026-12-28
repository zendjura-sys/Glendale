import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import type { HotkeyAction, HotkeyState } from '../main/hotkeys';
import type { ChatOverlayLine, ChatOverlaySettings, OverlayRally, Saver } from '../main/pure';

export type { ChatKind, ChatOverlayLine, ChatOverlaySettings, OverlayRally } from '../main/pure';

export type ModuleId = string;
export type LayoutState = { mode: 'unified' | 'widgets'; gameOverlay: boolean; widgets: Record<ModuleId, { open: boolean; pinned: boolean }> };
export type ApiResult<T = unknown> = { ok: true; status: number; data: T } | { ok: false; status: number; message: string; section?: { key: string; name: string; description?: string } };
export type UpdateState = { phase: 'downloading'; progress: number; version: string | null } | { phase: 'ready'; version: string | null } | null;
export type AudioApp = { pid: number; name: string; started: string };
export type CaptureSource = { id: string; name: string; kind: 'screen' | 'window'; thumbnail: string; icon: string | null };
/** Кімната, куди заходимо: власник (family / clan / community / server / party) і сама кімната. */
export type CallRoom = { id: number; name: string; owner: { type: string; id: number; title: string } };
/** Що зараз у дзвінку (для модуля й пігулки): кімната, мікрофон, хто говорить. */
export type CallState = { room: CallRoom; muted: boolean; deafened: boolean; speaking: number[]; count: number };
/** Те саме, що Stroke у resources/js/lib/screen-draw.ts. */
type DrawStroke = { key: string; who: string; to: string; tool: 'pencil' | 'arrow'; points: [number, number][]; at: number };
export type HudMetric = 'fps' | 'ping' | 'cpu' | 'gpu' | 'ram';
export type GameProfile = { hud: boolean; corner: 'tl' | 'tr' | 'bl' | 'br'; opacity: number; metrics: HudMetric[]; replay: boolean; focus: boolean };
export type Settings = {
    overlay: 'auto' | 'always' | 'off';
    launchAtLogin: boolean;
    saver: Saver;
    modules: ModuleId[];
    sizes?: Record<string, 's' | 'm' | 'l'>;
    replay: 'off' | 'game' | 'always';
    lite: boolean;
    profiles: Record<string, Partial<GameProfile>>;
    chat: ChatOverlaySettings;
    remoteLaunch: boolean;
};
export type ChatOverlayPush = { lines: ChatOverlayLine[]; settings: ChatOverlaySettings; streaming: boolean };
export type DraftShot = { id: number; game: string | null; at: number; data: Uint8Array };
export type LibraryItem = { launcher: string; key: string; title: string; minutes?: number; cover?: string | null; file?: string | null; missing?: boolean };
/** Гра, знайдена без клієнта: шлях лишається в Main, вікно називає лише номер. */
export type FoundGameItem = { id: string; title: string; file: string; folder: string; icon: string | null; likely: boolean };
/** null — людина скасувала. hidden — скільки знайдено з тих, від яких вона відмовилася. */
export type FindResult = { items: FoundGameItem[]; capped: boolean; hidden: number } | { error: string } | null;
export type OwnGameDraft = { token: string; title: string; file: string; icon: string | null };
export type Metrics = { fps: number | null; low: number | null; ping: number | null; cpu: number; gpu: number | null; gpuTemp: number | null; ram: number; at: number };
export type ChatPlatform = 'twitch' | 'youtube' | 'kick' | 'facebook' | 'custom';
export type ChatSource = { platform: ChatPlatform; channel: string };
export type ChatLine = { platform: ChatPlatform; id: string; author: string; color: string | null; text: string; at: number };
export type ChatStatus = { platform: ChatPlatform; state: 'connecting' | 'live' | 'error'; message?: string };
export type ReplaySegment = { start: number; end: number; data: ArrayBuffer };

function on<T>(channel: string, listener: (payload: T) => void): () => void {
    const handler = (_e: IpcRendererEvent, payload: T): void => listener(payload);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
}

/** Єдиний міст до Main: інтерфейс не має доступу до Node, токена й файлів — лише ці виклики. */
const api = {
    window: {
        minimize: () => ipcRenderer.invoke('window:minimize'),
        toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
        close: () => ipcRenderer.invoke('window:close'),
    },
    layout: {
        state: () => ipcRenderer.invoke('layout:state') as Promise<LayoutState>,
        setMode: (mode: 'unified' | 'widgets') => ipcRenderer.invoke('layout:mode', mode),
        detach: (id: ModuleId) => ipcRenderer.invoke('layout:detach', id),
        toggle: (id: ModuleId) => ipcRenderer.invoke('layout:toggle', id),
        hide: (id: ModuleId) => ipcRenderer.invoke('layout:hide', id),
        pin: (id: ModuleId, on: boolean) => ipcRenderer.invoke('layout:pin', id, on),
        reset: () => ipcRenderer.invoke('layout:reset'),
        onChange: (listener: (state: LayoutState) => void) => on('state', listener),
    },
    session: {
        signedIn: () => ipcRenderer.invoke('session:signed-in') as Promise<boolean>,
        save: (token: string) => ipcRenderer.invoke('session:save', token),
        logout: () => ipcRenderer.invoke('session:logout'),
        onChange: (listener: (signedIn: boolean) => void) => on('session', listener),
    },
    request: <T = unknown>(method: string, path: string, body?: unknown) => ipcRenderer.invoke('api', method, path, body) as Promise<ApiResult<T>>,
    sync: {
        emit: (topic: string, payload?: unknown) => ipcRenderer.send('sync', topic, payload),
        on: (listener: (event: { topic: string; payload: unknown }) => void) => on('sync', listener),
    },
    settings: {
        get: () => ipcRenderer.invoke('settings:get') as Promise<Settings>,
        set: (patch: Partial<Settings>) => ipcRenderer.invoke('settings:set', patch) as Promise<Settings>,
        onChange: (listener: (settings: Settings) => void) => on('settings', listener),
    },
    /** Економія батареї: чи діє зараз (вирішує Main за налаштуванням і зарядкою). */
    power: {
        saving: () => ipcRenderer.invoke('power:saving') as Promise<boolean>,
        onChange: (listener: (saving: boolean) => void) => on('power', listener),
    },
    onGame: (listener: (title: string | null) => void) => on('game', listener),
    /** Ігри з лаунчерів і свої. Шляхів тут немає: запуск — за номером запису «лаунчер:ключ». */
    games: {
        scan: () => ipcRenderer.invoke('games:scan') as Promise<LibraryItem[]>,
        launch: (id: string) => ipcRenderer.invoke('games:launch', id) as Promise<{ ok: true } | { ok: false; reason: 'client' | 'missing' | 'failed' }>,
        clientSite: (launcher: string) => ipcRenderer.invoke('games:client-site', launcher) as Promise<void>,
        pick: () => ipcRenderer.invoke('games:pick') as Promise<OwnGameDraft | { error: string } | null>,
        /** Перетягнутий файл: шлях дає сам Electron, сторінка його не бачить і підставити не може. */
        drop: (file: File) => ipcRenderer.invoke('games:take', webUtils.getPathForFile(file)) as Promise<OwnGameDraft | { error: string }>,
        save: (input: { id?: string; token?: string; title: string; cover?: string | null }) => ipcRenderer.invoke('games:save', input) as Promise<{ ok: true } | { ok: false; message: string }>,
        remove: (id: string) => ipcRenderer.invoke('games:remove', id) as Promise<void>,
        /** Пошук ігор без клієнта: `installed` — ярлики й установлені програми, `folder` — тека, яку вибере людина. */
        find: (kind: 'installed' | 'folder') => ipcRenderer.invoke('games:find', kind) as Promise<FindResult>,
        findStop: () => ipcRenderer.invoke('games:find-stop') as Promise<void>,
        findAdd: (ids: string[]) => ipcRenderer.invoke('games:find-add', ids) as Promise<{ added: number; skipped: number }>,
        findReset: () => ipcRenderer.invoke('games:find-reset') as Promise<void>,
        onFindProgress: (cb: (p: { seen: number; found: number }) => void) => on('games:find-progress', cb),
        /** «Схоже, ви граєте в X»: гра, про яку ще не відповіли. */
        question: () => ipcRenderer.invoke('games:question') as Promise<OwnGameDraft | null>,
        answer: (isGame: boolean) => ipcRenderer.invoke('games:answer', isGame) as Promise<void>,
        state: () => ipcRenderer.invoke('game:state') as Promise<{ game: string | null; focus: boolean; hud: boolean; replay: boolean }>,
        onFocus: (cb: (on: boolean) => void) => on('focus', cb),
    },
    /** Гарячі клавіші (діють і в грі): Налаштування → Клавіші. */
    hotkeys: {
        get: () => ipcRenderer.invoke('hotkeys:get') as Promise<HotkeyState>,
        set: (action: HotkeyAction, accelerator: string | null) => ipcRenderer.invoke('hotkeys:set', action, accelerator) as Promise<HotkeyState>,
        import: (keys: unknown) => ipcRenderer.invoke('hotkeys:import', keys) as Promise<HotkeyState>,
        reset: () => ipcRenderer.invoke('hotkeys:reset') as Promise<HotkeyState>,
        pause: (paused: boolean) => ipcRenderer.invoke('hotkeys:pause', paused) as Promise<void>,
        onChange: (cb: (state: HotkeyState) => void) => on('hotkeys', cb),
    },
    /** Показники в куті гри (вікно /hud). */
    hud: {
        toggle: () => ipcRenderer.invoke('hud:toggle') as Promise<boolean>,
        onMetrics: (cb: (m: Metrics) => void) => on('hud:metrics', cb),
        onProfile: (cb: (p: GameProfile) => void) => on('hud:profile', cb),
    },
    /** Повтор 30 с: вікно /replay віддає шматки запису на запит Main. */
    /** Скріни з гри цього запуску (Ctrl+Shift+S), найновіші першими. */
    shots: {
        recent: () => ipcRenderer.invoke('shots:recent') as Promise<{ name: string; game: string | null; at: number; data: Uint8Array }[]>,
    },
    /** Чати поверх гри: вікно /chat показує рядки, вікно /reply відповідає. */
    chatOverlay: {
        onLines: (cb: (push: ChatOverlayPush) => void) => on('chat-overlay:lines', cb),
        preview: () => ipcRenderer.invoke('chat-overlay:preview'),
        targets: () => ipcRenderer.invoke('chat-overlay:targets') as Promise<ChatOverlayLine[]>,
        rally: () => ipcRenderer.invoke('chat-overlay:rally') as Promise<OverlayRally | null>,
        closeReply: () => ipcRenderer.invoke('chat-overlay:close-reply'),
    },
    /** Шматочок екрана: вікно /snip обводить, поле чату приймає знімок. */
    snip: {
        image: () => ipcRenderer.invoke('snip:image') as Promise<Uint8Array | null>,
        done: (area: { x: number; y: number; width: number; height: number } | null) => ipcRenderer.invoke('snip:done', area),
        composer: (on: boolean) => ipcRenderer.send('snip:composer', on),
        full: (png: ArrayBuffer) => ipcRenderer.invoke('snip:full', png),
        onShot: (cb: (png: Uint8Array) => void) => on('snip:shot', cb),
    },
    /** Кадри для чернетки звіту сім’ї (Ctrl+Shift+D), лише в пам’яті програми. */
    draft: {
        shots: () => ipcRenderer.invoke('draft:shots') as Promise<DraftShot[]>,
        capture: () => ipcRenderer.invoke('draft:capture') as Promise<boolean>,
        remove: (ids: number[]) => ipcRenderer.invoke('draft:remove', ids),
        onChange: (cb: (count: number) => void) => on('draft:changed', cb),
    },
    replay: {
        save: () => ipcRenderer.invoke('replay:save'),
        onCollect: (cb: (id: number) => void) => on('replay:collect', cb),
        segments: (id: number, segments: ReplaySegment[]) => ipcRenderer.send('replay:segments', id, { segments }),
    },
    /** Пінг до RP-сервера (TCP): медіана й втрати, або null, якщо адреса не підходить. */
    ping: (connect: string, multiplayer?: string) => ipcRenderer.invoke('net:ping', connect, multiplayer) as Promise<{ ping_ms: number; loss_pct: number } | null>,
    /** Автооновлення: прогрес завантаження й «готово до перезапуску». */
    update: {
        state: () => ipcRenderer.invoke('update:state') as Promise<UpdateState>,
        install: () => ipcRenderer.invoke('update:install'),
        onChange: (listener: (state: UpdateState) => void) => on('update', listener),
    },
    /** Приватний файл з API як data: URL (докази звітів). */
    blob: (path: string) => ipcRenderer.invoke('api:blob', path) as Promise<string | null>,
    /** Відкрити сторінку в єдиному вікні (з віджета). */
    nav: {
        open: (path: string) => ipcRenderer.invoke('nav:open', path),
        onGo: (cb: (path: string) => void) => on('nav:go', cb),
        /** Нове повідомлення в чаті зі своїм звуком: мелодію грає вікно, системне сповіщення мовчить. */
        onChatSound: (cb: (sound: string) => void) => on('chat:sound', cb),
    },
    /** Три кроки першого запуску. */
    intro: {
        needed: () => ipcRenderer.invoke('intro:needed') as Promise<boolean>,
        done: () => ipcRenderer.invoke('intro:done') as Promise<void>,
    },
    /** Чат в окремому вікні: open → false, якщо вікон уже чотири; pin без значення — дізнатися стан. */
    conversation: {
        open: (id: number) => ipcRenderer.invoke('conversation:open', id) as Promise<boolean>,
        pin: (on?: boolean) => ipcRenderer.invoke('conversation:pin', on) as Promise<boolean>,
    },
    /** Голосові кімнати (сім’ї, клани, спільноти, сервери, паті). */
    call: {
        join: (room: CallRoom) => ipcRenderer.invoke('call:join', room),
        room: () => ipcRenderer.invoke('call:room') as Promise<CallRoom | null>,
        left: () => ipcRenderer.invoke('call:left'),
        publish: (state: CallState | null) => ipcRenderer.send('call:state', state),
        /** Чужі стрілки поверх мого екрана; null — прибрати вікно. */
        draw: (strokes: DrawStroke[] | null) => ipcRenderer.send('call:draw', strokes),
        onDraw: (cb: (strokes: DrawStroke[]) => void) => on('call:draw', cb),
        onRoom: (cb: (room: CallRoom) => void) => on('call:room', cb),
        onState: (cb: (state: CallState | null) => void) => on('call:state', cb),
        onToggleMute: (cb: () => void) => on<void>('call:toggle-mute', () => cb()),
        /** Рація з гри: кожне натискання (й автоповтор) Ctrl+Shift+T тримає мікрофон увімкненим. */
        onPushToTalk: (cb: () => void) => on<void>('call:ptt', () => cb()),
    },
    studio: {
        cameraStart: () => ipcRenderer.invoke('studio:camera-start') as Promise<void>,
        cameraStop: () => ipcRenderer.invoke('studio:camera-stop') as Promise<void>,
        cameraFrame: (frame: ArrayBuffer) => ipcRenderer.invoke('studio:camera-frame', frame) as Promise<void>,
        audioApps: () => ipcRenderer.invoke('studio:audio-apps') as Promise<AudioApp[]>,
        audioStart: (app: AudioApp) => ipcRenderer.invoke('studio:audio-start', app) as Promise<void>,
        audioStop: (pid: number) => ipcRenderer.invoke('studio:audio-stop', pid) as Promise<void>,
        audioRead: () => ipcRenderer.invoke('studio:audio-read') as Promise<{ pid: number; pcm: Uint8Array; ended: boolean }[]>,
        open: () => ipcRenderer.invoke('studio:open'),
        isOpen: () => ipcRenderer.invoke('studio:is-open') as Promise<boolean>,
        /** Глобальні гарячі клавіші студії (Ctrl+Alt+…); повертає ті, що вдалося зайняти. */
        hotkeys: (on: boolean) => ipcRenderer.invoke('studio:hotkeys', on) as Promise<string[]>,
        onHotkey: (listener: (action: string) => void) => on('studio:hotkey', listener),
        /** Пульт з телефона: увімкнути сервер у локальній мережі (посилання й QR) і надсилати йому стан. */
        remote: (on: boolean) => ipcRenderer.invoke('studio:remote', on) as Promise<{ ok: boolean; url?: string; qr?: string; message?: string } | null>,
        remoteState: (state: unknown) => ipcRenderer.send('studio:remote-state', state),
        /** Джерело «Браузер»: сторінка поза екраном, кадри BGRA приходять у onBrowserFrame. */
        browserOpen: (id: string, url: string, width: number, height: number, css: string) => ipcRenderer.invoke('browser-source:open', id, url, width, height, css) as Promise<boolean>,
        system: () => ipcRenderer.invoke('studio:system') as Promise<{ cpu: number; diskFreeGb: number | null }>,
        browserClose: (id: string) => ipcRenderer.invoke('browser-source:close', id),
        browserReload: (id: string) => ipcRenderer.invoke('browser-source:reload', id),
        onBrowserFrame: (listener: (frame: { id: string; width: number; height: number; data: Uint8Array }) => void) => on('browser-source:frame', listener),
        load: <T>(key: string) => ipcRenderer.invoke('store:get', key) as Promise<T | null>,
        persist: (key: string, value: unknown) => ipcRenderer.invoke('store:set', key, value),
        sources: () => ipcRenderer.invoke('capture:sources') as Promise<CaptureSource[]>,
        save: (bytes: ArrayBuffer, name: string) => ipcRenderer.invoke('studio:save', bytes, name) as Promise<string | null>,
        /** Запис потоком на диск: відкрити (кількість окремих доріжок), слати шматки, закрити — перепаковка в MKV/MP4. */
        recOpen: (tracks: number) => ipcRenderer.invoke('studio:rec-open', tracks) as Promise<string>,
        recChunk: (id: string, track: number, bytes: ArrayBuffer) => ipcRenderer.send('studio:rec-chunk', id, track, bytes),
        recClose: (id: string, o: { format: string; titles: string[]; startedAt: number; part: number; folder?: string }) =>
            ipcRenderer.invoke('studio:rec-close', id, o) as Promise<{ ok: boolean; path: string | null; message?: string }>,
        recFolder: (current?: string) => ipcRenderer.invoke('studio:rec-folder', current) as Promise<string | null>,
        recShow: (folder?: string) => ipcRenderer.invoke('studio:rec-show', folder),
        /** Буфер повтору: склеїти шматки, лишити останні seconds с — у «Відео/GameCon» і в «Моменти». */
        replay: (segments: { start: number; end: number; data: ArrayBuffer }[], seconds: number, title: string) =>
            ipcRenderer.invoke('studio:replay', segments, seconds, title) as Promise<{ ok: boolean; path: string | null; moment: boolean; message?: string }>,
        rtmpStart: (url: string | string[], bitrate: number, fps: number, codec?: { encoder?: string; preset?: string }, lane?: 'main' | 'vertical') => ipcRenderer.invoke('rtmp:start', url, bitrate, fps, codec, lane) as Promise<{ ok: boolean; message?: string }>,
        encoders: () => ipcRenderer.invoke('studio:encoders') as Promise<{ id: string; label: string }[]>,
        speedTest: () => ipcRenderer.invoke('studio:speedtest') as Promise<{ ok: boolean; kbps?: number; message?: string }>,
        rtmpChunk: (bytes: ArrayBuffer, lane?: 'main' | 'vertical') => ipcRenderer.send('rtmp:chunk', bytes, lane),
        rtmpStop: (lane?: 'main' | 'vertical') => ipcRenderer.invoke('rtmp:stop', lane),
        onRtmpClosed: (listener: (code: number | null) => void) => on('rtmp:closed', listener),
        onRtmpLog: (listener: (line: string) => void) => on('rtmp:log', listener),
        /** Спільний чат рестріму: Twitch, YouTube і Kick однією стрічкою. */
        chatStart: (sources: ChatSource[]) => ipcRenderer.invoke('chat:start', sources),
        chatStop: () => ipcRenderer.invoke('chat:stop'),
        onChatMessage: (listener: (line: ChatLine) => void) => on('chat:message', listener),
        onChatStatus: (listener: (status: ChatStatus) => void) => on('chat:status', listener),
    },
};

contextBridge.exposeInMainWorld('gamecon', api);

export type GameConApi = typeof api;
