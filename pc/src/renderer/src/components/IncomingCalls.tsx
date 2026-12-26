import { MonitorSmartphone, Phone, PhoneOff, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { api, type User } from '@/lib/api';
import { callHere } from '@/lib/call-here';
import { useNav } from '@/lib/nav';

type Elsewhere = { id: number; conversation_id: number; title: string; device_label: string };
type Incoming = { id: number; conversation_id: number; group: boolean; title: string | null; caller: User | null; close?: boolean };

/**
 * Вхідний дзвінок поверх будь-якого розділу програми: опитує сервер (у ПК немає push),
 * показує системне сповіщення й картку «Прийняти / Відхилити».
 * Під час гри («Не турбувати» в повноекранній грі) проходять лише дзвінки близьких.
 */
export function IncomingCalls() {
    const nav = useNav();
    const [calls, setCalls] = useState<Incoming[]>([]);
    const [dismissed, setDismissed] = useState<number[]>([]);
    const [elsewhere, setElsewhere] = useState<Elsewhere | null>(null);
    const notified = useRef(new Set<number>());
    useEffect(() => {
        let stop = false;
        const tick = async (): Promise<void> => {
            const r = await api<{ calls: Incoming[]; focus?: boolean; current?: Elsewhere | null }>('GET', '/api/v1/calls/incoming').catch(() => null);
            if (!r || stop) return;
            const list = r.focus ? r.calls.filter((c) => c.close) : r.calls;
            setCalls(list);
            setElsewhere(r.current && r.current.id !== callHere() ? r.current : null);
            for (const c of list) {
                if (notified.current.has(c.id)) continue;
                notified.current.add(c.id);
                try {
                    const n = new Notification(c.group ? `Дзвінок у «${c.title ?? 'групі'}»` : 'Вхідний дзвінок', { body: `${c.caller?.name ?? 'Хтось'} дзвонить вам у GameCon`, silent: false });
                    n.onclick = () => window.focus();
                } catch {
                    // Сповіщення вимкнені — лишається картка в програмі.
                }
            }
        };
        void tick();
        const t = window.setInterval(() => void tick(), 3000);
        return () => {
            stop = true;
            window.clearInterval(t);
        };
    }, []);
    const shown = calls.filter((c) => !dismissed.includes(c.id));
    const other = elsewhere && !dismissed.includes(elsewhere.id) ? elsewhere : null;
    if (!shown.length && !other) return null;
    return (
        <div className="pointer-events-none absolute right-5 bottom-24 z-[60] flex w-[340px] flex-col gap-2">
            {other && (
                <div className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-gc-pop p-3 shadow-2xl backdrop-blur-xl">
                    <MonitorSmartphone size={20} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">Ви в дзвінку {other.device_label}</p>
                        <p className="truncate text-xs text-white/70">{other.title}</p>
                    </div>
                    <Button
                        small
                        tone="primary"
                        onClick={() => {
                            setElsewhere(null);
                            nav.go(`/messages/${other.conversation_id}?answer=${other.id}&move=1`);
                        }}
                    >
                        Перейти сюди
                    </Button>
                    <button type="button" title="Сховати" onClick={() => setDismissed((d) => [...d, other.id])} className="grid size-8 place-items-center rounded-full hover:bg-white/10">
                        <X size={16} />
                    </button>
                </div>
            )}
            {shown.map((c) => (
                <div key={c.id} className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-gc-pop p-3 shadow-2xl ring-1 ring-emerald-400/40 backdrop-blur-xl">
                    <span className="relative">
                        <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/30" />
                        <Avatar user={c.caller ?? { name: '?' }} size={44} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{c.caller?.name ?? 'Хтось'}</p>
                        <p className="truncate text-xs text-white/70">{c.group ? `дзвонить у «${c.title ?? 'групу'}»` : 'дзвонить вам…'}</p>
                    </div>
                    <button
                        type="button"
                        title="Відхилити"
                        onClick={() => {
                            setDismissed((d) => [...d, c.id]);
                            void api('POST', `/api/v1/calls/${c.id}/decline`).catch(() => undefined);
                        }}
                        className="grid size-10 place-items-center rounded-full bg-rose-500/85 hover:bg-rose-500"
                    >
                        <PhoneOff size={17} />
                    </button>
                    <button
                        type="button"
                        title="Прийняти"
                        onClick={() => {
                            setDismissed((d) => [...d, c.id]);
                            nav.go(`/messages/${c.conversation_id}?answer=${c.id}`);
                        }}
                        className="grid size-10 place-items-center rounded-full bg-emerald-500 hover:bg-emerald-400"
                    >
                        <Phone size={17} />
                    </button>
                </div>
            ))}
        </div>
    );
}
