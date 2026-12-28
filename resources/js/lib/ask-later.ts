/**
 * Запит під час набору, для `return` в useEffect: чекаємо паузу, а відповідь на попередній текст відкидаємо.
 * Без цього повільна відповідь на «мін» затирала б уже показане для «майнкрафт».
 */
export function askLater<T>(
    ms: number,
    ask: () => Promise<T>,
    done: (answer: T) => void,
    failed: () => void = () => undefined,
): () => void {
    let live = true;
    const timer = setTimeout(() => {
        void ask().then(
            (answer) => {
                if (live) done(answer);
            },
            () => {
                if (live) failed();
            },
        );
    }, ms);

    return () => {
        live = false;
        clearTimeout(timer);
    };
}
