import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// Per-user x64 DirectShow COM server and video input device moniker.
const clsid = '{7E5A3620-A91E-4671-A3D0-15AD9C18BD75}';
const root = 'HKCU\\Software\\Classes\\CLSID\\';
const filter = root + clsid;
const device = root + '{860BB310-5D01-11D0-BD3B-00A0C911CE86}\\Instance\\' + clsid;
const name = 'GameCon LiveCast';

export function configureCamera(dll: string | null) {
    if (process.platform !== 'win32' || process.arch !== 'x64') return;
    const reg = (...args: string[]) => execFileSync(join(process.env.SystemRoot!, 'System32', 'reg.exe'),
        [...args, '/f', '/reg:64'], { windowsHide: true, stdio: 'ignore' });
    if (!dll) {
        for (const key of [device, filter]) {
            try { reg('delete', key); } catch { /* already removed */ }
        }
        return;
    }
    if (!existsSync(dll)) throw new Error('Відсутній модуль камери LiveCast.');
    const server = filter + '\\InprocServer32';
    reg('add', filter, '/ve', '/d', name);
    reg('add', server, '/ve', '/d', dll);
    reg('add', server, '/v', 'ThreadingModel', '/d', 'Both');
    reg('add', device, '/v', 'CLSID', '/d', clsid);
    reg('add', device, '/v', 'FriendlyName', '/d', name);
}
