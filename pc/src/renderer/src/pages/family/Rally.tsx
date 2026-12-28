import { Check, Megaphone, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Button, Field, Input, Modal, useToast } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { api, useLive } from '@/lib/api';
import { rallyMinutes, type RallyState } from '@/lib/rally';

const OPEN = 'gc:rally';
/** Відкрити вікно «Терміновий збір» зі сторінки сім’ї чи її чату. */
export const askRally = (slug: string): boolean => window.dispatchEvent(new CustomEvent<string>(OPEN, { detail: slug }));

/** Смужка термінового збору над сім’єю та її чатом. Збору немає — нічого не займає. */
export function RallyBar({ slug }: { slug: string }) {
    const base = `/api/v1/site/f/${slug}/rally`;
    const live = useLive<RallyState>(base, 15_000, ['rally']);
    const toast = useToast();
    const [asking, setAsking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 10_000);
        const open = (e: Event): void => {
            if ((e as CustomEvent<string>).detail === slug) setAsking(true);
        };
        window.addEventListener(OPEN, open);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener(OPEN, open);
        };
    }, [slug]);

    const post = async (path: string, body: Record<string, unknown> = {}): Promise<void> => {
        if (busy) return;
        setBusy(true);
        try {
            await api('POST', `${base}/${path}`, body);
        } catch (e) {
            toast((e as Error).message, 'error');
        } finally {
            setBusy(false);
            // Смужка в сім’ї й у чаті (і в окремих вікнах) оновлюється разом.
            window.gamecon.sync.emit('rally', { slug });
            void live.reload();
        }
    };

    const rally = live.data?.rally ?? null;
    const minutes = rally ? rallyMinutes(rally.expires_at, now) : 0;
    const names = rally?.going.map((m) => m.name).join(', ');
    return (
        <>
            {rally && minutes > 0 && (
                <section role="status" aria-label="Терміновий збір" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-ink/[0.06] p-3 ring-1 ring-ink/10">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gc-action text-white">
                        <Megaphone size={19} />
                    </span>
                    <div className="min-w-0 flex-1 basis-52">
                        <p className="text-xs text-ink/70">
                            Терміновий збір · {rally.author} · ще {minutes} хв
                        </p>
                        <p className="text-[15px] font-semibold break-words">{rally.place}</p>
                        {rally.note && <p className="text-sm break-words">{rally.note}</p>}
                    </div>
                    <div className="flex items-center gap-2" title={names}>
                        <span className="flex -space-x-2" aria-hidden>
                            {rally.going.slice(0, 4).map((m) => (
                                <Avatar key={m.id} user={m} size={26} />
                            ))}
                        </span>
                        <span className="text-sm whitespace-nowrap text-ink/70">{rally.going.length ? `Їдуть: ${rally.going.length}` : 'Поки ніхто не їде'}</span>
                    </div>
                    <div className="flex gap-2">
                        {!rally.own && (
                            <>
                                <Button tone={rally.my === 'cant' ? 'ghost' : 'primary'} disabled={busy} onClick={() => void post(`${rally.id}/reply`, { going: true })}>
                                    {rally.my === 'going' && <Check size={15} />} {rally.my === 'going' ? 'Ви їдете' : 'Їду'}
                                </Button>
                                <Button disabled={busy} onClick={() => void post(`${rally.id}/reply`, { going: false })}>
                                    Не можу
                                </Button>
                            </>
                        )}
                        {rally.can_close && (
                            <Button disabled={busy} onClick={() => void post(`${rally.id}/close`)}>
                                <X size={15} /> Завершити
                            </Button>
                        )}
                    </div>
                </section>
            )}
            {asking && live.data && (
                <RallyDialog
                    base={base}
                    state={live.data}
                    onClose={() => setAsking(false)}
                    onCalled={() => {
                        window.gamecon.sync.emit('rally', { slug });
                        void live.reload();
                    }}
                />
            )}
        </>
    );
}

function RallyDialog({ base, state, onClose, onCalled }: { base: string; state: RallyState; onClose: () => void; onCalled: () => void }) {
    const toast = useToast();
    const [place, setPlace] = useState('');
    const [mark, setMark] = useState<number | null>(null);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [now] = useState(() => Date.now());
    const wait = state.wait_until ? rallyMinutes(state.wait_until, now) : 0;
    const blocked = state.rally ? 'Збір уже триває — натисніть «Їду».' : !state.can_call ? 'Ваш ранг не може кликати на збір.' : wait > 0 ? `Щойно був збір. Новий — за ${wait} хв.` : null;
    const submit = async (e: FormEvent): Promise<void> => {
        e.preventDefault();
        if (busy || !place.trim()) return;
        setBusy(true);
        try {
            const next = await api<RallyState>('POST', base, { place: place.trim(), note: note.trim() || null, mark });
            toast(next.called ? `Покликали: ${next.called}` : 'Зараз ніхто не грає й не в голосовій. Збір видно в сім’ї та її чаті.');
            onCalled();
            onClose();
        } catch (err) {
            toast((err as Error).message, 'error');
        } finally {
            setBusy(false);
        }
    };
    return (
        <Modal title="Терміновий збір" onClose={onClose}>
            <p className="mb-4 text-sm text-ink/70">Сповіщення отримають лише ті, хто зараз у грі чи в голосовій. Збір закриється сам за 15 хвилин.</p>
            {blocked ? (
                <p role="alert" className="text-sm">
                    {blocked}
                </p>
            ) : (
                <form onSubmit={(e) => void submit(e)} className="space-y-3">
                    <Field label="Куди їхати">
                        <Input
                            value={place}
                            onChange={(e) => {
                                setPlace(e.target.value);
                                setMark(null);
                            }}
                            maxLength={60}
                            placeholder="Наприклад: банк на Легіоні"
                            autoFocus
                        />
                    </Field>
                    {state.places.length > 0 && (
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Місця з мапи">
                            {state.places.map((p) => (
                                <button
                                    key={p.id}
                                    type="button"
                                    aria-pressed={mark === p.id}
                                    onClick={() => {
                                        setPlace(p.title);
                                        setMark(p.id);
                                    }}
                                    className={`h-8 max-w-full truncate rounded-xl px-3 text-[13px] ${mark === p.id ? 'bg-gc-action text-white' : 'bg-ink/[0.07] hover:bg-ink/10'}`}
                                >
                                    {p.title}
                                </button>
                            ))}
                        </div>
                    )}
                    <Field label="Що сталося (необов’язково)">
                        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} />
                    </Field>
                    <Button type="submit" tone="primary" disabled={busy || !place.trim()}>
                        <Megaphone size={15} /> Покликати
                    </Button>
                </form>
            )}
        </Modal>
    );
}
