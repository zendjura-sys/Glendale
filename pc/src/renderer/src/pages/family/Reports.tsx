import { Camera, Check, ImagePlus, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Card, Field, Input, Loading, Modal, PrivateImage, Select, TextArea, money, useAction, useSite, when } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { type Draft, DraftRow } from '../pc/DraftReport';
import { useNav } from '@/lib/nav';
import type { FamilyTabProps } from './FamilyPage';
import type { Member, Roster } from './types';
import { useEscape } from '@/lib/escape';

type Report = {
    id: number;
    type: string;
    type_label: string;
    status: 'pending' | 'approved' | 'rejected';
    event_date: string;
    data: { wins?: number; losses?: number; hours?: number[]; tier?: string; count?: number; amount?: number } | null;
    description: string | null;
    reward: number | null;
    points?: number | null;
    flags?: Record<string, unknown> | null;
    for_friend?: boolean;
    submitter?: Member | null;
    beneficiary?: Member | null;
    review_comment?: string | null;
    created_at: string;
    deadline?: string | null;
    proofs: { id: number; url: string }[];
    self_review?: boolean;
    history?: { approved: number; rejected: number };
};
type Config = {
    types: Record<string, string>;
    tiers: Record<string, string>;
    hours: number[];
    deadline_hours: number;
    contract_limit: number;
    require_proof: boolean;
    max_proofs: number;
    today: string;
    min_date: string;
    rates: Record<string, number>;
};
type MyReports = { drafts?: SavedDraft[] | null; reports: { data: Report[] }; status: string | null; config: Config; roster: Roster };

/** Чернетка з усіма полями форми, щоб продовжити її тут. */
type SavedDraft = Draft & {
    expired: boolean;
    data: { for?: 'self' | 'friend' | null; beneficiary_id?: number | string | null; wins?: number | string | null; losses?: number | string | null; hours?: (number | string)[] | null; tier?: string | null; count?: number | string | null; amount?: number | string | null };
};

const STATUS: Record<string, { label: string; cls: string }> = {
    pending: { label: 'На перевірці', cls: 'bg-amber-400/15 text-amber-200' },
    approved: { label: 'Схвалено', cls: 'bg-emerald-400/15 text-emerald-200' },
    rejected: { label: 'Відхилено', cls: 'bg-rose-400/15 text-rose-200' },
};

const details = (r: Report): string => {
    const d = r.data ?? {};
    const parts: string[] = [];
    if (d.wins !== undefined || d.losses !== undefined) parts.push(`перемог ${d.wins ?? 0}, поразок ${d.losses ?? 0}`);
    if (d.hours?.length) parts.push(`години: ${d.hours.join(', ')}`);
    if (d.tier) parts.push(`рівень ${d.tier}${d.count ? ` × ${d.count}` : ''}`);
    if (d.amount) parts.push(money(d.amount));
    return parts.join(' · ');
};

