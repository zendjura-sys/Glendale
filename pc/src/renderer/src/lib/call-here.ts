/** Дзвінок, відкритий саме в цій програмі: решту «моїх» дзвінків пропонуємо перенести сюди. */
let current: number | null = null;

export const callHere = (): number | null => current;

let timer: ReturnType<typeof setTimeout> | undefined;

export function setCallHere(id: number): void {
    clearTimeout(timer);
    current = id;
}

/** Сервер дізнається про вихід за мить: доти свій же дзвінок не пропонуємо. */
export function leaveHere(): void {
    clearTimeout(timer);
    timer = setTimeout(() => (current = null), 4000);
}
