/**
 * Tailwind пише кожен напівпрозорий колір двічі: простий запис і той самий через color-mix() у @supports.
 * Простий потрібен лише браузерам до Chrome 111 / Safari 16.2, а Tailwind 4 їх і так не підтримує
 * (@layer, @property). Лишаємо один запис — стилі на 70 КБ менші, вигляд той самий.
 */
// Початок селектора — лише від межі правила: інакше «.a,.b{…}» з парою для самого «.b» фарбувало б і «.a».
const PAIR =
    /(?<=^|[{};])([^{};]+)\{([^{}]+)\}@supports \(color:color-mix\(in lab, ?red, ?red\)\)\{\1\{([^{}]+)\}\}/g;

const name = (declaration) => declaration.slice(0, declaration.indexOf(':'));

/** Крапки з комою в url(data:…;base64) не ділять оголошення. */
const split = (body) => body.split(/;(?![^(]*\))/).filter(Boolean);

export function unwrapColorMix(css) {
    return css.replace(PAIR, (_, selector, plain, mixed) => {
        const replaced = new Set(split(mixed).map(name));
        const rest = split(plain).filter((d) => !replaced.has(name(d)));

        return `${selector}{${[...rest, mixed].join(';')}}`;
    });
}

/** @returns {import('vite-plus').Plugin} */
export function slimCss() {
    return {
        name: 'gc-slim-css',
        apply: 'build',
        enforce: 'post',
        generateBundle(_, bundle) {
            for (const file of Object.values(bundle)) {
                if (file.type === 'asset' && file.fileName.endsWith('.css'))
                    file.source = unwrapColorMix(String(file.source));
            }
        },
    };
}