export function FamilyReports({ slug, reloadShell }: FamilyTabProps) {
    const [status, setStatus] = useState('');
    const page = useSite<MyReports>(`/f/${slug}/reports${status ? `?status=${status}` : ''}`);
    const nav = useNav();
    const [creating, setCreating] = useState(false);
    const [draft, setDraft] = useState<SavedDraft | null>(null);
    const [zoom, setZoom] = useState<string | null>(null);
    if (!page.data) return <Loading id="family.FamilyReports" like="listPanels" error={page.error} />;
    const { reports, config, roster } = page.data;
    return (
        <div className="space-y-4">
            <div className="flex items-center gap-2">
                <Select value={status} onChange={(e) => setStatus(e.target.value)} className="!w-48">
                    <option value="">Усі звіти</option>
                    <option value="pending">На перевірці</option>
                    <option value="approved">Схвалені</option>
                    <option value="rejected">Відхилені</option>
                </Select>
                <div className="flex-1" />
                {page.data.drafts != null && (
                    <Button onClick={() => nav.go(`/pc/report?family=${slug}`)}>
                        <Camera size={15} /> Кадр з гри
                    </Button>
                )}
                <Button tone="primary" onClick={() => setCreating(true)}>
                    <Plus size={15} /> Новий звіт
                </Button>
            </div>
            {!!page.data.drafts?.length && (
                <Card title={`Чернетки · ${page.data.drafts.length}`}>
                    <p className="mb-2 text-xs text-ink/70">Їх бачите лише ви. Звітом чернетка стане, коли ви її надішлете.</p>
                    <ul className="space-y-2">
                        {page.data.drafts.map((d) => (
                            <DraftRow key={d.id} slug={slug} draft={d} onDone={page.reload} onOpen={() => setDraft(d)} />
                        ))}
                    </ul>
                </Card>
            )}
            {reports.data.length === 0 && <p className="py-10 text-center text-sm text-ink/65">Звітів ще немає. Здайте перший — за бізвар, контракт чи інвестицію.</p>}
            <div className="space-y-2">
                {reports.data.map((r) => (
                    <Card key={r.id}>
                        <div className="flex items-start gap-3">
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-sm">
                                    <span className="font-semibold">
                                        #{r.id} {r.type_label}
                                    </span>
                                    <span className={`rounded-full px-2 py-0.5 text-[11px] ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.label}</span>
                                    <span className="text-ink/65">за {when(r.event_date, false)}</span>
                                    {r.for_friend && r.beneficiary && <span className="text-ink/65">за {r.beneficiary.display}</span>}
                                </div>
                                <p className="mt-1 text-sm text-ink/70">{details(r)}</p>
                                {r.description && <p className="mt-1 text-sm text-ink/70">{r.description}</p>}
                                {r.review_comment && <p className="mt-1 text-xs text-ink/65">Коментар перевіряючого: {r.review_comment}</p>}
                            </div>
                            {r.reward !== null && r.status === 'approved' && <span className="text-sm font-semibold text-emerald-300">+{money(r.reward)}</span>}
                        </div>
                        {r.proofs.length > 0 && (
                            <div className="mt-3 flex gap-2 overflow-x-auto">
                                {r.proofs.map((p) => (
                                    <PrivateImage key={p.id} src={p.url} onClick={setZoom} className="h-20 w-32 shrink-0 rounded-lg object-cover" />
                                ))}
                            </div>
                        )}
                    </Card>
                ))}
            </div>
            {(creating || draft) && (
                <NewReport
                    key={draft?.id ?? 'new'}
                    draft={draft}
                    slug={slug}
                    config={config}
                    roster={roster}
                    onClose={() => (setCreating(false), setDraft(null))}
                    onDone={async () => {
                        setCreating(false);
                        setDraft(null);
                        await page.reload();
                        await reloadShell();
                    }}
                />
            )}
            {zoom && <Zoom src={zoom} onClose={() => setZoom(null)} />}
        </div>
    );
}

export function Zoom({ src, onClose }: { src: string; onClose: () => void }) {
    useEscape(onClose);
    return (
        <div className="absolute inset-0 z-[70] grid place-items-center bg-black/85 p-6" onClick={onClose}>
            <img src={src} alt="" className="max-h-full max-w-full rounded-lg" />
        </div>
    );
}

/** Новий звіт: тип, за себе чи друга, дата, дані за типом, опис і скріншоти-докази. */
function NewReport({ slug, config, roster, draft, onClose, onDone }: { slug: string; draft: SavedDraft | null; config: Config; roster: Roster; onClose: () => void; onDone: () => Promise<void> }) {
    const { run, busy } = useAction();
    const types = Object.entries(config.types);
    const [type, setType] = useState(draft?.type ?? types[0]?.[0] ?? 'bizwar');
    const [forWho, setFor] = useState<'self' | 'friend'>(draft?.data.for ?? 'self');
    const [friend, setFriend] = useState(String(draft?.data.beneficiary_id ?? ''));
    const [date, setDate] = useState(draft && !draft.expired ? draft.event_date : config.today);
    const [wins, setWins] = useState(String(draft?.data.wins ?? 1));
    const [losses, setLosses] = useState(String(draft?.data.losses ?? 0));
    const [hours, setHours] = useState<number[]>((draft?.data.hours ?? []).map(Number));
    const [tier, setTier] = useState(draft?.data.tier ?? Object.keys(config.tiers)[0] ?? 'light');
    const [count, setCount] = useState(String(draft?.data.count ?? 1));
    const [amount, setAmount] = useState(String(draft?.data.amount ?? ''));
    const [description, setDescription] = useState(draft?.description ?? '');
    const [files, setFiles] = useState<File[]>([]);

    const saved = draft?.shots ?? [];
    const room = Math.max(0, (config.max_proofs || 10) - saved.length);

    const pick = (): void => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/png,image/jpeg,image/webp';
        input.multiple = true;
        input.onchange = () => setFiles((f) => [...f, ...Array.from(input.files ?? [])].slice(0, room));
        input.click();
    };
    // Скріни з гри (Ctrl+Shift+S) цього запуску — додати одним кліком, без пошуку файлу.
    const [shots, setShots] = useState<File[]>([]);
    useEffect(() => {
        void window.gamecon.shots.recent().then((list) => setShots(list.map((x) => new File([new Uint8Array(x.data)], x.name, { type: 'image/jpeg', lastModified: x.at }))));
    }, []);
    const addShot = (f: File): void => setFiles((x) => (x.some((y) => y.name === f.name) ? x : [...x, f].slice(0, room)));
    const paste = (e: React.ClipboardEvent): void => {
        const images = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
        if (images.length) setFiles((f) => [...f, ...images].slice(0, room));
    };
    const submit = async (): Promise<void> => {
        const fields: Record<string, string | number | (string | number)[] | null> = { type, for: forWho, event_date: date, description: description || null };
        if (draft) fields.draft_id = draft.id;
        if (forWho === 'friend') fields.beneficiary_id = Number(friend);
        if (type === 'bizwar') Object.assign(fields, { wins: Number(wins), losses: Number(losses), hours });
        if (type === 'contract') Object.assign(fields, { tier, count: Number(count) });
        if (type === 'investment') fields.amount = Number(amount);
        const proofs = await Promise.all(files.map(async (f) => ({ field: 'proofs[]', name: f.name, type: f.type, data: await f.arrayBuffer() })));
        await run('POST', `/f/${slug}/reports`, { __form: true, fields, files: proofs }, 'Звіт надіслано на перевірку.', onDone);
    };
    return (
        <Modal title={draft ? 'Чернетка звіту' : 'Новий звіт'} onClose={onClose}>
            <div className="space-y-3" onPaste={paste}>
                <div className="grid grid-cols-2 gap-3">
                    <Field label="Тип">
                        <Select value={type} onChange={(e) => setType(e.target.value)}>
                            {types.map(([k, v]) => (
                                <option key={k} value={k}>
                                    {v}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="Дата" hint={`Не раніше ${when(config.min_date, false)}`}>
                        <Input type="date" value={date} min={config.min_date} max={config.today} onChange={(e) => setDate(e.target.value)} />
                    </Field>
                    <Field label="За кого">
                        <Select value={forWho} onChange={(e) => setFor(e.target.value as 'self' | 'friend')}>
                            <option value="self">За себе</option>
                            <option value="friend">За іншого учасника</option>
                        </Select>
                    </Field>
                    {forWho === 'friend' && (
                        <Field label="Учасник">
                            <Select value={friend} onChange={(e) => setFriend(e.target.value)}>
                                <option value="">Оберіть…</option>
                                {roster.map((m) => (
                                    <option key={m.id} value={m.id}>
                                        {m.display}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    )}
                </div>
                {type === 'bizwar' && (
                    <>
                        <div className="grid grid-cols-2 gap-3">
                            <Field label="Перемоги">
                                <Input type="number" min={0} max={40} value={wins} onChange={(e) => setWins(e.target.value)} />
                            </Field>
                            <Field label="Поразки">
                                <Input type="number" min={0} max={40} value={losses} onChange={(e) => setLosses(e.target.value)} />
                            </Field>
                        </div>
                        <Field label="Години бізварів">
                            <div className="flex flex-wrap gap-1.5">
                                {config.hours.map((h) => (
                                    <button
                                        key={h}
                                        type="button"
                                        onClick={() => setHours((x) => (x.includes(h) ? x.filter((y) => y !== h) : [...x, h]))}
                                        className={`rounded-lg px-2.5 py-1 text-xs ring-1 ${hours.includes(h) ? 'bg-gc-accent/20 ring-gc-accent/60' : 'ring-ink/10 hover:bg-ink/5'}`}
                                    >
                                        {String(h).padStart(2, '0')}:00
                                    </button>
                                ))}
                            </div>
                        </Field>
                    </>
                )}
                {type === 'contract' && (
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Рівень контракту">
                            <Select value={tier} onChange={(e) => setTier(e.target.value)}>
                                {Object.entries(config.tiers).map(([k, v]) => (
                                    <option key={k} value={k}>
                                        {v} — {money(config.rates[`contract_${k}`])}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field label="Кількість" hint={`Ліміт на день: ${config.contract_limit}`}>
                            <Input type="number" min={1} max={10} value={count} onChange={(e) => setCount(e.target.value)} />
                        </Field>
                    </div>
                )}
                {type === 'investment' && (
                    <Field label="Сума інвестиції" hint={`Кешбек ${config.rates.investment_cashback ?? 0}%`}>
                        <Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
                    </Field>
                )}
                <Field label="Опис">
                    <TextArea value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} placeholder="Що було, з ким, деталі для перевіряючого" />
                </Field>
                <Field label={`Скриншоти-докази${config.require_proof ? ' (обовʼязково)' : ''}`} hint="Можна вставити з буфера: Ctrl+V">
                    <div className="flex flex-wrap gap-2">
                        {saved.map((x) => (
                            <PrivateImage key={x.id} src={x.url} className="h-16 w-24 rounded-lg object-cover" />
                        ))}
                        {files.map((f, i) => (
                            <span key={`${f.name}-${i}`} className="relative">
                                <img src={URL.createObjectURL(f)} alt="" className="h-16 w-24 rounded-lg object-cover" />
                                <button
                                    type="button"
                                    onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}
                                    aria-label="Прибрати"
                                    className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-rose-500"
                                >
                                    <X size={11} />
                                </button>
                            </span>
                        ))}
                        <button type="button" onClick={pick} className="grid h-16 w-24 place-items-center rounded-lg text-ink/65 ring-1 ring-ink/15 ring-dashed hover:bg-ink/5">
                            <ImagePlus size={18} />
                        </button>
                    </div>
                    {shots.some((s) => !files.some((f) => f.name === s.name)) && (
                        <div className="mt-2">
                            <div className="mb-1 text-xs text-ink/65">Скріни з гри — натисніть, щоб додати</div>
                            <div className="flex flex-wrap gap-2">
                                {shots
                                    .filter((s) => !files.some((f) => f.name === s.name))
                                    .map((s) => (
                                        <button
                                            key={s.name}
                                            type="button"
                                            onClick={() => addShot(s)}
                                            aria-label="Додати скриншот з гри"
                                            className="overflow-hidden rounded-lg ring-1 ring-ink/10 hover:ring-ink/40"
                                        >
                                            <img src={URL.createObjectURL(s)} alt="" className="h-14 w-24 object-cover" />
                                        </button>
                                    ))}
                            </div>
                        </div>
                    )}
                </Field>
                <div className="flex justify-end gap-2 pt-2">
                    <Button onClick={onClose}>Скасувати</Button>
                    <Button tone="primary" disabled={busy || (config.require_proof && files.length + saved.length === 0) || (forWho === 'friend' && !friend)} onClick={() => void submit()}>
                        Надіслати
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

type Cashout = { id: number; amount: number; status: string; note: string | null; member: { id: number; display: string; balance: number }; created_at: string };
type Queue = { reports: Report[]; cashouts: Cashout[]; contract_limit: number };

/** Перевірка: звіти з доказами (схвалити з винагородою / відхилити, масово) і заявки на виведення. */
export function FamilyQueue({ slug, shell, reloadShell }: FamilyTabProps) {
    const page = useSite<Queue>(`/f/${slug}/queue`);
    const { run, busy } = useAction();
    const [selected, setSelected] = useState<number[]>([]);
    const [review, setReview] = useState<{ report: Report; decision: 'approve' | 'reject' } | null>(null);
    const [zoom, setZoom] = useState<string | null>(null);
    if (!page.data) return <Loading id="family.FamilyQueue" like="listPanels" error={page.error} />;
    const done = async (): Promise<void> => {
        setSelected([]);
        await page.reload();
        await reloadShell();
    };
    const { reports, cashouts } = page.data;
    return (
        <div className="space-y-5">
            {shell.can['reports.review'] && (
                <Card
                    title={`Звіти на перевірці (${reports.length})`}
                    actions={
                        selected.length > 0 && (
                            <Button small tone="ok" disabled={busy} onClick={() => void run('POST', `/f/${slug}/reports/bulk`, { ids: selected }, `Схвалено звітів: ${selected.length}`, done)}>
                                <Check size={13} /> Схвалити обрані ({selected.length})
                            </Button>
                        )
                    }
                >
                    {reports.length === 0 && <p className="text-sm text-ink/65">Черга порожня.</p>}
                    <div className="space-y-3">
                        {reports.map((r) => (
                            <div key={r.id} className="rounded-xl bg-ink/[0.03] p-3 ring-1 ring-ink/5">
                                <div className="flex items-start gap-3">
                                    <input
                                        type="checkbox"
                                        className="mt-1 accent-gc-accent"
                                        checked={selected.includes(r.id)}
                                        disabled={r.self_review}
                                        onChange={(e) => setSelected((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))}
                                    />
                                    <Avatar user={{ name: r.submitter?.display, avatar_url: r.submitter?.avatar_url }} size={32} />
                                    <div className="min-w-0 flex-1 text-sm">
                                        <div className="flex flex-wrap gap-2">
                                            <span className="font-semibold">
                                                #{r.id} {r.type_label}
                                            </span>
                                            <span className="text-ink/70">{r.submitter?.display}</span>
                                            {r.for_friend && <span className="text-ink/65">за {r.beneficiary?.display}</span>}
                                            <span className="text-ink/65">{when(r.event_date, false)}</span>
                                            {r.deadline && <span className="text-amber-300/80">до {when(r.deadline)}</span>}
                                        </div>
                                        <p className="text-ink/70">{details(r)}</p>
                                        {r.description && <p className="text-ink/70">{r.description}</p>}
                                        {r.history && (
                                            <p className="text-[11px] text-ink/65">
                                                Раніше: схвалено {r.history.approved}, відхилено {r.history.rejected}
                                            </p>
                                        )}
                                        {r.flags && Object.keys(r.flags).length > 0 && <p className="text-[11px] text-amber-300">⚠ Схожі звіти — перевірте уважно</p>}
                                    </div>
                                    <div className="flex shrink-0 flex-col gap-1.5">
                                        <Button small tone="ok" disabled={r.self_review} onClick={() => setReview({ report: r, decision: 'approve' })}>
                                            Схвалити
                                        </Button>
                                        <Button small tone="danger" disabled={r.self_review} onClick={() => setReview({ report: r, decision: 'reject' })}>
                                            Відхилити
                                        </Button>
                                    </div>
                                </div>
                                {r.proofs.length > 0 && (
                                    <div className="mt-2 flex gap-2 overflow-x-auto pl-14">
                                        {r.proofs.map((p) => (
                                            <PrivateImage key={p.id} src={p.url} onClick={setZoom} className="h-24 w-40 shrink-0 rounded-lg object-cover" />
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </Card>
            )}
            {shell.can['treasury.manage'] && (
                <Card title={`Заявки на виведення (${cashouts.length})`}>
                    {cashouts.length === 0 && <p className="text-sm text-ink/65">Заявок немає.</p>}
                    {cashouts.map((c) => (
                        <CashoutRow key={c.id} slug={slug} cashout={c} onDone={done} />
                    ))}
                </Card>
            )}
            {review && <ReviewModal slug={slug} {...review} onClose={() => setReview(null)} onDone={async () => (setReview(null), await done())} />}
            {zoom && <Zoom src={zoom} onClose={() => setZoom(null)} />}
        </div>
    );
}

export function CashoutRow({ slug, cashout: c, onDone }: { slug: string; cashout: Cashout; onDone: () => Promise<void> }) {
    const { run, busy } = useAction();
    const [comment, setComment] = useState('');
    const pay = (): void => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = async () => {
            const f = input.files?.[0];
            const files = f ? [{ field: 'proof', name: f.name, type: f.type, data: await f.arrayBuffer() }] : [];
            await run('POST', `/f/${slug}/bank/cashouts/${c.id}/pay`, { __form: true, fields: { comment }, files }, 'Виплату підтверджено.', onDone);
        };
        if (window.confirm('Додати скриншот переказу? «Скасувати» — підтвердити без скриншота.')) input.click();
        else void run('POST', `/f/${slug}/bank/cashouts/${c.id}/pay`, { comment }, 'Виплату підтверджено.', onDone);
    };
    return (
        <div className="flex items-center gap-3 border-b border-ink/5 py-2 text-sm last:border-0">
            <span className="min-w-0 flex-1">
                <span className="font-semibold">{c.member.display}</span> просить <span className="text-gc-accent">{money(c.amount)}</span>
                <span className="block text-xs text-ink/65">
                    баланс {money(c.member.balance)} · {when(c.created_at)} {c.note ? `· ${c.note}` : ''}
                </span>
            </span>
            <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Коментар" className="!w-40" />
            <Button small tone="ok" disabled={busy} onClick={pay}>
                Виплачено
            </Button>
            <Button small tone="danger" disabled={busy} onClick={() => void run('POST', `/f/${slug}/bank/cashouts/${c.id}/cancel`, { reason: comment || null }, 'Заявку скасовано.', onDone)}>
                Скасувати
            </Button>
        </div>
    );
}

function ReviewModal({ slug, report, decision, onClose, onDone }: { slug: string; report: Report; decision: 'approve' | 'reject'; onClose: () => void; onDone: () => Promise<void> }) {
    const { run, busy } = useAction();
    const [comment, setComment] = useState('');
    const [reward, setReward] = useState(report.reward !== null ? String(report.reward) : '');
    return (
        <Modal title={`${decision === 'approve' ? 'Схвалити' : 'Відхилити'} звіт #${report.id}`} onClose={onClose}>
            <div className="space-y-3">
                {decision === 'approve' && (
                    <Field label="Винагорода" hint="Порожньо — за ставками сім’ї">
                        <Input type="number" min={0} value={reward} onChange={(e) => setReward(e.target.value)} />
                    </Field>
                )}
                <Field label={decision === 'reject' ? 'Причина' : 'Коментар'}>
                    <TextArea value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} />
                </Field>
                <div className="flex justify-end gap-2">
                    <Button onClick={onClose}>Скасувати</Button>
                    <Button
                        tone={decision === 'approve' ? 'ok' : 'danger'}
                        disabled={busy}
                        onClick={() =>
                            void run('POST', `/f/${slug}/reports/${report.id}/review`, { decision, comment: comment || null, reward: reward === '' ? null : Number(reward) }, undefined, onDone)
                        }
                    >
                        {decision === 'approve' ? 'Схвалити' : 'Відхилити'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
