import type { ApiResult } from './session';

/** Команда старша за це не виконується: ПК міг спати, а людина — передумати. */
export const COMMAND_MS = 20_000;
const BASE = '/api/v1/site/pc/remote';

type Launched = { ok: boolean; reason?: string };
export type RemoteDeps = {
    request: (method: string, path: string, body?: unknown) => Promise<ApiResult>;
    /** Дозволено людиною й вона увійшла. */
    allowed: () => boolean;
    device: string;
    name: string;
    /** Номери ігор цього комп’ютера: `лаунчер:ключ`. */
    games: () => Promise<string[]>;
    launch: (id: string) => Promise<Launched>;
    now?: () => number;
};

/**
 * Запуск гри з телефона: програма сама питає сервер, тож ззовні до комп’ютера ніхто не підключається.
 * Приходить лише номер запису зі списку — ні шляху, ні команди.
 */
export class RemoteLaunch {
    private sent: string | null = null;
    private running: Promise<void> | null = null;
    /** Сервер відмовив (функцію вимкнено, немає мережі) — питаємо раз на хвилину, а не щокілька секунд. */
    private quietUntil = 0;
    private readonly now: () => number;

    constructor(private readonly deps: RemoteDeps) {
        this.now = deps.now ?? Date.now;
    }

    async tick(): Promise<void> {
        if (this.running || this.now() < this.quietUntil || !this.deps.allowed()) return;
        this.running = this.ask().finally(() => (this.running = null));
        await this.running;
    }

    private async ask(): Promise<void> {
        const games = await this.deps.games();
        const list = JSON.stringify(games);
        const asked = this.now();
        const res = await this.deps.request('POST', `${BASE}/beat`, { device: this.deps.device, name: this.deps.name, ...(list === this.sent ? {} : { games }) });
        if (!res.ok) {
            this.quietUntil = this.now() + (res.status === 0 ? 10_000 : 60_000);
            return;
        }
        const data = res.data as { command?: { id: string; game: string } | null; need_games?: boolean } | null;
        this.sent = data?.need_games ? null : list;
        const command = data?.command;
        // Поки чекали відповіді, ПК міг заснути, а дозвіл — зникнути.
        if (!command || this.now() - asked > COMMAND_MS || !this.deps.allowed()) return;
        const done = games.includes(command.game) ? await this.deps.launch(command.game) : { ok: false, reason: 'missing' };
        const status = done.ok ? 'started' : done.reason === 'missing' || done.reason === 'client' ? done.reason : 'failed';
        await this.deps.request('POST', `${BASE}/commands/${command.id}`, { device: this.deps.device, status });
    }

    /** Дозвіл уже знято (вимикач або вихід з акаунта): телефон більше не бачить цього комп’ютера. */
    async forget(): Promise<void> {
        // Запит, що вже в дорозі, інакше повернув би комп’ютер у список.
        await this.running?.catch(() => undefined);
        this.sent = null;
        this.quietUntil = 0;
        await this.deps.request('DELETE', `${BASE}/${this.deps.device}`);
    }
}
