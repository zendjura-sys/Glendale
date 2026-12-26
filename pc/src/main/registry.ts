import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseReg, type RegKey } from './launcher-files';

/** Список установлених програм Windows: для всіх (64 і 32 біти) і для цієї людини. */
export async function uninstallList(): Promise<RegKey[]> {
    const key = 'Microsoft\\Windows\\CurrentVersion\\Uninstall';
    return (await Promise.all([`HKLM\\SOFTWARE\\WOW6432Node\\${key}`, `HKLM\\SOFTWARE\\${key}`, `HKCU\\Software\\${key}`].map(readReg))).flat();
}

/**
 * Гілка реєстру Windows. Саме `reg export`: він пише UTF-16, а `reg query` ламає кирилицю в шляхах.
 * Немає ключа чи прав — порожньо.
 */
export async function readReg(key: string): Promise<RegKey[]> {
    if (process.platform !== 'win32') return [];
    const dir = await mkdtemp(join(tmpdir(), 'gc-reg-'));
    const file = join(dir, 'key.reg');
    try {
        await new Promise<void>((resolve) => execFile(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe'), ['export', key, file, '/y'], { windowsHide: true, timeout: 15_000 }, () => resolve()));
        return parseReg((await readFile(file, 'utf16le')).replace(/^\uFEFF/, ''));
    } catch {
        return [];
    } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
}
