import { type ChatOverlayLine, chatPollPath, type ChatOverlaySettings, type OverlayRally, rallyLine, replyTargets } from './pure';
import type { Session } from './session';
import type { WindowManager } from './windows';

type Poll = { cursor: number; quiet: string | null; messages: ChatOverlayLine[]; rally?: OverlayRally | null };

/**
 * Чати поверх гри. Це звичайне прозоре вікно Windows над грою: у процес гри нічого не вставляємо
 * й нічого з нього не читаємо, тож античит не чіпаємо. Ціна цього — в ексклюзивному повноекранному
 * режимі гра малює екран сама, і вікна не видно. Кліки й клавіші вікно не перехоплює.
 */
export class ChatOverlay {
    private timer: NodeJS.Timeout | null = null;
    private cursor: number | null = null;
    private history: ChatOverlayLine[] = [];
    private busy = false;
    /** Збір сім’ї, який чекає на відповідь: його показує й вікно швидкої відповіді. */
    private call: OverlayRally | null = null;
    private shownCall = 0;

    constructor(
        private readonly deps: {
            session: Session;
            windows: WindowManager;
            settings: () => ChatOverlaySettings;
            streaming: () => boolean;
            replyKey: () => string | null;
            hudCorner: () => 'tl' | 'tr' | 'bl' | 'br' | null;
        },
    ) {}

    /** Викликається на старті й кінці гри та після зміни налаштувань. */
    apply(inGame: boolean): void {
        const { session, windows, settings } = this.deps;
        const s = settings();
        if (!inGame || !s.on || s.kinds.length === 0 || !session.signedIn) {
            this.stop();
            return;
        }
        windows.openChat(s.corner, s.opacity, this.deps.hudCorner());
        if (this.timer) return;
        this.timer = setInterval(() => void this.tick(), 5000);
        void this.tick();
    }

    /** Зразок у вибраному куті, щоб підібрати місце без гри. */
    preview(): void {
        const s = this.deps.settings();
        const send = (): void => {
            const at = new Date().toISOString();
            this.show([{ id: Date.now(), conversation_id: 0, kind: 'family', title: 'Чат сім’ї', author: 'Приклад', text: 'Так виглядатимуть повідомлення в грі', hidden: null, created_at: at }]);
        };
        this.deps.windows.openChat(s.corner, s.opacity, this.deps.hudCorner());
        const web = this.deps.windows.chat?.webContents;
        if (web?.isLoading()) web.once('did-finish-load', () => setTimeout(send, 200));
        else send();
        if (!this.timer) setTimeout(() => !this.timer && this.deps.windows.closeChat(), (s.seconds + 1) * 1000);
    }

    /** Кому можна відповісти: останні чати, що писали під час цієї гри. */
    targets(): ChatOverlayLine[] {
        return this.deps.streaming() ? [] : replyTargets(this.history);
    }

    get rally(): OverlayRally | null {
        return this.call && Date.parse(this.call.expires_at) > Date.now() ? this.call : null;
    }

    private stop(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        this.cursor = null;
        this.history = [];
        this.call = null;
        this.deps.windows.closeChat();
    }

    private async tick(): Promise<void> {
        // Повільна мережа: другий запит з тим самим курсором показав би повідомлення двічі.
        if (this.busy) return;
        this.busy = true;
        try {
            const res = await this.deps.session.request('GET', chatPollPath(this.deps.settings(), this.cursor));
            if (!res.ok || !this.timer) {
                // Вийшли з акаунта, плагін вимкнули або розділу немає в режимі людини: більше не питаємо до наступної гри.
                if (!res.ok && [401, 403, 404].includes(res.status)) this.stop();
                return;
            }
            const data = res.data as Poll;
            this.cursor = data.cursor;
            this.call = data.rally ?? null;
            if (this.call && this.call.id !== this.shownCall) {
                this.shownCall = this.call.id;
                // Одного показу на звичайні 8 секунд замало: у бою його легко пропустити.
                this.show([rallyLine(this.call, this.deps.replyKey())], 25);
            }
            if (data.messages.length) this.show(data.messages);
        } finally {
            this.busy = false;
        }
    }

    private show(lines: ChatOverlayLine[], seconds?: number): void {
        this.history = [...this.history, ...lines.filter((l) => l.conversation_id > 0)].slice(-40);
        this.deps.windows.chat?.webContents.send('chat-overlay:lines', { lines, settings: { ...this.deps.settings(), ...(seconds ? { seconds, hideText: false } : {}) }, streaming: this.deps.streaming() });
    }
}
