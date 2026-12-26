import { router, useForm } from '@inertiajs/react';
import {
    CalendarPlus,
    History,
    Map as MapIcon,
    MapPin,
    Megaphone,
    MessageSquare,
    Move,
    Pencil,
    Plus,
    Trash2,
    Undo2,
} from 'lucide-react';
import { useState } from 'react';
import { FamilyShell } from '@/components/families/family-shell';
import { KIND_LOOK, MapStage, MarkDot } from '@/components/families/map-stage';
import { askRally } from '@/components/families/rally';
import type { MarkKind } from '@/components/families/map-stage';
import {
    Empty,
    Modal,
    Panel,
    Segmented,
    btnDanger,
    btnGhost,
    btnPrimary,
    kyivDateTime,
    textareaClass,
} from '@/components/families/ui';
import { inputClass } from '@/components/servers/server-form';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { FamilyShellProps } from '@/types';

type Mark = {
    id: number;
    kind: MarkKind;
    title: string;
    note: string | null;
    x: number;
    y: number;
    author: string | null;
    can_edit: boolean;
    events: { id: number; title: string; starts_at: string }[];
    history: {
        label: string;
        who: string | null;
        note: string | null;
        at: string;
    }[];
};
type FamilyMap = {
    id: number;
    name: string;
    image: string;
    width: number;
    height: number;
    marks: Mark[];
    removed: Mark[];
};
type Props = FamilyShellProps & {
    maps: FamilyMap[];
    kinds: Record<MarkKind, string>;
    max_maps: number;
    focus: number | null;
    events: {
        id: number;
        title: string;
        starts_at: string;
        mark_id: number | null;
    }[];
};
type Placing = { x: number; y: number; kind: MarkKind; id: number | null };

const keep = { preserveScroll: true, preserveState: true } as const;

