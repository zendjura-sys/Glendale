import { Plus, Trash2, X } from 'lucide-react';
import { DEFAULT_SERVERS, type Destination, type Platform, PLATFORM_NAMES } from '../../../main/restream-pure';
import { IconButton } from '@/components/ui';
import { uid } from './engine';
import { useEscape } from '@/lib/escape';

const CHAT_HINT: Partial<Record<Platform, string>> = { twitch: 'Канал Twitch для чату', youtube: '@канал чи посилання на ефір', kick: 'Канал Kick для чату' };

/** Адреси рестріму: платформа, сервер (підставляється сам), ключ і звідки читати чат. */
export function RestreamDialog({ dests, onChange, onClose }: { dests: Destination[]; onChange: () => void; onClose: () => void }) {
    useEscape(onClose);
    const input = 'min-w-0 rounded-lg bg-ink/5 px-2 py-1.5 text-sm text-ink outline-none ring-1 ring-ink/10 focus:ring-gc-accent/50';
    const add = (platform: Platform): void => {
        dests.push({ id: uid(), platform, server: DEFAULT_SERVERS[platform], key: '', enabled: true, chat: '' });
        onChange();
    };
    return (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
            <div className="w-[720px] max-w-[94%] rounded-2xl bg-gc-pop p-4 ring-1 ring-ink/10" onClick={(e) => e.stopPropagation()}>
                <div className="mb-1 flex items-center">
                    <h2 className="flex-1 font-semibold">Рестрім</h2>
                    <IconButton label="Закрити" onClick={onClose}>
                        <X size={16} />
                    </IconButton>
                </div>
                <p className="mb-3 text-xs text-ink/65">Один ефір іде одразу на всі увімкнені адреси. Ключі зберігаються лише на цьому ПК; глядачі GameCon бачать тільки назви платформ.</p>
                <div className="max-h-[55vh] space-y-2 overflow-y-auto">
                    {dests.map((d) => (
                        <div key={d.id} className="grid grid-cols-[110px_1fr_1fr_auto] items-center gap-1.5 rounded-xl bg-ink/[0.03] p-2 ring-1 ring-ink/[0.06]">
                            <select
                                className={input}
                                value={d.platform}
                                onChange={(e) => {
                                    const p = e.target.value as Platform;
                                    if (!d.server || d.server === DEFAULT_SERVERS[d.platform]) d.server = DEFAULT_SERVERS[p];
                                    d.platform = p;
                                    onChange();
                                }}
                            >
                                {(Object.keys(PLATFORM_NAMES) as Platform[]).map((p) => (
                                    <option key={p} value={p}>
                                        {PLATFORM_NAMES[p]}
                                    </option>
                                ))}
                            </select>
                            <input className={input} placeholder="rtmp://сервер/app" value={d.server} onChange={(e) => ((d.server = e.target.value), onChange())} />
                            <input className={input} type="password" placeholder="Ключ трансляції" value={d.key} onChange={(e) => ((d.key = e.target.value), onChange())} />
                            <div className="flex items-center gap-1">
                                <label className="flex items-center gap-1 text-xs text-ink/70">
                                    <input type="checkbox" checked={d.enabled} onChange={(e) => ((d.enabled = e.target.checked), onChange())} /> Увімк.
                                </label>
                                <label className="flex items-center gap-1 text-xs text-ink/70" title="Слати сюди вертикальний вихід 9:16 (Shorts, TikTok) замість основного">
                                    <input type="checkbox" checked={!!d.vertical} onChange={(e) => ((d.vertical = e.target.checked || undefined), onChange())} /> 9:16
                                </label>
                                <IconButton
                                    label="Видалити адресу"
                                    onClick={() => {
                                        dests.splice(dests.indexOf(d), 1);
                                        onChange();
                                    }}
                                >
                                    <Trash2 size={13} />
                                </IconButton>
                            </div>
                            {CHAT_HINT[d.platform] && <input className={`${input} col-span-3 col-start-2`} placeholder={CHAT_HINT[d.platform]} value={d.chat} onChange={(e) => ((d.chat = e.target.value), onChange())} />}
                        </div>
                    ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                    {(['twitch', 'youtube', 'kick', 'facebook', 'custom'] as Platform[]).map((p) => (
                        <button key={p} type="button" onClick={() => add(p)} className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-sm ring-1 ring-ink/15 hover:bg-ink/5">
                            <Plus size={13} /> {PLATFORM_NAMES[p]}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
