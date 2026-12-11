import { BadgeCheck, Check, Send, Sparkles } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button, Field, Input, Modal, TextArea, useSite, useToast } from '@/components/kit';
import { api } from '@/lib/api';
import type { SectionCard } from '@/pages/family/SectionCards';

/**
 * «Лобі v2»: розділи сім’ї, клану й гільдії — 4 сегментовані вкладки з підрозділами-чипами
 * (замість стіни з плиток). Огляд — перша вкладка без підрозділів; розділ відкривається під чипами.
 */
export type SectionGroup = { id: string; label: string; items: string[] };

export function CommunityTabs({ groups, cards, open, onOpen, children }: { groups: SectionGroup[]; cards: SectionCard[]; open: string | null; onOpen: (id: string | null) => void; children?: ReactNode }) {
    const byId = new Map(cards.map((c) => [c.id, c]));
    const visible = groups.map((g) => ({ ...g, items: g.items.filter((id) => byId.has(id)) })).filter((g, i) => i === 0 || g.items.length > 0);
    const current = visible.find((g) => open && g.items.includes(open)) ?? visible[0];
    return (
        <div>
            <div role="tablist" className="inline-flex rounded-2xl bg-[#13161d] p-1 ring-1 ring-white/[0.08]">
                {visible.map((g) => (
                    <button
                        key={g.id}
                        role="tab"
                        type="button"
                        aria-selected={g.id === current.id}
                        onClick={() => onOpen(g.items[0] ?? null)}
                        className={`no-drag rounded-xl px-4 py-1.5 text-sm font-medium transition-colors ${g.id === current.id ? 'bg-[#6366f1] text-white' : 'text-white/60 hover:bg-white/[0.06] hover:text-white'}`}
                    >
                        {g.label}
                    </button>
                ))}
            </div>
            {current.items.length > 1 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                    {current.items.map((id) => {
                        const c = byId.get(id) as SectionCard;
                        const on = id === open;
                        return (
                            <button
                                key={id}
                                type="button"
                                onClick={() => onOpen(id)}
                                className={`no-drag inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] ring-1 transition-colors ${on ? 'bg-[#6366f1]/15 text-white ring-[#6366f1]/45' : 'text-white/70 ring-white/[0.08] hover:bg-white/[0.05]'}`}
                            >
                                <c.icon size={14} strokeWidth={1.75} className={on ? 'text-[#818cf8]' : 'text-white/45'} />
                                {c.label}
                                {c.hot && c.value && <span className="rounded-full bg-[#f43f5e] px-1.5 text-[10.5px] font-bold text-white tabular-nums">{c.value}</span>}
                            </button>
                        );
                    })}
                </div>
            )}
            {open && <div className="mt-4">{children}</div>}
        </div>
    );
}

type VerificationState = {
    verified: boolean;
    kind: string | null;
    kind_label: string | null;
    can_request: boolean;
    plus: boolean;
    kinds?: Record<string, { label: string; hint: string }>;
    request?: { status: string; kind_label: string; review_note: string | null } | null;
};

/** Значок верифікації спільноти — окремо від створення, за заявкою власника; GameCon+ — одразу. */
export function VerificationCard({ type, id }: { type: 'family' | 'clan' | 'guild'; id: number }) {
    const path = `/api/v1/site/communities/${type}/${id}/verification`;
    const { data, reload } = useSite<VerificationState>(path);
    const toast = useToast();
    const [open, setOpen] = useState(false);
    const [kind, setKind] = useState<string | null>(null);
    const [link, setLink] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    if (!data || (!data.verified && !data.can_request)) return null;
    const pending = data.request?.status === 'pending';
    const kinds = Object.entries(data.kinds ?? {});
    const chosen = kind ?? (data.plus && data.kinds?.plus ? 'plus' : (kinds.find(([k]) => k !== 'plus')?.[0] ?? null));
    const submit = async () => {
        if (!chosen) return;
        setBusy(true);
        try {
            const r = await api<{ message?: string }>('POST', path, { kind: chosen, link: link || undefined, note: note || undefined });
            toast(r?.message ?? 'Готово.');
            setOpen(false);
            await reload();
        } catch (e) {
            toast((e as Error).message, 'error');
        }
        setBusy(false);
    };
    return (
        <div className="mb-3 flex items-center gap-3 rounded-[22px] bg-[#13161d] px-4 py-3 ring-1 ring-white/[0.08]">
            <BadgeCheck size={18} className={data.verified ? 'text-[#818cf8]' : 'text-white/40'} />
            <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{data.verified ? 'Верифіковано' : pending ? 'Заявку на значок надіслано' : 'Значок верифікації'}</p>
                <p className="truncate text-xs text-white/50">
                    {data.verified ? data.kind_label : pending ? data.request?.kind_label : data.request?.status === 'rejected' ? `Відхилено: ${data.request.review_note ?? ''}` : 'Необов’язково: для стримерів, офіційних і кіберкоманд. З GameCon+ — одразу.'}
                </p>
            </div>
            {pending && (
                <span className="inline-flex h-[30px] items-center gap-1.5 rounded-full bg-[#1a1e27] px-3 text-xs ring-1 ring-white/[0.08]">
                    <span className="size-1.5 rounded-full bg-[#f59e0b]" /> На розгляді
                </span>
            )}
            {!data.verified && !pending && data.can_request && (
                <Button onClick={() => setOpen(true)}>
                    <Send size={14} /> Подати заявку
                </Button>
            )}
            {open && (
                <Modal title="Значок верифікації" onClose={() => setOpen(false)}>
                    <p className="mb-3 text-sm text-white/55">Спільнота вже працює повністю — значок лише показує, що її підтверджено.</p>
                    <div className="space-y-1.5">
                        {kinds.map(([k, v]) => (
                            <button key={k} type="button" onClick={() => setKind(k)} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ring-1 ${chosen === k ? 'bg-[#6366f1]/15 ring-[#6366f1]/50' : 'ring-white/[0.08] hover:bg-white/[0.04]'}`}>
                                {k === 'plus' ? <Sparkles size={16} className="text-[#818cf8]" /> : <BadgeCheck size={16} className="text-[#818cf8]" />}
                                <span className="flex-1">
                                    <span className="block text-sm font-medium">{v.label}</span>
                                    <span className="block text-xs text-white/50">{v.hint}</span>
                                </span>
                                {chosen === k && <Check size={16} className="text-[#818cf8]" />}
                            </button>
                        ))}
                    </div>
                    {chosen !== 'plus' && (
                        <div className="mt-3 space-y-2">
                            <Field label="Посилання (канал, профіль команди, сторінка сервера)">
                                <Input value={link} onChange={(e) => setLink(e.target.value)} />
                            </Field>
                            <Field label="Коротко — чому (необов’язково)">
                                <TextArea value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
                            </Field>
                        </div>
                    )}
                    <div className="mt-4 flex justify-end">
                        <Button tone="primary" disabled={busy} onClick={() => void submit()}>
                            {chosen === 'plus' ? 'Отримати значок' : 'Надіслати заявку'}
                        </Button>
                    </div>
                </Modal>
            )}
        </div>
    );
}
