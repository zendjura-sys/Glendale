import { Head, Link } from '@inertiajs/react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
    hasGuide,
    InstallSteps,
    Steps,
} from '@/components/app-promo/install-guides';
import type { DownloadFile } from '@/components/app-promo/install-guides';
import {
    DESKTOP_STORES,
    MOBILE_STORES,
    StoreButton,
    STORES,
} from '@/components/app-promo/store-buttons';
import type { StoreKey } from '@/components/app-promo/store-buttons';
import { currentDevice, useAppLabel } from '@/lib/app-platforms';
import type { Device } from '@/lib/app-platforms';
import { formatBytes } from '@/lib/format';
import { tr } from '@/lib/i18n';

type Props = {
    links: Partial<Record<StoreKey, string>>;
    screens: string[];
    files: Partial<Record<StoreKey, DownloadFile>>;
    /** Google Play поки лише приймає попередню реєстрацію. */
    preregister: boolean;
};

/** Що підходить платформі найкраще — у порядку переваги. */
const PREFERRED: Record<Device, StoreKey[]> = {
    ios: ['app_store'],
    android: [
        'google_play',
        'galaxy_store',
        'app_gallery',
        'xiaomi',
        'amazon',
        'apk',
    ],
    windows: ['microsoft_store', 'windows'],
    macos: ['macos', 'app_store'],
    linux: ['linux'],
    other: [],
};

const DEVICE_NAME: Record<Device, string> = {
    ios: 'iPhone',
    android: 'Android',
    windows: 'Windows',
    macos: 'macOS',
    linux: 'Linux',
    other: '',
};

/** QR-код сторінки: відсканувати з комп'ютера й одразу відкрити на телефоні. */
function PageQr({ value }: { value: string }) {
    const { size, path } = useMemo(() => {
        const qr = qrcode(0, 'M');
        qr.addData(value);
        qr.make();
        const count = qr.getModuleCount();
        let d = '';
        for (let row = 0; row < count; row++) {
            for (let col = 0; col < count; col++) {
                if (qr.isDark(row, col)) d += `M${col + 2} ${row + 2}h1v1h-1z`;
            }
        }

        return { size: count + 4, path: d };
    }, [value]);

    return (
        <svg
            viewBox={`0 0 ${size} ${size}`}
            className="size-32 shrink-0 rounded-xl bg-white"
            shapeRendering="crispEdges"
            role="img"
            aria-label={tr('QR-код сторінки застосунку')}
        >
            <path d={path} fill="#0b1220" />
        </svg>
    );
}

/** Телефон із знімками екранів застосунку, що змінюються самі. */
function PhoneShowcase({ screens }: { screens: string[] }) {
    const reduce = useReducedMotion();
    const [index, setIndex] = useState(0);

    useEffect(() => {
        if (reduce || screens.length < 2) return;
        const id = window.setInterval(
            () => setIndex((i) => (i + 1) % screens.length),
            3200,
        );

        return () => window.clearInterval(id);
    }, [reduce, screens.length]);

    return (
        <div className="relative mx-auto w-[240px] sm:w-[270px]">
            <div className="absolute -inset-8 rounded-full bg-[radial-gradient(circle,rgba(14,165,233,0.28),transparent_65%)]" />
            <div className="relative aspect-[9/16] overflow-hidden rounded-[34px] bg-[#05080f] p-2 shadow-[0_0_0_2px_rgba(148,197,255,0.18)]">
                <div className="relative h-full w-full overflow-hidden rounded-[27px] bg-[#0b1220]">
                    <AnimatePresence initial={false}>
                        <m.img
                            key={screens[index]}
                            src={`/images/app/${screens[index]}.webp`}
                            alt=""
                            className="absolute inset-0 h-full w-full object-cover object-top"
                            initial={
                                reduce ? false : { opacity: 0, scale: 1.04 }
                            }
                            animate={{ opacity: 1, scale: 1 }}
                            exit={reduce ? undefined : { opacity: 0 }}
                            transition={{
                                duration: 0.6,
                                ease: [0.22, 1, 0.36, 1],
                            }}
                        />
                    </AnimatePresence>
                </div>
            </div>
            <div className="mt-4 flex justify-center gap-1.5">
                {screens.map((s, i) => (
                    <button
                        key={s}
                        type="button"
                        onClick={() => setIndex(i)}
                        aria-label={tr('Знімок {n}', { n: i + 1 })}
                        className={
                            i === index
                                ? 'h-1.5 w-5 rounded-full bg-sky-400 transition-all'
                                : 'h-1.5 w-1.5 rounded-full bg-white/25 transition-all'
                        }
                    />
                ))}
            </div>
        </div>
    );
}

