import { router, usePage } from '@inertiajs/react';
import { Check, Moon, RotateCcw, Sparkle, Sun } from 'lucide-react';
import { useState } from 'react';
import { tr } from '@/lib/i18n';
import { MODE_ICONS } from '@/lib/modes';
import { cn } from '@/lib/utils';
import type { ModeSwitch } from '@/types/auth';

const time = (iso: string) =>
    new Date(iso).toLocaleTimeString('uk-UA', {
        hour: '2-digit',
        minute: '2-digit',
    });

/** Чому зараз саме цей режим (правило, пристрій, ручне перемикання). */
export function modeSourceLabel(s: ModeSwitch): string | null {
    if (s.source === 'manual' && s.until)
        return tr('Перемкнуто вручну до {time}', { time: time(s.until) });
    if (s.source === 'rule') return tr('Діє правило «Режим за обставинами»');
    if (s.source === 'device') return tr('Свій режим цього пристрою');
    return null;
}

/**
 * Перемикач режиму (група 1): одним жестом у доці — довге натискання чи правий клік.
 * Під кожним режимом — що зміниться: які розділи з’являться й зникнуть, тема й анімації.
 */
export function ModeSwitchPanel({ onDone }: { onDone?: () => void }) {
    const s = usePage().props.auth.user?.mode_switch;
    const [busy, setBusy] = useState<string | null>(null);
    if (!s) return null;
    const pick = (mode: string) => {
        if (mode === s.current) return onDone?.();
        setBusy(mode);
        router.post(
            '/settings/sections/switch',
            { mode },
            {
                preserveScroll: true,
                onFinish: () => {
                    setBusy(null);
                    onDone?.();
                },
            },
        );
    };
    const source = modeSourceLabel(s);

    return (
        <div className="space-y-2">
            <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">{tr('Режим')}</h2>
                {source && (
                    <span className="truncate text-xs text-muted-foreground">
                        {source}
                    </span>
                )}
                {s.source === 'manual' && (
                    <button
                        type="button"
                        onClick={() =>
                            router.delete('/settings/sections/switch', {
                                preserveScroll: true,
                                onFinish: onDone,
                            })
                        }
                        className="ml-auto flex shrink-0 items-center gap-1 text-xs text-primary"
                    >
                        <RotateCcw className="size-3.5" />
                        {tr('За правилами')}
                    </button>
                )}
            </div>
            <ul className="grid gap-1.5 sm:grid-cols-2">
                {s.modes.map((mode) => {
                    const Icon = MODE_ICONS[mode.icon] ?? Sparkle;
                    const active = mode.id === s.current;
                    const change = [
                        mode.gain.length > 0 && `+ ${mode.gain.join(', ')}`,
                        mode.lose.length > 0 && `− ${mode.lose.join(', ')}`,
                    ].filter(Boolean) as string[];

                    return (
                        <li key={mode.id}>
                            <button
                                type="button"
                                disabled={busy !== null}
                                aria-pressed={active}
                                onClick={() => pick(mode.id)}
                                className={cn(
                                    'flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors',
                                    active
                                        ? 'bg-primary/15 ring-1 ring-primary/40'
                                        : 'bg-foreground/[0.04] hover:bg-foreground/[0.08]',
                                )}
                            >
                                <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                                <span className="min-w-0 flex-1">
                                    <span className="flex items-center gap-1.5 text-sm font-medium">
                                        {mode.name}
                                        {mode.look.theme === 'dark' && (
                                            <Moon
                                                className="size-3 text-muted-foreground"
                                                aria-label={tr('Темна тема')}
                                            />
                                        )}
                                        {mode.look.theme === 'light' && (
                                            <Sun
                                                className="size-3 text-muted-foreground"
                                                aria-label={tr('Світла тема')}
                                            />
                                        )}
                                        {active && (
                                            <Check className="ml-auto size-4 text-primary" />
                                        )}
                                    </span>
                                    <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                                        {active
                                            ? tr('Зараз · розділів: {n}', {
                                                  n: mode.modules,
                                              })
                                            : change.length > 0
                                              ? change.join(' · ')
                                              : tr('Ті самі розділи')}
                                        {!mode.look.motion &&
                                            ` · ${tr('без анімацій')}`}
                                    </span>
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
