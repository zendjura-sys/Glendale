import { Head, Link } from '@inertiajs/react';
import { Download, Gamepad2, Lock, Share2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/gc/widget';
import { btnGhost, btnPrimary } from '@/components/families/ui';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Part = 'games' | 'mates' | 'track';
type Style = 'poster' | 'receipt' | 'minimal';

type Props = {
    date: string;
    closed: boolean;
    empty: boolean;
    parts: Part[];
    version: string;
    url: string;
};

const styles = (): [Style, string][] => [
    ['poster', tr('Афіша')],
    ['receipt', tr('Чек')],
    ['minimal', tr('Мінімал')],
];

const partNames = (): Record<Part, string> => ({
    games: tr('Ігри й час'),
    mates: tr('Друзі'),
    track: tr('Музика дня'),
});

/** Картка дня для сторіс: стиль, що показати, «Поділитися». */
export default function DayCardPage(props: Props) {
    const [style, setStyle] = useState<Style>('poster');
    const [hidden, setHidden] = useState<Part[]>([]);
    const [busy, setBusy] = useState(false);
    const src = `/day-card/${style}.jpg?v=${props.version}${hidden.length ? `&hide=${hidden.join(',')}` : ''}`;
    const file = `gamecon-${props.date}.jpg`;
    const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

    const share = async () => {
        setBusy(true);
        try {
            const response = await fetch(src);
            if (!response.ok) throw new Error(String(response.status));
            const image = new File([await response.blob()], file, {
                type: 'image/jpeg',
            });
            if (navigator.canShare?.({ files: [image] })) {
                await navigator
                    .share({ files: [image], url: props.url })
                    .catch(() => undefined);
            } else {
                await navigator
                    .share({ url: props.url })
                    .catch(() => undefined);
            }
        } catch {
            toast.error(tr('Не вдалося зберегти картку.'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <Head title={tr('Картка дня')} />
            <div className="mx-auto max-w-[860px] space-y-4">
                <header className="px-1">
                    <h1 className="font-display text-2xl font-bold text-[var(--gc-text)]">
                        {tr('Картка дня')}
                    </h1>
                    <p className="mt-1 text-sm text-[var(--gc-text-2)]">
                        {tr(
                            'Картинка для сторіс: у що грали, з ким і під яку музику.',
                        )}
                    </p>
                </header>
                {props.empty ? (
                    <EmptyState
                        icon={props.closed ? Lock : Gamepad2}
                        title={
                            props.closed
                                ? tr('Ваш профіль закритий')
                                : tr('Картка чекає на гру')
                        }
                        text={
                            props.closed
                                ? tr(
                                      'На картку потрапляє лише те, що видно в профілі всім. Відкрийте профіль і вимкніть «Невидимий», щоб зібрати її.',
                                  )
                                : tr(
                                      'Пограйте або послухайте музику — і вона збереться сама. Блоки, прибрані з профілю, сюди не потрапляють.',
                                  )
                        }
                        link={{ href: '/today', label: tr('Сьогодні') }}
                    />
                ) : (
                    <div className="gc-solid grid items-start gap-6 rounded-2xl p-4 sm:grid-cols-[minmax(0,320px)_1fr] sm:p-6">
                        <img
                            key={src}
                            src={src}
                            width={1080}
                            height={1920}
                            alt={tr('Картка дня')}
                            className="mx-auto aspect-[9/16] w-full max-w-[240px] rounded-2xl bg-[var(--gc-l2)] object-cover sm:max-w-[320px]"
                        />
                        <div className="space-y-5">
                            <fieldset>
                                <legend className="mb-2 text-sm font-semibold text-[var(--gc-text)]">
                                    {tr('Стиль')}
                                </legend>
                                <div className="flex flex-wrap gap-2">
                                    {styles().map(([key, label]) => (
                                        <button
                                            key={key}
                                            type="button"
                                            aria-pressed={style === key}
                                            onClick={() => setStyle(key)}
                                            className={cn(
                                                btnGhost,
                                                style === key && 'gc-on',
                                            )}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </fieldset>
                            {props.parts.length > 1 && (
                                <fieldset>
                                    <legend className="mb-2 text-sm font-semibold text-[var(--gc-text)]">
                                        {tr('Що показати')}
                                    </legend>
                                    <div className="space-y-1">
                                        {props.parts.map((part) => (
                                            <label
                                                key={part}
                                                className="flex min-h-10 cursor-pointer items-center gap-3 text-sm text-[var(--gc-text)]"
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={
                                                        !hidden.includes(part)
                                                    }
                                                    // Хоч щось на картці має лишитися.
                                                    disabled={
                                                        !hidden.includes(
                                                            part,
                                                        ) &&
                                                        props.parts.length -
                                                            hidden.length ===
                                                            1
                                                    }
                                                    onChange={() =>
                                                        setHidden((now) =>
                                                            now.includes(part)
                                                                ? now.filter(
                                                                      (p) =>
                                                                          p !==
                                                                          part,
                                                                  )
                                                                : [
                                                                      ...now,
                                                                      part,
                                                                  ],
                                                        )
                                                    }
                                                    className="size-4 accent-[var(--gc-accent)]"
                                                />
                                                {partNames()[part]}
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                            )}
                            <div className="flex flex-wrap gap-2">
                                {canShare && (
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void share()}
                                        className={btnPrimary}
                                    >
                                        <Share2 className="size-4" />
                                        {tr('Поділитися')}
                                    </button>
                                )}
                                <a
                                    href={src}
                                    download={file}
                                    className={canShare ? btnGhost : btnPrimary}
                                >
                                    <Download className="size-4" />
                                    {tr('Завантажити картинку')}
                                </a>
                            </div>
                            <p className="text-xs text-[var(--gc-text-2)]">
                                {tr(
                                    'На картці лише те, що видно у вашому профілі всім.',
                                )}{' '}
                                <Link
                                    href="/settings/privacy-check"
                                    className="text-[var(--gc-accent)] hover:underline"
                                >
                                    {tr('Приватність')}
                                </Link>
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}
