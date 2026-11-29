// Тести йдуть у Node без браузера: рендереру досить заглушок window, Audio й localStorage
// (плеєр створюється під час імпорту модулів). Мережі, Electron і DOM тут немає.
const g = globalThis as unknown as Record<string, unknown>;
g.window ??= {};
g.localStorage ??= { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
g.Audio ??= class {
    volume = 1;
    currentTime = 0;
    duration = 0;
    addEventListener(): void {}
    play(): Promise<void> {
        return Promise.resolve();
    }
    pause(): void {}
};
