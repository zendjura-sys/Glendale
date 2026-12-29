/** Чати, які людина відкривала, від останнього. Спільні для вікон програми, лише на цьому комп’ютері. */
const KEY = 'gc-recent-chats';
export const RECENT_LIMIT = 8;

export type RecentChat = { id: number; title: string; avatar_url: string | null; unread: number; peer?: { avatar_url?: string | null; is_online?: boolean } | null };

let current: number | null = null;

export function recentIds(): number[] {
    try {
        const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
        return Array.isArray(saved) ? saved.filter((x): x is number => Number.isSafeInteger(x)) : [];
    } catch {
        return [];
    }
}

/** Чат відкрито в цьому вікні; повертає «закрито». */
export function chatOpened(id: number): () => void {
    current = id;
    localStorage.setItem(KEY, JSON.stringify([id, ...recentIds().filter((x) => x !== id)].slice(0, 30)));
    return () => {
        if (current === id) current = null;
    };
}

export const currentChat = (): number | null => current;

/** Спершу ті, що відкривали, далі решта за свіжістю повідомлень. Чатів, яких уже немає у списку, не показуємо. */
export function orderRecent<T extends { id: number }>(list: T[], ids: number[]): T[] {
    const opened = ids.map((id) => list.find((c) => c.id === id)).filter((c) => c !== undefined);
    return [...opened, ...list.filter((c) => !ids.includes(c.id))].slice(0, RECENT_LIMIT);
}

/** Крок по колу: Tab уперед, Shift+Tab назад. */
export const stepIn = (length: number, index: number, back: boolean): number => (length === 0 ? 0 : (index + (back ? length - 1 : 1)) % length);

/** Недописане в полі чату: інший чат відкрили — воно чекає на поверненні. Живе, доки відкрите вікно. */
export type ChatDraft<R = unknown> = { text: string; files: File[]; reply: R | null };
const drafts = new Map<number, ChatDraft>();
export const chatDraft = <R>(id: number): ChatDraft<R> | undefined => drafts.get(id) as ChatDraft<R> | undefined;
export function keepDraft(id: number, draft: ChatDraft): void {
    if (draft.text.trim() || draft.files.length > 0) drafts.set(id, draft);
    else drafts.delete(id);
}
/** Вийшли з акаунта: наступна людина за цим комп’ютером чужого недописаного не побачить. */
export function forgetChats(): void {
    drafts.clear();
    localStorage.removeItem(KEY);
}