/** Розмір і версія файлу — те, що справді завантажиться. */
function FileFacts({ file }: { file?: DownloadFile }) {
    if (!file) return null;

    return (
        <p className="mt-2.5 text-sm text-[var(--gc-text-2)] tabular-nums">
            {[
                file.version && tr('Версія {v}', { v: file.version }),
                formatBytes(file.size),
            ]
                .filter(Boolean)
                .join(' · ')}
        </p>
    );
}

/** Застосунку для iPhone немає, але сайт із головного екрана працює так само: своє вікно й сповіщення. */
function IphoneSteps() {
    return (
        <Steps
            steps={[
                tr('Відкрийте цю сторінку в Safari.'),
                tr('Натисніть «Поділитися» — квадрат зі стрілкою вгору.'),
                tr('Виберіть «На початковий екран» і натисніть «Додати».'),
                tr('Відкрийте GameCon з іконки й увійдіть у свій акаунт.'),
            ]}
        />
    );
}

/** Одна адреса для всіх: сторінка сама пропонує застосунок для пристрою, з якого її відкрили. */
export default function AppDownload({
    links,
    screens,
    files,
    preregister,
}: Props) {
    const device = useSyncExternalStore<Device>(
        () => () => {},
        currentDevice,
        () => 'other',
    );
    const wanted =
        device === 'android' && preregister
            ? [...PREFERRED.android].reverse()
            : PREFERRED[device];
    const main = wanted.find((k) => links[k]) ?? null;
    const others = [...MOBILE_STORES, ...DESKTOP_STORES].filter(
        (k) => links[k] && k !== main,
    );
    const phone = device === 'android' || device === 'ios';
    const phoneApp = MOBILE_STORES.some((k) => links[k]);
    const pcApp = DESKTOP_STORES.some((k) => links[k]);
    const [open, setOpen] = useState<StoreKey | null>(null);
    const origin = typeof window === 'undefined' ? '' : window.location.origin;
    const address = `${origin}/download`;
    const name = DEVICE_NAME[device];

    return (
        <>
            <Head title={useAppLabel()} />
            <div className="mx-auto max-w-5xl px-4 pt-6 pb-16 sm:px-6">
                <section className="grid items-center gap-10 md:grid-cols-[1fr_auto]">
                    <div>
                        <h1 className="font-display text-3xl leading-tight font-bold tracking-tight text-balance text-[var(--gc-text)] sm:text-[42px]">
                            {main || device === 'ios'
                                ? tr('GameCon для {device}', { device: name })
                                : tr('GameCon на телефоні й комп’ютері')}
                        </h1>
                        <p className="mt-3 max-w-xl text-base leading-relaxed text-[var(--gc-text-2)]">
                            {phone || !pcApp
                                ? tr(
                                      'Чати, дзвінки й сповіщення завжди поруч. Акаунт той самий, що й на сайті.',
                                  )
                                : tr(
                                      'Чати поверх гри, запис екрана й голосові кімнати в одному вікні. Акаунт той самий, що й на сайті.',
                                  )}
                        </p>

                        {main && (
                            <div className="mt-6">
                                <StoreButton
                                    store={main}
                                    url={links[main] as string}
                                    highlight
                                    className="w-full justify-center sm:w-auto sm:min-w-72"
                                />
                                <FileFacts file={files[main]} />
                            </div>
                        )}
                        {!main && device === 'ios' && (
                            <div className="mt-6 max-w-xl">
                                <p className="mb-4 font-semibold text-[var(--gc-text)]">
                                    {tr(
                                        'Застосунку для iPhone ще немає. Додайте сайт на головний екран: він відкриється окремим вікном і надсилатиме сповіщення.',
                                    )}
                                </p>
                                <IphoneSteps />
                            </div>
                        )}
                        {!main && device !== 'ios' && (
                            <p className="mt-6 max-w-xl text-[15px] text-[var(--gc-text)]">
                                {others.length > 0
                                    ? name
                                        ? tr(
                                              'Для {device} програми ще немає — користуйтеся сайтом. Для інших пристроїв вона готова:',
                                              { device: name },
                                          )
                                        : tr('Виберіть свій пристрій:')
                                    : tr(
                                          'Застосунок от-от з’явиться в магазинах — заходьте трохи згодом.',
                                      )}
                            </p>
                        )}
                    </div>
                    <PhoneShowcase screens={screens} />
                </section>

                {main && hasGuide(main) && (
                    <section
                        aria-labelledby="install"
                        className="gc-solid mt-10 rounded-2xl p-5 sm:p-7"
                    >
                        <h2
                            id="install"
                            className="mb-5 font-display text-xl font-bold text-[var(--gc-text)]"
                        >
                            {tr('Як встановити')}
                        </h2>
                        <InstallSteps store={main} file={files[main]} />
                    </section>
                )}

                {(!phone && phoneApp) || (phone && pcApp) ? (
                    <section className="gc-solid mt-4 flex flex-wrap items-center gap-5 rounded-2xl p-5 sm:p-7">
                        {!phone && <PageQr value={address} />}
                        <div className="min-w-0 flex-1 basis-60">
                            <h2 className="font-display text-xl font-bold text-[var(--gc-text)]">
                                {phone
                                    ? tr('А для комп’ютера?')
                                    : tr('А для телефона?')}
                            </h2>
                            <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--gc-text-2)]">
                                {phone
                                    ? tr(
                                          'Відкрийте на комп’ютері цю саму адресу — сторінка запропонує програму для нього:',
                                      )
                                    : tr(
                                          'Наведіть камеру телефона на код. Відкриється ця сама сторінка з потрібною кнопкою.',
                                      )}
                            </p>
                            <p className="mt-2 font-semibold break-all text-[var(--gc-text)] select-all">
                                {address.replace(/^https?:\/\//, '')}
                            </p>
                        </div>
                    </section>
                ) : null}

                {others.length > 0 && (
                    <section
                        aria-labelledby="others"
                        className="gc-solid mt-4 rounded-2xl px-5 pt-5 pb-2 sm:px-7"
                    >
                        <h2
                            id="others"
                            className="font-display text-xl font-bold text-[var(--gc-text)]"
                        >
                            {tr('Усі способи встановити')}
                        </h2>
                        <ul className="mt-2 divide-y divide-[var(--gc-hairline)]">
                            {others.map((key) => (
                                <li key={key} className="py-3">
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                        {STORES[key].mark()}
                                        <div className="min-w-0 flex-1">
                                            <p className="font-semibold text-[var(--gc-text)]">
                                                {STORES[key].name}
                                            </p>
                                            <FileFacts file={files[key]} />
                                        </div>
                                        {hasGuide(key) && (
                                            <button
                                                type="button"
                                                aria-expanded={open === key}
                                                onClick={() =>
                                                    setOpen(
                                                        open === key
                                                            ? null
                                                            : key,
                                                    )
                                                }
                                                className="h-11 px-2 text-sm font-medium text-[var(--gc-accent)] hover:underline"
                                            >
                                                {tr('Як встановити')}
                                            </button>
                                        )}
                                        <a
                                            href={links[key]}
                                            target={
                                                STORES[key].external
                                                    ? '_blank'
                                                    : undefined
                                            }
                                            rel={
                                                STORES[key].external
                                                    ? 'noopener noreferrer'
                                                    : undefined
                                            }
                                            download={
                                                STORES[key].external
                                                    ? undefined
                                                    : true
                                            }
                                            aria-label={`${STORES[key].external ? tr('Відкрити') : tr('Завантажити')}: ${STORES[key].name}`}
                                            className="inline-flex h-11 items-center rounded-xl bg-[var(--gc-l3)] px-4 text-sm font-semibold text-[var(--gc-text)] hover:brightness-95"
                                        >
                                            {STORES[key].external
                                                ? tr('Відкрити')
                                                : tr('Завантажити')}
                                        </a>
                                    </div>
                                    {open === key && (
                                        <div className="pt-4 pb-3">
                                            <InstallSteps
                                                store={key}
                                                file={files[key]}
                                            />
                                        </div>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                <p className="mt-6 text-center">
                    <Link
                        href="/changelog"
                        className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--gc-accent)] hover:underline"
                    >
                        {tr('Що нового в останніх версіях')}
                    </Link>
                </p>
            </div>
        </>
    );
}
