import { LOCALE, pluralForm, tr } from '@/lib/i18n';

const relative = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
const dayMonth = new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'long',
});
const dayMonthYear = new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
});
const timeOnly = new Intl.DateTimeFormat(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
});

/** Сирий час із бази («2026-12-24 01:25:00») — це UTC сервера, а не час людини. */
function parse(iso: string): Date {
    return new Date(
        /^\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d)?$/.test(iso)
            ? `${iso.replace(' ', 'T')}Z`
            : iso,
    );
}

/**
 * «щойно», «5 хв тому», «вчора о 14:20», «12 березня о 09:10».
 */
export function timeAgo(iso: string): string {
    const date = parse(iso);
    const seconds = Math.round((Date.now() - date.getTime()) / 1000);

    if (seconds < 45) {
        return tr('щойно');
    }

    if (seconds < 3600) {
        return relative.format(-Math.round(seconds / 60), 'minute');
    }

    if (seconds < 6 * 3600) {
        return relative.format(-Math.round(seconds / 3600), 'hour');
    }

    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
        return tr('сьогодні о {format}', { format: timeOnly.format(date) });
    }

    if (date.toDateString() === yesterday.toDateString()) {
        return tr('вчора о {format}', { format: timeOnly.format(date) });
    }

    const formatter =
        date.getFullYear() === today.getFullYear() ? dayMonth : dayMonthYear;

    return tr('{format} о {format2}', {
        format: formatter.format(date),
        format2: timeOnly.format(date),
    });
}

const shortDay = new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'short',
});

export function clockTime(iso: string): string {
    return timeOnly.format(parse(iso));
}

/**
 * Час у списку бесід: «14:20», «вчора», «12 бер.», «12.03.24».
 */
export function shortTime(iso: string): string {
    const date = parse(iso);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
        return timeOnly.format(date);
    }

    if (date.toDateString() === yesterday.toDateString()) {
        return tr('вчора');
    }

    return date.getFullYear() === today.getFullYear()
        ? shortDay.format(date)
        : date.toLocaleDateString(LOCALE);
}

/**
 * Роздільник днів у чаті: «Сьогодні», «Вчора», «12 березня».
 */
export function dayLabel(iso: string): string {
    const date = parse(iso);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (date.toDateString() === today.toDateString()) return tr('Сьогодні');
    if (date.toDateString() === yesterday.toDateString()) return tr('Вчора');

    return formatDate(iso, date.getFullYear() !== today.getFullYear());
}

export function formatDate(iso: string, withYear = true): string {
    // «2027 р.» не розривається між рядками.
    return (withYear ? dayMonthYear : dayMonth)
        .format(parse(iso))
        .replace(' р.', '\u00a0р.');
}

/** День і час, минулий чи майбутній: «Сьогодні, 19:00», «26 грудня, 09:00». */
export function dayTime(iso: string): string {
    return `${dayLabel(iso)}, ${clockTime(iso)}`;
}

const monthYear = new Intl.DateTimeFormat(LOCALE, {
    month: 'long',
    year: 'numeric',
});

/** Заголовок місяця: «Грудень 2026 р.». */
export function monthLabel(iso: string): string {
    const text = monthYear.format(parse(iso));

    return text.charAt(0).toLocaleUpperCase(LOCALE) + text.slice(1);
}

const SHORT = [
    { at: 1e9, suffix: 'B' },
    { at: 1e6, suffix: 'M' },
    { at: 1e3, suffix: 'K' },
] as const;

/** Коротке число: 999 → 999, 1 000 → 1K, 15 300 → 15,3K, 1 000 000 → 1M. */
export function shortNumber(value: number): string {
    if (!Number.isFinite(value)) {
        return '0';
    }
    const abs = Math.abs(value);
    const sign = value < 0 ? '−' : '';
    for (const { at, suffix } of SHORT) {
        if (abs >= at) {
            const scaled = abs / at;
            const digits = scaled < 100 ? 1 : 0;
            const text = new Intl.NumberFormat(LOCALE, {
                maximumFractionDigits: digits,
            }).format(Math.floor(scaled * 10 ** digits) / 10 ** digits);

            return `${sign}${text}${suffix}`;
        }
    }

    return `${sign}${abs}`;
}

export function compactNumber(value: number): string {
    return shortNumber(value);
}

/**
 * Українська множина: plural(5, ['друг', 'друзі', 'друзів']).
 */
export function plural(count: number, forms: [string, string, string]): string {
    return pluralForm(count, forms);
}

export function lastSeen(iso: string | null, gender?: string | null): string {
    if (!iso) return tr('Давно не в мережі');
    const time = timeAgo(iso);
    return genderForm(gender, {
        male: tr('Був у мережі {time}', { time }),
        female: tr('Була в мережі {time}', { time }),
        neutral: tr('Остання активність {time}', { time }),
    });
}

export function genderForm(
    gender: string | null | undefined,
    forms: Record<'male' | 'female' | 'neutral', string>,
): string {
    return gender === 'male' || gender === 'female'
        ? forms[gender]
        : forms.neutral;
}

export function initials(name: string): string {
    // Лише літери й цифри: «[SCL] Scaletta Family» → «SS», а не «[S».
    return name
        .split(/\s+/)
        .map((part) => part.replace(/[^\p{L}\p{N}]/gu, ''))
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join('');
}

export function formatBytes(bytes: number | null | undefined): string {
    if (!bytes) return tr('0 Б');
    const units = [tr('Б'), tr('КБ'), tr('МБ'), tr('ГБ')];
    const power = Math.min(
        units.length - 1,
        Math.floor(Math.log(bytes) / Math.log(1024)),
    );
    const value = bytes / 1024 ** power;

    return `${value >= 10 || power === 0 ? Math.round(value) : value.toFixed(1).replace('.', ',')} ${units[power]}`;
}

export function formatDuration(seconds: number): string {
    const safe = Math.max(0, Math.floor(seconds));

    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export function formatLength(seconds: number): string {
    const minutes = Math.round(Math.max(0, seconds) / 60);
    const hours = Math.floor(minutes / 60);

    if (hours === 0) return tr('{minutes} хв', { minutes });

    return minutes % 60 === 0
        ? tr('{hours} год', { hours })
        : tr('{hours} год {v} хв', { hours, v: minutes % 60 });
}

/** Назва мови мовою інтерфейсу: «німецька», «English». */
export function languageName(code: string, locale: string): string {
    try {
        const name = new Intl.DisplayNames([locale], { type: 'language' }).of(
            code,
        );

        return name ? name.charAt(0).toUpperCase() + name.slice(1) : code;
    } catch {
        return code;
    }
}
