import { Link } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { useAppDevice } from '@/lib/app-platforms';
import type { Device } from '@/lib/app-platforms';
import { tr } from '@/lib/i18n';

/** Значки систем одним кольором, щоб кнопка не сперечалася зі «Створити». */
const MARKS: Record<Exclude<Device, 'other'>, ReactNode> = {
    windows: (
        <path d="M3 3h8.5v8.5H3zM12.5 3H21v8.5h-8.5zM3 12.5h8.5V21H3zM12.5 12.5H21V21h-8.5z" />
    ),
    android: (
        <path d="M16.6 8.3 18.2 5.5a.5.5 0 0 0-.86-.5l-1.65 2.86A9.8 9.8 0 0 0 12 7.1c-1.32 0-2.57.27-3.69.76L6.66 5a.5.5 0 0 0-.86.5l1.6 2.8A9.3 9.3 0 0 0 2.5 16h19a9.3 9.3 0 0 0-4.9-7.7ZM7.7 13.3a1.05 1.05 0 1 1 0-2.1 1.05 1.05 0 0 1 0 2.1Zm8.6 0a1.05 1.05 0 1 1 0-2.1 1.05 1.05 0 0 1 0 2.1Z" />
    ),
    macos: <AppleShape />,
    ios: <AppleShape />,
    linux: (
        <path
            fillRule="evenodd"
            d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm1.7 5.1 2.9 2.9-2.9 2.9 1.4 1.4 4.3-4.3-4.3-4.3-1.4 1.4ZM12 14.5v2h6v-2h-6Z"
        />
    ),
};

function AppleShape() {
    return (
        <path d="M16.4 12.6c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.2 1-4 2.5-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8 0 0-2.6-1-2.6-4ZM14 5.6c.7-.8 1.1-1.9 1-3-1 0-2.1.6-2.8 1.4-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.5 2.8-1.3Z" />
    );
}

/** Кнопка шапки «Завантажити додаток»: є лише тоді, коли для системи людини додаток викладено. */
export function DownloadApp() {
    const device = useAppDevice();
    if (!device) return null;
    const label = tr('Завантажити застосунок');

    return (
        <Link
            href="/app"
            aria-label={label}
            title={label}
            data-test="header-download"
            className="gc-getapp"
        >
            <svg
                viewBox="0 0 24 24"
                className="size-[19px] shrink-0"
                fill="currentColor"
                aria-hidden
            >
                {MARKS[device]}
            </svg>
            <span className="gc-getapp__label">{label}</span>
        </Link>
    );
}
