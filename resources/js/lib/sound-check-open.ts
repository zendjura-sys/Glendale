const EVENT = 'gc:sound-check';

/** Відкрити «Перевірити звук» з будь-якого місця сайту. */
export function openSoundCheck(): void {
    window.dispatchEvent(new Event(EVENT));
}

export function onSoundCheck(open: () => void): () => void {
    window.addEventListener(EVENT, open);

    return () => window.removeEventListener(EVENT, open);
}
