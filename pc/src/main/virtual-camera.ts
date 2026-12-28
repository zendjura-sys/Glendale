import { app, ipcMain, type WebContents } from 'electron';
import { join } from 'node:path';
import type { Core } from './native';
import { configureCamera } from './camera-registry';

export function cameraPath() {
    return join(app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked') : app.getAppPath(), 'native', 'GameConCamera.dll');
}

function prepare() {
    if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Потрібна Windows x64.');
    const path = cameraPath();
    configureCamera(path);
    return path;
}

export function registerCamera(owner: WebContents, core: Pick<Core, 'cameraStart' | 'cameraFrame' | 'cameraStop'>, setup = prepare) {
    let active = false;
    function stop() {
        if (active) core.cameraStop();
        active = false;
    }
    const actions = {
        start() {
            if (active) return;
            core.cameraStart(setup());
            active = true;
        },
        frame(bytes: unknown) {
            if (!active || !(bytes instanceof ArrayBuffer) || bytes.byteLength !== 1280 * 720 * 4) throw new Error('Некоректний кадр.');
            core.cameraFrame(Buffer.from(bytes));
        },
        stop,
    };
    for (const [name, action] of Object.entries(actions)) {
        ipcMain.handle('studio:camera-' + name, (event, data: unknown) => {
            if (event.sender !== owner || event.senderFrame !== owner.mainFrame || !owner.getURL().endsWith('#/studio')) {
                throw new Error('Доступно лише у студії LiveCast.');
            }
            action(data);
        });
    }
    owner.on('did-start-loading', stop);
    owner.on('render-process-gone', stop);
    owner.once('destroyed', () => {
        stop();
        for (const name of Object.keys(actions)) ipcMain.removeHandler('studio:camera-' + name);
    });
}
