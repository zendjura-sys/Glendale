/**
 * На Android довге натискання пробілу відкриває перемикач мови клавіатури.
 * Chrome в цей момент підскролює фокус на кілька десятків пікселів, поле
 * «з'їжджає», і система ховає клавіатуру. Дрібні скроли без дотику до сторінки
 * повертаємо назад; жест користувача і відкриття клавіатури (великий стрибок)
 * не чіпаємо.
 */
export function installKeyboardGuard(): void {
    if (typeof window === 'undefined') return;
    if (!window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
        return;
    }

    let touchedAt = 0;
    let savedX = window.scrollX;
    let savedY = window.scrollY;
    let locking = false;

    const markTouch = () => {
        touchedAt = performance.now();
    };

    const typing = () => {
        const el = document.activeElement;

        return (
            el instanceof HTMLInputElement ||
            el instanceof HTMLTextAreaElement ||
            (el instanceof HTMLElement && el.isContentEditable)
        );
    };

    const pin = () => {
        if (locking) return;

        const recent = performance.now() - touchedAt < 1200;

        if (!typing() || recent) {
            savedX = window.scrollX;
            savedY = window.scrollY;

            return;
        }

        const dy = Math.abs(window.scrollY - savedY);
        const dx = Math.abs(window.scrollX - savedX);

        if ((dy === 0 && dx === 0) || dy > 96 || dx > 96) {
            savedX = window.scrollX;
            savedY = window.scrollY;

            return;
        }

        locking = true;
        window.scrollTo(savedX, savedY);
        requestAnimationFrame(() => {
            locking = false;
        });
    };

    document.addEventListener('touchstart', markTouch, { passive: true });
    document.addEventListener('touchmove', markTouch, { passive: true });
    window.addEventListener('scroll', pin, { passive: true });
    window.visualViewport?.addEventListener('scroll', pin);
}

/** Змінюємо лише виділений фрагмент, зберігаючи звичайний текст у формах. */
export function formatSelection(event: KeyboardEvent): void {
    const field = event.target;
    if (
        !(field instanceof HTMLTextAreaElement) ||
        field.readOnly ||
        field.disabled ||
        event.isComposing ||
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        field.selectionStart === field.selectionEnd ||
        field.matches('[data-plain], [spellcheck="false"]')
    )
        return;
    const marker =
        event.code === 'KeyB'
            ? '**'
            : event.code === 'KeyI'
              ? '*'
              : event.code === 'KeyU'
                ? '[u]'
                : null;
    if (!marker) return;
    const endMarker = marker === '[u]' ? '[/u]' : marker;
    const { selectionStart: start, selectionEnd: end, value } = field;
    // Кожен рядок має завершену пару маркерів.
    const selected = value.slice(start, end);
    if (!selected.trim()) return;
    const separator = endMarker + '\n' + marker;
    const remove =
        value.slice(0, start).endsWith(marker) &&
        value.slice(end).startsWith(endMarker) &&
        !selected.split(separator).some((line) => line.includes('\n'));
    const replacement = remove
        ? selected.split(separator).join('\n')
        : marker + selected.replaceAll('\n', separator) + endMarker;
    const from = remove ? start - marker.length : start;
    const to = remove ? end + endMarker.length : end;
    if (
        field.maxLength >= 0 &&
        value.length - (to - from) + replacement.length > field.maxLength
    )
        return;
    event.preventDefault();
    field.setRangeText(replacement, from, to);
    field.setSelectionRange(
        from + (remove ? 0 : marker.length),
        from + replacement.length - (remove ? 0 : endMarker.length),
    );
    field.dispatchEvent(new Event('input', { bubbles: true }));
}
