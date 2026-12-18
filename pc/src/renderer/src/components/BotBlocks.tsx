import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';

export type BotEmbed = {
    title?: string | null;
    description?: string | null;
    url?: string | null;
    color?: number | null;
    fields?: { name: string; value: string; inline?: boolean }[];
    footer?: { text?: string | null } | null;
    image?: { url?: string | null } | null;
};
export type BotButton = { type: number; style?: number; label?: string; custom_id?: string; url?: string; disabled?: boolean };
export type BotRow = { type: number; components: BotButton[] };

const plain = (value: string): string => value.replace(/\*\*|__|`/g, '');
const hex = (color?: number | null): string | undefined => (color == null ? undefined : `#${color.toString(16).padStart(6, '0')}`);
const styles: Record<number, string> = { 1: 'bg-indigo-500', 3: 'bg-emerald-600', 4: 'bg-rose-600' };

/** Картки бота (як embeds у Discord). */
export function BotEmbeds({ embeds }: { embeds: BotEmbed[] }) {
    return (
        <>
            {embeds.map((e, i) => (
                <div key={i} className="mt-1 rounded-md border-l-[3px] bg-black/25 px-2.5 py-1.5" style={{ borderColor: hex(e.color) ?? 'rgba(255,255,255,.2)' }}>
                    {e.title &&
                        (e.url ? (
                            <a href={e.url} target="_blank" rel="noreferrer" className="font-semibold text-indigo-300 hover:underline">
                                {e.title}
                            </a>
                        ) : (
                            <p className="font-semibold text-white">{e.title}</p>
                        ))}
                    {e.description && <p className="whitespace-pre-line text-white/75">{plain(e.description)}</p>}
                    {e.fields && e.fields.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                            {e.fields.map((f, j) => (
                                <div key={j} className={f.inline ? 'min-w-24' : 'w-full'}>
                                    <p className="text-[12px] font-semibold text-white">{f.name}</p>
                                    <p className="text-white/70">{plain(f.value)}</p>
                                </div>
                            ))}
                        </div>
                    )}
                    {e.image?.url && <img src={e.image.url} alt="" className="mt-1.5 max-h-48 rounded" />}
                    {e.footer?.text && <p className="mt-1 text-[11px] text-white/45">{e.footer.text}</p>}
                </div>
            ))}
        </>
    );
}

/** Кнопки бота: натискання — взаємодія для бота, посилання — у браузері. */
export function BotButtons({ messageId, rows, onDone }: { messageId: number; rows: BotRow[]; onDone: () => void }) {
    const [busy, setBusy] = useState<string | null>(null);
    const press = async (id: string): Promise<void> => {
        if (messageId <= 0 || busy) return;
        setBusy(id);
        try {
            await api('POST', `/api/v1/site/messages/components/${messageId}`, { custom_id: id });
            onDone();
        } catch {
            /* бот не відповів — кнопка просто розблокується */
        } finally {
            setBusy(null);
        }
    };
    return (
        <>
            {rows.map((row, i) => (
                <div key={i} className="mt-1.5 flex flex-wrap gap-1.5">
                    {row.components
                        .filter((c) => c.type === 2)
                        .map((c, j) =>
                            c.url ? (
                                <a
                                    key={j}
                                    href={c.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="no-drag inline-flex items-center gap-1 rounded bg-[#4e5058] px-2.5 py-1 text-[12px] font-medium text-white"
                                >
                                    {c.label}
                                    <ExternalLink size={11} />
                                </a>
                            ) : (
                                <button
                                    key={j}
                                    type="button"
                                    disabled={c.disabled || messageId <= 0 || busy !== null}
                                    onClick={() => void press(c.custom_id ?? '')}
                                    className={`no-drag rounded px-2.5 py-1 text-[12px] font-medium text-white disabled:opacity-50 ${styles[c.style ?? 2] ?? 'bg-[#4e5058]'}`}
                                >
                                    {busy === c.custom_id ? '…' : c.label}
                                </button>
                            ),
                        )}
                </div>
            ))}
        </>
    );
}
