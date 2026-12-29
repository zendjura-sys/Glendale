import { usePage } from '@inertiajs/react';
import { Heart, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { compactNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';
import { ReactorHint, ReactorsDialog, useReactorHint } from './reactors';

const reactions = [
    { id: 'like', glyph: '❤️', label: 'Подобається' },
    { id: 'fire', glyph: '🔥', label: 'Вогонь' },
    { id: 'laugh', glyph: '😂', label: tr('Смішно') },
    { id: 'gg', glyph: '🎮', label: tr('Добре зіграно') },
    { id: 'sad', glyph: '😢', label: tr('Шкода') },
] as const;

/** Додаткові емоції GameCon+ (лише ставити; бачать їх усі). */
const plusReactions = [
    { id: 'love', glyph: '😍', label: tr('Обожнюю') },
    { id: 'wow', glyph: '😮', label: tr('Вау') },
    { id: 'clap', glyph: '👏', label: tr('Браво') },
    { id: 'skull', glyph: '💀', label: tr('Я помер') },
    { id: 'crown', glyph: '👑', label: tr('Король') },
] as const;

const allReactions = [...reactions, ...plusReactions];

const reactionGlyph = (key: string) =>
    allReactions.find((item) => item.id === key)?.glyph ?? '❤️';

const HOLD_MS = 420;

/**
 * Одна кнопка реакції: дотик ставить «подобається» (або знімає свою реакцію),
 * довге натискання відкриває смужку з емоціями й «Хто поставив реакцію». Після вибору смужка згортається.
 */
export function ReactionBar({
    url,
    reaction,
    count,
    onPick,
}: {
    /** Звідки взяти список людей. */
    url: string;
    reaction: string | null;
    count: number;
    onPick: (reaction: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const [who, setWho] = useState(false);
    const { hint, hover } = useReactorHint(url, null);
    const timer = useRef<number | null>(null);
    const held = useRef(false);
    const box = useRef<HTMLDivElement>(null);
    const plus = Boolean(usePage().props.auth.user?.plus);
    const current = allReactions.find((item) => item.id === reaction) ?? null;
    const available = plus ? allReactions : reactions;

    useEffect(() => {
        if (!open) return;
        const close = (event: Event) => {
            if (!box.current?.contains(event.target as Node)) setOpen(false);
        };
        const onKey = (event: KeyboardEvent) =>
            event.key === 'Escape' && setOpen(false);
        window.addEventListener('pointerdown', close);
        window.addEventListener('keydown', onKey);

        return () => {
            window.removeEventListener('pointerdown', close);
            window.removeEventListener('keydown', onKey);
        };
    }, [open]);

    useEffect(
        () => () => {
            if (timer.current) window.clearTimeout(timer.current);
        },
        [],
    );

    const startHold = () => {
        held.current = false;
        timer.current = window.setTimeout(() => {
            held.current = true;
            setOpen(true);
            navigator.vibrate?.(10);
        }, HOLD_MS);
    };
    const stopHold = () => {
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = null;
    };
    const pick = (id: string) => {
        setOpen(false);
        onPick(id);
    };

    return (
        <div
            ref={box}
            className="relative inline-flex"
            {...(count > 0 ? hover : {})}
        >
            {!open && <ReactorHint text={hint} />}
            {who && (
                <ReactorsDialog
                    url={url}
                    glyph={reactionGlyph}
                    onClose={() => setWho(false)}
                />
            )}
            {open && (
                <div
                    role="menu"
                    aria-label={tr('Реакції')}
                    className="glass-strong absolute bottom-full left-0 z-20 mb-2 flex max-w-[calc(100vw-32px)] animate-in items-center gap-1 overflow-x-auto rounded-full p-1.5 duration-150 fade-in-0 slide-in-from-bottom-1"
                >
                    {available.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            title={tr(item.label)}
                            aria-label={tr(item.label)}
                            aria-pressed={reaction === item.id}
                            onClick={() => pick(item.id)}
                            className={cn(
                                'flex size-10 items-center justify-center rounded-full text-[22px] leading-none transition hover:bg-white/10 motion-safe:hover:-translate-y-0.5',
                                reaction === item.id && 'bg-white/15',
                            )}
                        >
                            {item.glyph}
                        </button>
                    ))}
                    {count > 0 && (
                        <button
                            type="button"
                            role="menuitem"
                            title={tr('Хто поставив реакцію')}
                            aria-label={tr('Хто поставив реакцію')}
                            onClick={() => {
                                setOpen(false);
                                setWho(true);
                            }}
                            className="flex size-10 shrink-0 items-center justify-center rounded-full text-[var(--gc-text)] transition hover:bg-white/10"
                        >
                            <Users className="size-5" />
                        </button>
                    )}
                </div>
            )}
            <button
                type="button"
                aria-pressed={reaction !== null}
                aria-haspopup="menu"
                aria-expanded={open}
                title={tr('Утримуйте, щоб обрати емоцію')}
                aria-label={`${current ? tr(current.label) : tr('Подобається')}${count > 0 ? `: ${compactNumber(count)}` : ''}`}
                onPointerDown={startHold}
                onPointerUp={stopHold}
                onPointerLeave={stopHold}
                onPointerCancel={stopHold}
                onContextMenu={(event) => {
                    event.preventDefault();
                    setOpen(true);
                }}
                onClick={() => {
                    if (held.current) {
                        held.current = false;

                        return;
                    }
                    onPick(reaction ?? 'like');
                }}
                className={cn(
                    'gc-vk-pill min-w-9 justify-center select-none [-webkit-touch-callout:none]',
                    current && 'is-on',
                )}
            >
                {current ? (
                    <span aria-hidden className="text-base leading-none">
                        {current.glyph}
                    </span>
                ) : (
                    <Heart className="size-[18px]" />
                )}
                {count > 0 && (
                    <span className="text-xs tabular-nums">
                        {compactNumber(count)}
                    </span>
                )}
            </button>
        </div>
    );
}
