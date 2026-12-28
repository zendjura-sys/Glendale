import { BrowserWindow, ipcMain, type WebContents } from 'electron';
import { browserSourceUrl } from './studio-hotkeys';

/**
 * Джерело «Браузер» студії: сторінка за посиланням рендериться поза екраном (offscreen),
 * кадри (BGRA) летять у вікно студії й малюються на полотні — як у OBS.
 */
type Page = { win: BrowserWindow; owner: WebContents };
const pages = new Map<string, Page>();

function close(id: string): void {
    const page = pages.get(id);
    if (!page) return;
    pages.delete(id);
    if (!page.win.isDestroyed()) page.win.destroy();
}

export function registerBrowserSources(): void {
    ipcMain.handle('browser-source:open', (e, id: string, rawUrl: string, width: number, height: number, css: string) => {
        close(id);
        const url = browserSourceUrl(rawUrl);
        if (!url) return false;
        const w = Math.max(64, Math.min(1920, Math.round(width)));
        const h = Math.max(64, Math.min(1080, Math.round(height)));
        const win = new BrowserWindow({
            show: false,
            width: w,
            height: h,
            transparent: true,
            frame: false,
            webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
        });
        const owner = e.sender;
        pages.set(id, { win, owner });
        win.webContents.setAudioMuted(true);
        win.webContents.setFrameRate(30);
        // Сторінка не відкриває нових вікон і не йде з адреси, яку дав стример.
        win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        win.webContents.on('did-finish-load', () => {
            if (css.trim()) void win.webContents.insertCSS(css);
        });
        win.webContents.on('paint', (_ev, _dirty, image) => {
            if (owner.isDestroyed()) return close(id);
            const size = image.getSize();
            owner.send('browser-source:frame', { id, width: size.width, height: size.height, data: image.toBitmap() });
        });
        owner.once('destroyed', () => {
            for (const [key, p] of pages) if (p.owner === owner) close(key);
        });
        void win.loadURL(url).catch(() => undefined);
        return true;
    });
    ipcMain.handle('browser-source:close', (_e, id: string) => close(id));
    ipcMain.handle('browser-source:reload', (_e, id: string) => pages.get(id)?.win.webContents.reloadIgnoringCache());
}
