import { type BrowserWindow, clipboard, ClipboardItem, desktopCapturer, ipcMain, type NativeImage, Notification, powerMonitor, screen, shell, systemPreferences, type WebContents } from 'electron';
import { type Area, cropArea } from './pure';
import type { WindowManager } from './windows';

type Shot = { win: BrowserWindow; image: NativeImage };

/**
 * Шматочок екрана в чат: екран завмирає й темніє на кожному моніторі, людина обводить потрібне, і знімок лягає
 * в поле відкритого чату, а без чату — у буфер. Нічого не надсилається саме й не пишеться на диск.
 */
export class Snip {
    private shots: Shot[] = [];
    private busy = false;
    /** Вікна, де зараз є поле чату; останнє активне — у кінці. */
    private composers: WebContents[] = [];

    constructor(private readonly o: { windows: () => WindowManager; playing: () => boolean }) {
        ipcMain.on('snip:composer', (e, on: unknown) => {
            this.composers = this.composers.filter((c) => c !== e.sender && !c.isDestroyed());
            if (on === true) this.composers.push(e.sender);
        });
        ipcMain.handle('snip:image', (e) => this.shots.find((s) => s.win.webContents === e.sender)?.image.toJPEG(90) ?? null);
        ipcMain.handle('snip:done', (e, area: Area | null) => this.finish(e.sender, area));
        // Поле чату вже повне (10 файлів) — знімок не губимо.
        ipcMain.handle('snip:full', (_e, png: ArrayBuffer) => this.copy(png));
    }

    /** Клавіша ще раз — скасувати. */
    async toggle(): Promise<void> {
        if (this.shots.length) return this.close();
        if (this.busy || powerMonitor.getSystemIdleState(3600) === 'locked') return;
        if (process.platform === 'darwin' && ['denied', 'restricted'].includes(systemPreferences.getMediaAccessStatus('screen'))) {
            this.note('Потрібен дозвіл на запис екрана', 'Натисніть, щоб відкрити налаштування Mac, увімкніть GameCon і перезапустіть програму.', () => void shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'));
            return;
        }
        this.busy = true;
        try {
            await this.open();
        } finally {
            this.busy = false;
        }
    }

    private async open(): Promise<void> {
        const displays = screen.getAllDisplays();
        const near = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
        const side = (key: 'width' | 'height'): number => Math.max(...displays.map((d) => Math.round(d.size[key] * d.scaleFactor)));
        const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: side('width'), height: side('height') } }).catch(() => []);
        const ready = sources.filter((s) => !s.thumbnail.isEmpty());
        // Wayland віддає один екран, який людина вибрала сама, і не каже, який саме.
        const pairs = displays.flatMap((d) => {
            const source = ready.find((s) => s.display_id === String(d.id));
            return source ? [{ d, image: source.thumbnail }] : [];
        });
        if (!pairs.length && ready[0]) pairs.push({ d: near, image: ready[0].thumbnail });
        if (!pairs.length) return this.note('Не вдалося зняти екран', 'Перевірте, чи дозволено GameCon бачити екран.');
        for (const { d, image } of pairs) {
            const win = this.o.windows().openSnip(d.bounds, d.id === near.id || pairs.length === 1);
            this.shots.push({ win, image });
            // Esc працює, навіть якщо вікно ще не намалювалося; зависле вікно не лишиться поверх екрана.
            win.webContents.on('before-input-event', (e, input) => {
                if (input.type !== 'keyDown' || input.key !== 'Escape') return;
                e.preventDefault();
                this.close();
            });
            win.webContents.on('render-process-gone', () => this.close());
            win.webContents.on('did-fail-load', () => this.close());
            win.on('closed', () => this.close());
        }
    }

    private close(): void {
        const open = this.shots;
        this.shots = [];
        for (const { win } of open) if (!win.isDestroyed()) win.destroy();
    }

    private finish(sender: WebContents, area: Area | null): void {
        const shot = this.shots.find((s) => s.win.webContents === sender);
        const rect = shot && area ? cropArea(area, shot.image.getSize()) : null;
        this.close();
        if (!shot || !rect) return;
        const png = shot.image.crop(rect).toPNG();
        const target = this.composers.filter((c) => !c.isDestroyed()).at(-1);
        if (!target) return void this.copy(png);
        target.send('snip:shot', png);
        // У грі вікно не вискакує: знімок чекає в полі чату.
        if (this.o.playing()) this.note('Знімок у полі чату', 'Натисніть, щоб відкрити чат і надіслати.', () => this.o.windows().raise(target));
        else this.o.windows().raise(target);
    }

    private async copy(png: Buffer | ArrayBuffer): Promise<void> {
        const image = new Blob([new Uint8Array(png)], { type: 'image/png' });
        await clipboard.write([new ClipboardItem({ 'image/png': image })]).then(
            () => this.note('Знімок у буфері', 'Вставте його там, де потрібно.'),
            () => this.note('Знімок не збережено', 'Буфер зайнятий іншою програмою. Спробуйте ще раз.'),
        );
    }

    private note(title: string, body: string, click?: () => void): void {
        const note = new Notification({ title, body, silent: true });
        if (click) note.on('click', click);
        note.show();
    }
}
