import { BellOff, Eye } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useMe } from '@/lib/me';

export const PRESENCES = [
    { key: 'online', label: 'В мережі', dot: 'bg-emerald-400' },
    { key: 'idle', label: 'Неактивний', dot: 'bg-amber-400' },
    { key: 'dnd', label: 'Не турбувати', dot: 'bg-rose-500' },
    { key: 'invisible', label: 'Невидимий', dot: 'bg-slate-400' },
] as const;

export const INVISIBLE_EXCEPT = [
    { key: 'nobody', label: 'Нікому' },
    { key: 'close', label: 'Близьким друзям' },
    { key: 'family', label: 'Сім’ї' },
    { key: 'close_family', label: 'Близьким і сім’ї' },
] as const;

type MePresence = { presence_choice?: string; invisible_except?: string };

const PAUSES = [
    { key: '30m', label: '30 хв' },
    { key: '1h', label: '1 година' },
    { key: 'morning', label: 'До ранку' },
    { key: 'on', label: 'Доки не ввімкну' },
] as const;

/** «до 08:00» — поки пауза триває; порожньо — без строку; null — паузи немає. */
export function pausedLabel(until: string | null | undefined, now = Date.now()): string | null {
    if (!until || (until !== 'on' && Date.parse(until) <= now)) return null;
    return until === 'on' ? '' : `до ${new Date(until).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`;
}

/** Пауза сповіщень одразу на всіх пристроях. */
export function PausePicker() {
    const { me, plugins, reload } = useMe();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const label = pausedLabel(me?.paused_until);
    if (plugins?.notify_pause !== true) return null;
    const save = (duration: string): void => {
        setBusy(true);
        setError(false);
        api('PUT', '/api/v1/site/me/pause', { duration })
            .then(() => reload())
            .catch(() => setError(true))
            .finally(() => setBusy(false));
    };
    return (
        <div role="group" aria-label="Пауза сповіщень" className="flex flex-wrap items-center gap-1.5">
            {label !== null ? (
                <>
                    <BellOff size={15} className="text-amber-400" />
                    <span className="mr-1 text-sm text-ink/80">Сповіщення на паузі {label}</span>
                    <button type="button" disabled={busy} onClick={() => save('off')} className="rounded-xl bg-ink/10 px-3 py-1.5 text-sm text-ink disabled:opacity-50">
                        Увімкнути
                    </button>
                </>
            ) : (
                PAUSES.map((p) => (
                    <button key={p.key} type="button" disabled={busy} onClick={() => save(p.key)} className="rounded-xl px-3 py-1.5 text-sm text-ink/70 ring-1 ring-ink/10 hover:bg-ink/5 disabled:opacity-50">
                        {p.label}
                    </button>
                ))
            )}
            {error && <p className="w-full text-xs text-rose-300">Не вдалося змінити паузу.</p>}
        </div>
    );
}

/** Мережевий статус і винятки «Невидимки» — той самий вибір, що на сайті й у телефоні. */
export function PresencePicker() {
    const { me, reload } = useMe();
    const own = me as unknown as MePresence | null;
    const [presence, setPresence] = useState(own?.presence_choice ?? 'online');
    const [except, setExcept] = useState(own?.invisible_except ?? 'nobody');
    const [error, setError] = useState<string | null>(null);
    const save = (nextPresence: string, nextExcept: string): void => {
        setPresence(nextPresence);
        setExcept(nextExcept);
        setError(null);
        api('PUT', '/api/v1/site/me/presence', { presence: nextPresence, invisible_except: nextExcept })
            .then(() => reload())
            .catch(() => setError('Не вдалося змінити статус.'));
    };
    return (
        <div>
            <div className="grid grid-cols-4 gap-1.5">
                {PRESENCES.map((p) => (
                    <button
                        key={p.key}
                        type="button"
                        aria-pressed={presence === p.key}
                        onClick={() => save(p.key, except)}
                        className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ring-1 transition ${presence === p.key ? 'bg-gc-accent/20 text-ink ring-gc-accent/40' : 'text-ink/65 ring-ink/5 hover:bg-ink/5'}`}
                    >
                        <span data-presence={p.key} className={`gc-presence h-2.5 w-2.5 shrink-0 rounded-full ${p.dot}`} />
                        {p.label}
                    </button>
                ))}
            </div>
            {presence === 'invisible' && (
                <div role="radiogroup" aria-label="Однаково бачать онлайн" className="mt-2 rounded-xl bg-ink/[0.04] p-2.5 ring-1 ring-ink/10">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs text-ink/70">
                        <Eye size={13} /> Однаково бачать онлайн
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                        {INVISIBLE_EXCEPT.map((o) => (
                            <button
                                key={o.key}
                                type="button"
                                role="radio"
                                aria-checked={except === o.key}
                                onClick={() => save(presence, o.key)}
                                className={`rounded-full px-3 py-1 text-xs transition ${except === o.key ? 'bg-gc-accent/25 text-ink' : 'text-ink/70 hover:text-ink'}`}
                            >
                                {o.label}
                            </button>
                        ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-ink/65">Для всіх інших ви не в мережі. Близьких друзів обирають у сторіз.</p>
                </div>
            )}
            {error && <p className="mt-1.5 text-xs text-rose-300">{error}</p>}
        </div>
    );
}
