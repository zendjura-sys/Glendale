import { useHotkeyLabel } from '@/components/Hotkeys';
import { Camera, Check, ImagePlus, Pencil, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Field, Input, Loading, PageHeader, PrivateImage, Select, TextArea, useAction, useSite, when } from '@/components/kit';
import { ScreenshotEditor } from '@/components/ScreenshotEditor';
import { useMe } from '@/lib/me';
import { useNav } from '@/lib/nav';

type MyFamily = { slug: string; name: string; tag: string };
export type Draft = { id: number; type: string; type_label: string; event_date: string; description: string | null; game: string | null; source: string; updated_at: string; shots: { id: number; url: string }[] };
type ReportsPage = { config: { types: Record<string, string>; max_proofs: number; today: string; min_date: string }; drafts?: Draft[] | null };
type Frame = { id: number; game: string | null; file: File; url: string; edited: boolean };

/**
 * Скріншот з гри → чернетка звіту сім’ї: перегляд, обрізання, замальовування, тип і збереження.
 * Звіт звідси не надсилається: його подає сама людина зі сторінки звітів, на сайті чи в застосунку.
 */
export function DraftReportPage({ family }: { family: string | null }) {
    const nav = useNav();
    const shotKey = useHotkeyLabel('draft');
    const { plugins, sections } = useMe();
    const families = useSite<{ mine: MyFamily[] }>('/families');
    const [slug, setSlug] = useState(family ?? '');
    const mine = families.data?.mine ?? [];
    const chosen = slug || mine[0]?.slug || '';
    const page = useSite<ReportsPage>(chosen ? `/f/${chosen}/reports` : null);
    const { run, busy } = useAction();
    const [frames, setFrames] = useState<Frame[]>([]);
    const [off, setOff] = useState<number[]>([]);
    const [editing, setEditing] = useState<Frame | null>(null);
    const [target, setTarget] = useState('');
    const [type, setType] = useState('');
    const [date, setDate] = useState('');
    const [description, setDescription] = useState('');

    // Кадри з пам’яті програми; уже відредаговані не перезаписуємо.
    const load = useCallback(async () => {
        const shots = await window.gamecon.draft.shots();
        setFrames((old) =>
            shots.map((s) => {
                const kept = old.find((f) => f.id === s.id);
                if (kept) return kept;
                const file = new File([new Uint8Array(s.data)], `gamecon-${s.id}.jpg`, { type: 'image/jpeg' });
                return { id: s.id, game: s.game, file, url: URL.createObjectURL(file), edited: false };
            }),
        );
    }, []);
    useEffect(() => {
        void load();
        return window.gamecon.draft.onChange(() => void load());
    }, [load]);

    const picked = useMemo(() => frames.filter((f) => !off.includes(f.id)), [frames, off]);
    if (plugins?.family_report_drafts === false || (sections && !sections.includes('families'))) return <Loading id="pc-report-off" like="form" error="Чернетки звітів зараз вимкнено." />;
    if (!families.data) return <Loading id="pc-report" like="form" error={families.error} />;

    const config = page.data?.config;
    const drafts = page.data?.drafts ?? [];
    const draft = drafts.find((d) => String(d.id) === target);
    const room = config ? config.max_proofs - (draft?.shots.length ?? 0) : 0;
    const remove = async (ids: number[]): Promise<void> => {
        await window.gamecon.draft.remove(ids);
        setFrames((x) => x.filter((f) => !ids.includes(f.id)));
    };
    const save = async (): Promise<void> => {
        const files = await Promise.all(picked.map(async (f) => ({ field: 'proofs[]', name: f.file.name, type: f.file.type, data: await f.file.arrayBuffer() })));
        const fields: Record<string, string | null> = draft
            ? { ...(description.trim() ? { description } : {}) }
            : { type: type || Object.keys(config?.types ?? {})[0], event_date: date || (config?.today ?? null), description: description || null, game: picked[0]?.game ?? null };
        const ok = await run('POST', `/f/${chosen}/reports/drafts${draft ? `/${draft.id}` : ''}`, { __form: true, fields, files }, 'Чернетку збережено. Звіт ще не надіслано.', page.reload);
        if (!ok) return;
        await remove(picked.map((f) => f.id));
        setDescription('');
        setTarget('');
    };

    return (
        <div className="flex h-full flex-col">
            <PageHeader title="Чернетка звіту" subtitle={`${shotKey ? `Кадр з гри: ${shotKey}. ` : ''}Звіт сам не надсилається.`} />
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {mine.length === 0 ? (
                <Card>
                    <p className="py-6 text-center text-sm text-white/70">Чернетки звітів є в учасників сім’ї. Вступіть до сім’ї, і кадри з гри можна буде складати сюди.</p>
                </Card>
            ) : (
                <div className="grid items-start gap-4 xl:grid-cols-[1.4fr_1fr]">
                    <Card
                        title={`Кадри · ${frames.length}`}
                        actions={
                            <Button small onClick={() => void window.gamecon.draft.capture()}>
                                <Camera size={14} /> Зробити кадр
                            </Button>
                        }
                    >
                        {frames.length === 0 ? (
                            <p className="py-10 text-center text-sm text-white/70">Кадрів ще немає. Натисніть {shotKey ? `${shotKey} у грі або ` : ''}«Зробити кадр»: вікно GameCon сховається на мить.</p>
                        ) : (
                            <ul className="grid grid-cols-2 gap-3">
                                {frames.map((f) => {
                                    const on = !off.includes(f.id);
                                    return (
                                        <li key={f.id} className={`overflow-hidden rounded-2xl bg-white/[0.04] ring-1 ${on ? 'ring-gc-accent' : 'opacity-60 ring-white/10'}`}>
                                            <button type="button" aria-pressed={on} aria-label={on ? 'Не додавати кадр' : 'Додати кадр'} onClick={() => setOff((x) => (on ? [...x, f.id] : x.filter((i) => i !== f.id)))} className="relative block w-full">
                                                <img src={f.url} alt="" className="aspect-video w-full object-cover" />
                                                {on && (
                                                    <span className="absolute top-2 left-2 grid size-6 place-items-center rounded-lg bg-gc-action text-white">
                                                        <Check size={14} />
                                                    </span>
                                                )}
                                            </button>
                                            <div className="flex items-center gap-1 p-2 text-xs text-white/70">
                                                <span className="min-w-0 flex-1 truncate">{f.edited ? 'Змінено' : (f.game ?? 'Екран')}</span>
                                                <button type="button" onClick={() => setEditing(f)} className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-white/85 hover:bg-white/10">
                                                    <Pencil size={13} /> Обрізати, замалювати
                                                </button>
                                                <button type="button" aria-label="Прибрати кадр" onClick={() => void remove([f.id])} className="grid size-8 place-items-center rounded-xl hover:bg-white/10 hover:text-rose-300">
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </Card>
                    <div className="space-y-4">
                        <Card title="Куди зберегти">
                            <div className="space-y-3">
                                {mine.length > 1 && (
                                    <Field label="Сім’я">
                                        <Select
                                            value={chosen}
                                            onChange={(e) => {
                                                setSlug(e.target.value);
                                                setTarget('');
                                                setType('');
                                            }}
                                        >
                                            {mine.map((f) => (
                                                <option key={f.slug} value={f.slug}>
                                                    [{f.tag}] {f.name}
                                                </option>
                                            ))}
                                        </Select>
                                    </Field>
                                )}
                                {!config ? (
                                    <Loading id="pc-report-page" like="form" error={page.error} />
                                ) : (
                                    <>
                                        {drafts.length > 0 && (
                                            <Field label="Чернетка">
                                                <Select value={target} onChange={(e) => setTarget(e.target.value)}>
                                                    <option value="">Нова чернетка</option>
                                                    {drafts.map((d) => (
                                                        <option key={d.id} value={d.id}>
                                                            Додати до: {d.type_label}, {when(d.event_date, false)}, кадрів {d.shots.length}
                                                        </option>
                                                    ))}
                                                </Select>
                                            </Field>
                                        )}
                                        {!draft && (
                                            <div className="grid grid-cols-2 gap-3">
                                                <Field label="Тип звіту">
                                                    <Select value={type} onChange={(e) => setType(e.target.value)}>
                                                        {Object.entries(config.types).map(([k, v]) => (
                                                            <option key={k} value={k}>
                                                                {v}
                                                            </option>
                                                        ))}
                                                    </Select>
                                                </Field>
                                                <Field label="Дата події">
                                                    <Input type="date" min={config.min_date} max={config.today} value={date || config.today} onChange={(e) => setDate(e.target.value)} />
                                                </Field>
                                            </div>
                                        )}
                                        <Field label={draft ? 'Новий опис (порожньо: лишити як є)' : 'Опис'}>
                                            <TextArea value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} placeholder="Що було, з ким" />
                                        </Field>
                                        {picked.length > room && <p className="text-xs text-amber-300">У звіті цієї сім’ї до {config.max_proofs} кадрів. Зніміть зайві.</p>}
                                        <Button tone="primary" disabled={busy || picked.length === 0 || picked.length > room} onClick={() => void save()}>
                                            <ImagePlus size={15} /> Зберегти чернетку
                                        </Button>
                                        <p className="text-xs text-white/70">Чернетку бачите лише ви: тут, на сайті й у застосунку. Щоб подати звіт, відкрийте чернетку й натисніть «Надіслати».</p>
                                    </>
                                )}
                            </div>
                        </Card>
                        {drafts.length > 0 && (
                            <Card
                                title={`Мої чернетки · ${drafts.length}`}
                                actions={
                                    <Button small onClick={() => nav.go(`/f/${chosen}?tab=reports`)}>
                                        До звітів
                                    </Button>
                                }
                            >
                                <ul className="space-y-2">
                                    {drafts.map((d) => (
                                        <DraftRow key={d.id} slug={chosen} draft={d} onDone={page.reload} />
                                    ))}
                                </ul>
                            </Card>
                        )}
                    </div>
                </div>
            )}
            </div>
            {editing && (
                <ScreenshotEditor
                    key={editing.id}
                    file={editing.file}
                    onClose={() => setEditing(null)}
                    onDone={(file) => {
                        setFrames((x) => x.map((f) => (f.id === editing.id ? { ...f, file, url: URL.createObjectURL(file), edited: true } : f)));
                        setEditing(null);
                    }}
                />
            )}
        </div>
    );
}

/** Рядок чернетки: кадр, тип, дата; дії справа. */
export function DraftRow({ slug, draft: d, onDone, onOpen }: { slug: string; draft: Draft; onDone: () => Promise<void>; onOpen?: () => void }) {
    const { run, busy } = useAction();
    return (
        <li className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-2.5 ring-1 ring-white/[0.07]">
            {d.shots[0] ? <PrivateImage src={d.shots[0].url} className="h-12 w-20 shrink-0 rounded-xl object-cover" /> : <span className="h-12 w-20 shrink-0 rounded-xl bg-white/[0.06]" />}
            <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium">
                    {d.type_label} · {when(d.event_date, false)}
                </p>
                <p className="truncate text-xs text-white/70">
                    Кадрів: {d.shots.length} · {d.description ?? d.game ?? 'без опису'}
                </p>
            </div>
            {onOpen && (
                <Button small tone="primary" onClick={onOpen}>
                    Продовжити
                </Button>
            )}
            <button
                type="button"
                aria-label="Видалити чернетку"
                disabled={busy}
                onClick={() => window.confirm('Видалити чернетку разом із кадрами?') && void run('DELETE', `/f/${slug}/reports/drafts/${d.id}`, undefined, 'Чернетку видалено.', onDone)}
                className="grid size-9 place-items-center rounded-xl text-white/65 hover:bg-white/10 hover:text-rose-300"
            >
                <Trash2 size={15} />
            </button>
        </li>
    );
}
