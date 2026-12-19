import { Eye } from 'lucide-react';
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
                        className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ring-1 transition ${presence === p.key ? 'bg-[#6b8afd]/20 text-white ring-[#6b8afd]/40' : 'text-white/65 ring-white/5 hover:bg-white/5'}`}
                    >
                        <span data-presence={p.key} className={`gc-presence h-2.5 w-2.5 shrink-0 rounded-full ${p.dot}`} />
                        {p.label}
                    </button>
                ))}
            </div>
            {presence === 'invisible' && (
                <div role="radiogroup" aria-label="Однаково бачать онлайн" className="mt-2 rounded-xl bg-white/[0.04] p-2.5 ring-1 ring-white/10">
                    <p className="mb-1.5 flex items-center gap-1.5 text-xs text-white/55">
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
                                className={`rounded-full px-3 py-1 text-xs transition ${except === o.key ? 'bg-[#6b8afd]/25 text-white' : 'text-white/60 hover:text-white'}`}
                            >
                                {o.label}
                            </button>
                        ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-white/40">Для всіх інших ви не в мережі. Близьких друзів обирають у сторіз.</p>
                </div>
            )}
            {error && <p className="mt-1.5 text-xs text-rose-300">{error}</p>}
        </div>
    );
}