/** Сім’я → Мапа: своя картинка мапи сервера, мітки за видами, місце події, історія. */
export default function FamilyMapPage(props: Props) {
    const { maps, kinds, can, events } = props;
    const base = `/f/${props.family.slug}/map`;
    const [selected, setSelected] = useState<number | null>(props.focus);
    const [mapId, setMapId] = useState<number | null>(
        () =>
            maps.find((m) => m.marks.some((mark) => mark.id === selected))
                ?.id ?? null,
    );
    const [hidden, setHidden] = useState<MarkKind[]>([]);
    const [placing, setPlacing] = useState<Placing | null>(null);
    const [form, setForm] = useState<Placing | Mark | null>(null);
    const [editing, setEditing] = useState<'new' | 'map' | null>(null);
    const [pinning, setPinning] = useState(false);

    const map = maps.find((m) => m.id === mapId) ?? maps[0];
    const mark = map?.marks.find((m) => m.id === selected) ?? null;
    const shown = map?.marks.filter((m) => !hidden.includes(m.kind)) ?? [];

    const placed = () => {
        if (!placing) return;
        const moving = map.marks.find((m) => m.id === placing.id);
        if (!moving) {
            setForm(placing);
            setPlacing(null);
            return;
        }
        router.patch(
            `${base}/marks/${moving.id}`,
            {
                kind: moving.kind,
                title: moving.title,
                note: moving.note,
                x: placing.x,
                y: placing.y,
            },
            { ...keep, onSuccess: () => setPlacing(null) },
        );
    };

    return (
        <FamilyShell {...props} title={tr('Мапа')}>
            <Panel
                title={map?.name ?? tr('Мапа сім’ї')}
                icon={MapIcon}
                actions={
                    <>
                        {map && can['map.marks'] && !placing && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSelected(null);
                                    setPlacing({
                                        x: 0.5,
                                        y: 0.5,
                                        kind: 'meet',
                                        id: null,
                                    });
                                }}
                                className={btnPrimary}
                            >
                                <MapPin className="size-4" />
                                {tr('Поставити мітку')}
                            </button>
                        )}
                        {map && can['map.manage'] && (
                            <button
                                type="button"
                                onClick={() => setEditing('map')}
                                className={btnGhost}
                            >
                                <Pencil className="size-4" />
                                <span className="max-sm:sr-only">
                                    {tr('Змінити мапу')}
                                </span>
                            </button>
                        )}
                        {can['map.manage'] && maps.length < props.max_maps && (
                            <button
                                type="button"
                                onClick={() => setEditing('new')}
                                className={map ? btnGhost : btnPrimary}
                            >
                                <Plus className="size-4" />
                                <span className={cn(map && 'max-sm:sr-only')}>
                                    {tr('Додати мапу')}
                                </span>
                            </button>
                        )}
                    </>
                }
            >
                {!map ? (
                    <Empty
                        icon={MapIcon}
                        text={
                            can['map.manage']
                                ? tr(
                                      'Додайте картинку мапи свого сервера — і сім’я ставитиме на ній мітки: збір, майно, небезпека.',
                                  )
                                : tr(
                                      'Мапи ще немає. Її додає керівництво сім’ї.',
                                  )
                        }
                    />
                ) : (
                    <div className="space-y-3">
                        {maps.length > 1 && (
                            <Segmented
                                value={String(map.id)}
                                onChange={(id) => {
                                    setMapId(Number(id));
                                    setSelected(null);
                                    setPlacing(null);
                                }}
                                options={maps.map((m) => ({
                                    value: String(m.id),
                                    label: m.name,
                                }))}
                            />
                        )}
                        <div className="@container">
                            <div className="grid gap-3 @3xl:grid-cols-[minmax(0,1fr)_280px]">
                                <div className="min-w-0 space-y-2">
                                    <MapStage
                                        key={map.id}
                                        src={map.image}
                                        name={map.name}
                                        width={map.width}
                                        height={map.height}
                                        marks={
                                            placing?.id
                                                ? shown.filter(
                                                      (m) =>
                                                          m.id !== placing.id,
                                                  )
                                                : shown
                                        }
                                        selected={selected}
                                        onSelect={setSelected}
                                        placing={placing}
                                        onPlace={(point) =>
                                            setPlacing(
                                                (p) => p && { ...p, ...point },
                                            )
                                        }
                                    />
                                    {placing && (
                                        <div
                                            className="flex flex-wrap items-center gap-2"
                                            role="status"
                                        >
                                            <p className="w-full text-sm text-[var(--gc-text-2)] sm:w-auto sm:min-w-0 sm:flex-1">
                                                {tr(
                                                    'Торкніться місця на мапі. Двома пальцями — збільшити.',
                                                )}
                                            </p>
                                            <button
                                                type="button"
                                                onClick={() => setPlacing(null)}
                                                className={btnGhost}
                                            >
                                                {tr('Скасувати')}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={placed}
                                                className={btnPrimary}
                                            >
                                                {placing.id
                                                    ? tr('Поставити тут')
                                                    : tr('Далі')}
                                            </button>
                                        </div>
                                    )}
                                    <div className="flex flex-wrap gap-1.5">
                                        {(
                                            Object.keys(KIND_LOOK) as MarkKind[]
                                        ).map((kind) => {
                                            const Icon = KIND_LOOK[kind].icon;
                                            const on = !hidden.includes(kind);
                                            const count = map.marks.filter(
                                                (m) => m.kind === kind,
                                            ).length;
                                            return (
                                                <button
                                                    key={kind}
                                                    type="button"
                                                    aria-pressed={on}
                                                    onClick={() =>
                                                        setHidden((h) =>
                                                            on
                                                                ? [...h, kind]
                                                                : h.filter(
                                                                      (k) =>
                                                                          k !==
                                                                          kind,
                                                                  ),
                                                        )
                                                    }
                                                    className={cn(
                                                        'gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium',
                                                        on
                                                            ? 'text-[var(--gc-text)]'
                                                            : 'text-[var(--gc-text-3)] line-through',
                                                    )}
                                                >
                                                    <Icon className="size-3.5" />
                                                    {tr(kinds[kind])}
                                                    <span className="tabular-nums">
                                                        {count}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                                {mark && !placing ? (
                                    <MarkCard
                                        mark={mark}
                                        kind={tr(kinds[mark.kind])}
                                        base={base}
                                        canPin={events.length > 0}
                                        canChat={
                                            props.family.conversation_id !==
                                            null
                                        }
                                        onRally={
                                            props.family.sections?.rally &&
                                            can['rally.call']
                                                ? () =>
                                                      askRally({
                                                          slug: props.family
                                                              .slug,
                                                          mark,
                                                      })
                                                : undefined
                                        }
                                        onPin={() => setPinning(true)}
                                        onEdit={() => setForm(mark)}
                                        onMove={() =>
                                            setPlacing({
                                                x: mark.x,
                                                y: mark.y,
                                                kind: mark.kind,
                                                id: mark.id,
                                            })
                                        }
                                        onClose={() => setSelected(null)}
                                    />
                                ) : (
                                    <MarkList
                                        marks={shown}
                                        removed={map.removed}
                                        base={base}
                                        onSelect={setSelected}
                                    />
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </Panel>
            {form && (
                <MarkForm
                    value={form}
                    kinds={kinds}
                    base={base}
                    mapId={map.id}
                    onClose={() => setForm(null)}
                />
            )}
            {editing && (
                <MapForm
                    map={editing === 'map' ? map : null}
                    base={base}
                    onClose={() => setEditing(null)}
                />
            )}
            {pinning && mark && (
                <Modal
                    open
                    onClose={() => setPinning(false)}
                    title={tr('Місце події')}
                    description={tr(
                        'Учасники побачать «{title}» у картці події.',
                        { title: mark.title },
                    )}
                >
                    <div className="space-y-2">
                        {events.map((e) => {
                            const on = e.mark_id === mark.id;
                            return (
                                <button
                                    key={e.id}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() =>
                                        router.post(
                                            `${base}/marks/${mark.id}/event`,
                                            { event: e.id, on: !on },
                                            {
                                                ...keep,
                                                onSuccess: () =>
                                                    setPinning(false),
                                            },
                                        )
                                    }
                                    className={cn(
                                        'gc-solid-2 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm',
                                        on && 'gc-on',
                                    )}
                                >
                                    <span className="min-w-0 flex-1 truncate font-semibold">
                                        {e.title}
                                    </span>
                                    <span className="shrink-0 text-xs opacity-80">
                                        {kyivDateTime(e.starts_at)}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </Modal>
            )}
        </FamilyShell>
    );
}

function MarkList({
    marks,
    removed,
    base,
    onSelect,
}: {
    marks: Mark[];
    removed: Mark[];
    base: string;
    onSelect: (id: number) => void;
}) {
    return (
        <div className="min-w-0 space-y-3">
            {marks.length === 0 && (
                <p className="text-sm text-[var(--gc-text-2)]">
                    {tr('Міток поки немає.')}
                </p>
            )}
            <ul className="max-h-[46dvh] space-y-1 overflow-y-auto">
                {marks.map((m) => (
                    <li key={m.id}>
                        <button
                            type="button"
                            onClick={() => onSelect(m.id)}
                            className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left hover:bg-[var(--gc-l2)]"
                        >
                            <MarkDot kind={m.kind} />
                            <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold text-[var(--gc-text)]">
                                    {m.title}
                                </span>
                                <span className="block truncate text-xs text-[var(--gc-text-2)]">
                                    {m.events[0]
                                        ? `${m.events[0].title} · ${kyivDateTime(m.events[0].starts_at)}`
                                        : (m.note ?? m.author)}
                                </span>
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
            {removed.length > 0 && (
                <details className="text-sm">
                    <summary className="cursor-pointer py-1.5 font-medium text-[var(--gc-text-2)]">
                        {tr('Прибрані мітки ({n})', { n: removed.length })}
                    </summary>
                    <ul className="space-y-1">
                        {removed.map((m) => (
                            <li
                                key={m.id}
                                className="flex items-center gap-2.5 p-1.5"
                            >
                                <MarkDot kind={m.kind} className="opacity-60" />
                                <span className="min-w-0 flex-1 truncate text-[var(--gc-text-2)]">
                                    {m.title}
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.post(
                                            `${base}/marks/${m.id}/restore`,
                                            {},
                                            keep,
                                        )
                                    }
                                    className={btnGhost}
                                >
                                    <Undo2 className="size-4" />
                                    {tr('Повернути')}
                                </button>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
        </div>
    );
}

function MarkCard({
    mark,
    kind,
    base,
    canPin,
    canChat,
    onRally,
    onPin,
    onEdit,
    onMove,
    onClose,
}: {
    mark: Mark;
    kind: string;
    base: string;
    canPin: boolean;
    canChat: boolean;
    /** Немає — ранг не кличе на збір. */
    onRally?: () => void;
    onPin: () => void;
    onEdit: () => void;
    onMove: () => void;
    onClose: () => void;
}) {
    return (
        <div className="min-w-0 space-y-3" data-mark-card={mark.id}>
            <div className="flex items-start gap-2.5">
                <MarkDot kind={mark.kind} />
                <div className="min-w-0">
                    <h3 className="font-semibold break-words text-[var(--gc-text)]">
                        {mark.title}
                    </h3>
                    <p className="text-xs text-[var(--gc-text-2)]">
                        {[kind, mark.author].filter(Boolean).join(' · ')}
                    </p>
                </div>
            </div>
            {mark.note && (
                <p className="text-sm break-words whitespace-pre-line text-[var(--gc-text)]">
                    {mark.note}
                </p>
            )}
            {mark.events.map((e) => (
                <p key={e.id} className="text-sm text-[var(--gc-text)]">
                    {e.title} · {kyivDateTime(e.starts_at)}
                </p>
            ))}
            <div className="flex flex-wrap gap-2">
                {onRally && (
                    <button
                        type="button"
                        onClick={onRally}
                        className={btnPrimary}
                    >
                        <Megaphone className="size-4" />
                        {tr('Покликати сюди')}
                    </button>
                )}
                {canChat && (
                    <button
                        type="button"
                        onClick={() =>
                            router.post(
                                `${base}/marks/${mark.id}/chat`,
                                {},
                                keep,
                            )
                        }
                        className={btnGhost}
                    >
                        <MessageSquare className="size-4" />
                        {tr('У чат сім’ї')}
                    </button>
                )}
                {canPin && (
                    <button type="button" onClick={onPin} className={btnGhost}>
                        <CalendarPlus className="size-4" />
                        {tr('До події')}
                    </button>
                )}
                {mark.can_edit && (
                    <>
                        <button
                            type="button"
                            onClick={onEdit}
                            className={btnGhost}
                        >
                            <Pencil className="size-4" />
                            {tr('Змінити')}
                        </button>
                        <button
                            type="button"
                            onClick={onMove}
                            className={btnGhost}
                        >
                            <Move className="size-4" />
                            {tr('Пересунути')}
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                router.delete(`${base}/marks/${mark.id}`, {
                                    ...keep,
                                    onSuccess: onClose,
                                })
                            }
                            className={btnDanger}
                        >
                            <Trash2 className="size-4" />
                            {tr('Прибрати')}
                        </button>
                    </>
                )}
            </div>
            <details className="text-sm">
                <summary className="flex cursor-pointer items-center gap-1.5 py-1.5 font-medium text-[var(--gc-text-2)]">
                    <History className="size-4" />
                    {tr('Історія мітки')}
                </summary>
                <ol className="space-y-1.5 text-xs text-[var(--gc-text-2)]">
                    {mark.history.map((h, i) => (
                        <li key={i}>
                            <span className="text-[var(--gc-text)]">
                                {tr(h.label)}
                            </span>
                            {' · '}
                            {[h.who, kyivDateTime(h.at), h.note]
                                .filter(Boolean)
                                .join(' · ')}
                        </li>
                    ))}
                </ol>
            </details>
            <button type="button" onClick={onClose} className={btnGhost}>
                {tr('Усі мітки')}
            </button>
        </div>
    );
}

function MarkForm({
    value,
    kinds,
    base,
    mapId,
    onClose,
}: {
    value: Placing | Mark;
    kinds: Record<MarkKind, string>;
    base: string;
    mapId: number;
    onClose: () => void;
}) {
    const edit = 'title' in value ? value : null;
    const form = useForm({
        kind: value.kind,
        title: edit?.title ?? '',
        note: edit?.note ?? '',
        x: value.x,
        y: value.y,
    });
    const error = Object.values(form.errors)[0];
    const done = { ...keep, onSuccess: onClose };
    return (
        <Modal
            open
            onClose={onClose}
            title={edit ? tr('Змінити мітку') : tr('Нова мітка')}
            footer={
                <button
                    type="button"
                    disabled={form.processing || !form.data.title.trim()}
                    onClick={() =>
                        edit
                            ? form.patch(`${base}/marks/${edit.id}`, done)
                            : form.post(`${base}/${mapId}/marks`, done)
                    }
                    className={btnPrimary}
                >
                    {edit ? tr('Зберегти') : tr('Поставити мітку')}
                </button>
            }
        >
            <div
                className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                role="group"
                aria-label={tr('Вид мітки')}
            >
                {(Object.keys(KIND_LOOK) as MarkKind[]).map((kind) => (
                    <button
                        key={kind}
                        type="button"
                        aria-pressed={form.data.kind === kind}
                        onClick={() => form.setData('kind', kind)}
                        className={cn(
                            'gc-solid-2 flex items-center gap-2 rounded-xl p-1.5 pr-3 text-sm font-medium',
                            form.data.kind === kind && 'gc-on',
                        )}
                    >
                        <MarkDot kind={kind} />
                        <span className="truncate">{tr(kinds[kind])}</span>
                    </button>
                ))}
            </div>
            <label className="block space-y-1.5 text-sm font-medium">
                {tr('Назва')}
                <input
                    value={form.data.title}
                    onChange={(e) => form.setData('title', e.target.value)}
                    maxLength={60}
                    placeholder={tr('Наприклад: збір біля банку')}
                    className={inputClass}
                />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
                {tr('Нотатка (необов’язково)')}
                <textarea
                    value={form.data.note}
                    onChange={(e) => form.setData('note', e.target.value)}
                    maxLength={300}
                    rows={3}
                    className={textareaClass}
                />
            </label>
            {error && <p className="text-sm text-red-400">{error}</p>}
        </Modal>
    );
}

function MapForm({
    map,
    base,
    onClose,
}: {
    map: FamilyMap | null;
    base: string;
    onClose: () => void;
}) {
    const form = useForm<{ name: string; image: File | null }>({
        name: map?.name ?? '',
        image: null,
    });
    const error = Object.values(form.errors)[0];
    return (
        <Modal
            open
            onClose={onClose}
            title={map ? tr('Змінити мапу') : tr('Нова мапа')}
            description={tr(
                'Завантажте картинку, яку можна використовувати вашій сім’ї. Бачать її лише учасники.',
            )}
            footer={
                <>
                    {map && (
                        <button
                            type="button"
                            onClick={() =>
                                confirm(
                                    tr(
                                        'Видалити мапу «{name}» з усіма мітками?',
                                        { name: map.name },
                                    ),
                                ) &&
                                router.delete(`${base}/${map.id}`, {
                                    ...keep,
                                    onSuccess: onClose,
                                })
                            }
                            className={btnDanger}
                        >
                            {tr('Видалити мапу')}
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={
                            form.processing ||
                            !form.data.name.trim() ||
                            (!map && !form.data.image)
                        }
                        onClick={() =>
                            form.post(map ? `${base}/${map.id}` : base, {
                                ...keep,
                                forceFormData: true,
                                onSuccess: onClose,
                            })
                        }
                        className={btnPrimary}
                    >
                        {tr('Зберегти')}
                    </button>
                </>
            }
        >
            <label className="block space-y-1.5 text-sm font-medium">
                {tr('Назва')}
                <input
                    value={form.data.name}
                    onChange={(e) => form.setData('name', e.target.value)}
                    maxLength={60}
                    placeholder={tr('Наприклад: мапа міста')}
                    className={inputClass}
                />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
                {map
                    ? tr('Нова картинка (мітки лишаться)')
                    : tr('Картинка мапи')}
                <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) =>
                        form.setData('image', e.target.files?.[0] ?? null)
                    }
                    className={inputClass}
                />
            </label>
            {error && <p className="text-sm text-red-400">{error}</p>}
        </Modal>
    );
}
