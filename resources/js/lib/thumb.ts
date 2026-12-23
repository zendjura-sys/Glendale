/**
 * Легкі копії картинок (App\Services\Media\ImageThumbs): `/storage/a/b.webp` → `/storage/thumb/640/a/b.webp.avif`.
 * Копії ще немає або браузер не вміє AVIF — installThumbFallback() повертає оригінал.
 */
export type ThumbWidth = 160 | 640 | 1280;

const ORIGINAL =
    /^((?:https?:\/\/[^/]+)?\/storage\/)(.+\.(?:jpe?g|png|webp))$/i;
const SKIP = /^(?:thumb|moments|support-tmp|stickers)\//;
const THUMB = /(\/storage\/)thumb\/\d+\/(.+)\.(?:avif|webp)$/;

let ext = 'webp';
/** Копії, яких не знайшлося за цей візит: удруге не питаємо. */
const missing = new Set<string>();

export function setThumbExt(value: string | undefined): void {
    if (value) ext = value;
}

export function thumb(url: string, width: ThumbWidth): string;
export function thumb(
    url: string | null | undefined,
    width: ThumbWidth,
): string | undefined;
export function thumb(
    url: string | null | undefined,
    width: ThumbWidth,
): string | undefined {
    if (!url) return undefined;
    const match = ORIGINAL.exec(url);
    if (!match || SKIP.test(match[2])) return url;

    const copy = `${match[1]}thumb/${width}/${match[2]}.${ext}`;

    return missing.has(copy) ? url : copy;
}

/** Фото в стрічці: телефон бере 640, великий екран — 1280. */
export function thumbSet(url: string): { src: string; srcSet?: string } {
    const small = thumb(url, 640);
    const large = thumb(url, 1280);
    if (small === url || large === url) return { src: url };

    return { src: small, srcSet: `${small} 640w, ${large} 1280w` };
}

/** Адреса оригіналу за адресою копії; не копія — null. */
export function originalOf(url: string): string | null {
    return THUMB.test(url) ? url.replace(THUMB, '$1$2') : null;
}

/** Один слухач на весь сайт: копія не відкрилась — ставимо оригінал, до onError самого компонента справа не доходить. */
export function installThumbFallback(): void {
    if (typeof document === 'undefined') return;
    document.addEventListener(
        'error',
        (event) => {
            const image = event.target;
            if (!(image instanceof HTMLImageElement)) return;
            const failed = image.currentSrc || image.src;
            const original = originalOf(failed);
            if (!original) return;
            missing.add(failed);
            missing.add(new URL(failed, location.href).pathname);
            event.stopPropagation();
            image.removeAttribute('srcset');
            image.src = original;
        },
        true,
    );
}
