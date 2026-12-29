import { Link } from '@inertiajs/react';
import { ArrowUp, Plus, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { currentDevice, useAppDevice } from '@/lib/app-platforms';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import {
    askInstall,
    closeOffer,
    countVisit,
    isEmbedded,
    offerFor,
    runsInstalled,
    timeToOffer,
    useCanPrompt,
} from '@/lib/site-install';
import type { Offer } from '@/lib/site-install';
import { useVoice } from '@/lib/voice';

const still = () => () => {};

function useOffer(): Offer {
    const canPrompt = useCanPrompt();
    const appReady = useAppDevice() !== null;

    return useSyncExternalStore<Offer>(
        still,
        () =>
            offerFor({
                device: currentDevice(),
                appReady,
                canPrompt,
                installed: runsInstalled(),
                embedded: isEmbedded(navigator.userAgent),
            }),
        () => null,
    );
}

/** Два кроки на iPhone: малюнок поруч зі словами. */
export function IphonePicture() {
    return (
        <ol className="grid gap-3 sm:grid-cols-2">
            <PictureStep
                n={1}
                text={tr('Натисніть «Поділитися» — квадрат зі стрілкою вгору.')}
            >
                <span className="relative grid size-11 place-items-center text-[#2f5df0] dark:text-[#8fabff]">
                    <span className="absolute inset-x-2.5 top-4 bottom-1 rounded-[5px] border-2 border-current border-t-transparent" />
                    <ArrowUp className="absolute top-0.5 size-6" />
                </span>
            </PictureStep>
            <PictureStep
                n={2}
                text={tr('Оберіть «На початковий екран» і натисніть «Додати».')}
            >
                <span className="grid size-11 place-items-center text-[#2f5df0] dark:text-[#8fabff]">
                    <span className="grid size-7 place-items-center rounded-[7px] border-2 border-current">
                        <Plus className="size-4" />
                    </span>
                </span>
            </PictureStep>
        </ol>
    );
}

function PictureStep({
    n,
    text,
    children,
}: {
    n: number;
    text: string;
    children: ReactNode;
}) {
    return (
        <li className="flex items-center gap-3 rounded-xl bg-(--gc-l2) p-3">
            <span aria-hidden className="shrink-0">
                {children}
            </span>
            <span className="text-sm text-(--gc-text)">
                <span className="sr-only">{n}. </span>
                {text}
            </span>
        </li>
    );
}

/** Картка в лобі: з третього візиту, не під час розмови; закрили — 90 днів тиші. */
export function InstallOffer() {
    const enabled = usePlugin('site_install');
    const offer = useOffer();
    const talking = useVoice().status !== 'idle';
    const [shown, setShown] = useState(false);
    useEffect(() => {
        countVisit();
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setShown(timeToOffer());
    }, []);
    if (!enabled || !shown || !offer || talking) return null;
    const close = () => {
        closeOffer();
        setShown(false);
    };

    return (
        <section
            aria-labelledby="gc-install"
            className="gc-solid relative mb-4 grid gap-4 rounded-[20px] p-5 in-[body:has([data-call-elsewhere])]:hidden"
        >
            <div className="flex items-center gap-4 pr-10">
                <img
                    src="/favicon-192.png"
                    alt=""
                    width={48}
                    height={48}
                    className="size-12 shrink-0"
                />
                <div className="min-w-0">
                    <h2
                        id="gc-install"
                        className="font-semibold text-(--gc-text)"
                    >
                        {offer === 'app'
                            ? tr('GameCon для Android')
                            : tr('Відкривайте GameCon як застосунок')}
                    </h2>
                    <p className="mt-0.5 text-sm text-(--gc-text-2)">
                        {offer === 'app'
                            ? tr(
                                  'Чати, дзвінки й сповіщення завжди поруч. Акаунт той самий, що й на сайті.',
                              )
                            : offer === 'iphone'
                              ? tr(
                                    'Значок на головному екрані, окреме вікно й сповіщення. Два кроки:',
                                )
                              : tr(
                                    'Окреме вікно й свій значок. Завантажувати нічого не треба.',
                                )}
                    </p>
                </div>
            </div>
            {offer === 'iphone' && <IphonePicture />}
            {offer === 'app' && (
                <Link href="/app" className="gc-primary-btn justify-self-start">
                    {tr('Завантажити застосунок')}
                </Link>
            )}
            {offer === 'prompt' && (
                <button
                    type="button"
                    className="gc-primary-btn justify-self-start"
                    onClick={() => void askInstall().then(close)}
                >
                    {tr('Встановити')}
                </button>
            )}
            <button
                type="button"
                onClick={close}
                aria-label={tr('Закрити')}
                className="absolute top-3 right-3 grid size-10 place-items-center rounded-xl text-(--gc-text-2) hover:bg-(--gc-l2)"
            >
                <X className="size-4" />
            </button>
        </section>
    );
}

/** Те саме на сторінці застосунків — без лічильника: людина прийшла по це сама. */
export function InstallHere() {
    const enabled = usePlugin('site_install');
    const canPrompt = useCanPrompt();
    if (!enabled || !canPrompt) return null;

    return (
        <section className="gc-solid mt-4 flex flex-wrap items-center gap-4 rounded-2xl p-5 sm:p-7">
            <div className="min-w-0 flex-1 basis-60">
                <h2 className="font-display text-xl font-bold text-(--gc-text)">
                    {tr('Сайт окремим вікном')}
                </h2>
                <p className="mt-1.5 text-[15px] text-(--gc-text-2)">
                    {tr(
                        'Окреме вікно й свій значок. Завантажувати нічого не треба.',
                    )}
                </p>
            </div>
            <button
                type="button"
                className="gc-ghost-btn"
                onClick={() => void askInstall()}
            >
                {tr('Встановити')}
            </button>
        </section>
    );
}
