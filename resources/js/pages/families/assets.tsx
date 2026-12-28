import { formatText } from '@/components/gc/inline-format';
import { router, useForm } from '@inertiajs/react';
import {
    Building2,
    Car,
    Home,
    KeyRound,
    Package,
    Pencil,
    Plus,
    Undo2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { FamilyShell } from '@/components/families/family-shell';
import {
    Empty,
    Modal,
    Panel,
    Segmented,
    btnDanger,
    btnGhost,
    btnPrimary,
    btnSuccess,
} from '@/components/families/ui';
import { inputClass } from '@/components/servers/server-form';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { FamilyShellProps } from '@/types';

type Asset = {
    id: number;
    kind: string;
    name: string;
    details: string | null;
    condition: string;
    note: string | null;
    from_server: boolean;
    owner: { id: number; name: string } | null;
    holder: { id: number; name: string } | null;
    taken_at: string | null;
    can_take: boolean;
    can_return: boolean;
    history: {
        action: string;
        label: string;
        who: string | null;
        target: string | null;
        note: string | null;
        at: string | null;
    }[];
};

type Props = FamilyShellProps & {
    assets: Asset[];
    kinds: Record<string, string>;
    conditions: Record<string, string>;
    members: { id: number; name: string }[];
};

const ICONS: Record<string, LucideIcon> = {
    car: Car,
    house: Home,
    business: Building2,
    other: Package,
};

const CONDITION_TONE: Record<string, string> = {
    good: 'text-emerald-300',
    worn: 'text-amber-300',
    broken: 'text-red-400',
};

/** Сім’я → Майно: машини, будинки, бізнеси — за ким закріплено, у кого зараз, історія видачі. */
export default function FamilyAssets(props: Props) {
    const { assets, kinds, can } = props;
    const [kind, setKind] = useState<string>('all');
    const [editing, setEditing] = useState<Asset | 'new' | null>(null);
    const [open, setOpen] = useState<number | null>(null);
    const base = `/f/${props.family.slug}`;
    const shown = assets.filter((a) => kind === 'all' || a.kind === kind);
    const post = (url: string) =>
        router.post(url, {}, { preserveScroll: true });

    return (
        <FamilyShell {...props} title={tr('Майно')}>
            <Panel
                title={tr('Майно сім’ї')}
                icon={KeyRound}
                actions={
                    can['assets.manage'] && (
                        <button
                            type="button"
                            onClick={() => setEditing('new')}
                            className={btnPrimary}
                        >
                            <Plus className="size-4" />
                            {tr('Додати')}
                        </button>
                    )
                }
            >
                <p className="mb-3 text-xs text-white/50">
                    {tr(
                        'Машини, будинки й бізнеси сім’ї. Майно з сервера оновлюється само; вільне бере будь-хто з учасників і повертає після, закріплене — лише той, за ким воно.',
                    )}
                </p>
                <Segmented
                    value={kind}
                    onChange={setKind}
                    options={[
                        { value: 'all', label: tr('Усе') },
                        ...Object.entries(kinds).map(([value, label]) => ({
                            value,
                            label: tr(label),
                        })),
                    ]}
                />
            </Panel>
            {shown.length === 0 ? (
                <Panel>
                    <Empty icon={Car} text={tr('Майна ще немає')} />
                </Panel>
            ) : (
                <div className="grid gap-3 sm:grid-cols-2" data-assets>
                    {shown.map((a) => {
                        const Icon = ICONS[a.kind] ?? Package;

                        return (
                            <section
                                key={a.id}
                                className="gc-solid rounded-2xl p-3.5"
                            >
                                <div className="flex items-start gap-3">
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.06]">
                                        <Icon className="size-5 text-[var(--gc-accent)]" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="flex items-center gap-1.5 truncate font-semibold text-white">
                                            {a.name}
                                            {a.from_server && (
                                                <span className="rounded-md bg-[var(--gc-active)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--gc-accent)]">
                                                    {tr('З сервера')}
                                                </span>
                                            )}
                                        </p>
                                        <p className="truncate text-xs text-white/50">
                                            {[
                                                a.details,
                                                tr(kinds[a.kind] ?? ''),
                                            ]
                                                .filter(Boolean)
                                                .join(' · ')}
                                        </p>
                                        <p
                                            className={cn(
                                                'mt-0.5 text-xs',
                                                CONDITION_TONE[a.condition],
                                            )}
                                        >
                                            {tr(
                                                props.conditions[a.condition] ??
                                                    '',
                                            )}
                                        </p>
                                    </div>
                                    {can['assets.manage'] && (
                                        <button
                                            type="button"
                                            aria-label={tr('Редагувати')}
                                            onClick={() => setEditing(a)}
                                            className="text-white/40 hover:text-white"
                                        >
                                            <Pencil className="size-4" />
                                        </button>
                                    )}
                                </div>
                                <div className="mt-3 space-y-1 text-xs text-white/60">
                                    {a.owner && (
                                        <p>
                                            {tr('Закріплено за: {name}', {
                                                name: a.owner.name,
                                            })}
                                        </p>
                                    )}
                                    <p
                                        className={
                                            a.holder
                                                ? 'text-amber-200'
                                                : 'text-emerald-300'
                                        }
                                    >
                                        {a.holder
                                            ? tr('Зараз у: {name} · {ago}', {
                                                  name: a.holder.name,
                                                  ago: a.taken_at
                                                      ? timeAgo(a.taken_at)
                                                      : '',
                                              })
                                            : tr('Вільне')}
                                    </p>
                                    {a.note && (
                                        <p className="text-white/45">
                                            {formatText(a.note)}
                                        </p>
                                    )}
                                </div>
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                    {a.can_take && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                post(
                                                    `${base}/assets/${a.id}/take`,
                                                )
                                            }
                                            className={btnSuccess}
                                        >
                                            <KeyRound className="size-4" />
                                            {tr('Взяти')}
                                        </button>
                                    )}
                                    {a.can_return && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                post(
                                                    `${base}/assets/${a.id}/return`,
                                                )
                                            }
                                            className={btnGhost}
                                        >
                                            <Undo2 className="size-4" />
                                            {tr('Повернути')}
                                        </button>
                                    )}
                                    {a.history.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setOpen(
                                                    open === a.id ? null : a.id,
                                                )
                                            }
                                            className="ml-auto text-xs font-medium text-primary"
                                        >
                                            {open === a.id
                                                ? tr('Сховати історію')
                                                : tr('Історія')}
                                        </button>
                                    )}
                                </div>
                                {open === a.id && (
                                    <ul className="mt-3 space-y-1 border-t border-white/[0.06] pt-2 text-xs text-white/60">
                                        {a.history.map((h, i) => (
                                            <li key={i}>
                                                <span className="text-white/80">
                                                    {h.who ?? '—'}
                                                </span>{' '}
                                                {tr(h.label)}
                                                {h.target
                                                    ? ` → ${h.target}`
                                                    : ''}
                                                {h.note ? ` · ${h.note}` : ''}
                                                <span className="text-white/35">
                                                    {h.at
                                                        ? ` · ${timeAgo(h.at)}`
                                                        : ''}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        );
                    })}
                </div>
            )}
            {editing && (
                <AssetForm
                    base={base}
                    asset={editing === 'new' ? null : editing}
                    kinds={kinds}
                    conditions={props.conditions}
                    members={props.members}
                    onClose={() => setEditing(null)}
                />
            )}
        </FamilyShell>
    );
}

function AssetForm({
    base,
    asset,
    kinds,
    conditions,
    members,
    onClose,
}: {
    base: string;
    asset: Asset | null;
    kinds: Record<string, string>;
    conditions: Record<string, string>;
    members: Props['members'];
    onClose: () => void;
}) {
    const form = useForm({
        kind: asset?.kind ?? 'car',
        name: asset?.name ?? '',
        details: asset?.details ?? '',
        condition: asset?.condition ?? 'good',
        note: asset?.note ?? '',
        owner_member_id: asset?.owner?.id ?? ('' as number | ''),
    });
    const submit = () => {
        const options = { preserveScroll: true, onSuccess: onClose };
        if (asset) form.patch(`${base}/assets/${asset.id}`, options);
        else form.post(`${base}/assets`, options);
    };
    const synced = asset?.from_server === true;
    const select = 'input-glass h-10 w-full rounded-xl px-2 text-sm text-white';

    return (
        <Modal
            open
            onClose={onClose}
            title={asset ? tr('Редагувати майно') : tr('Нове майно')}
            footer={
                <div className="flex w-full flex-wrap gap-2">
                    <button
                        type="button"
                        disabled={form.processing || !form.data.name.trim()}
                        onClick={submit}
                        className={btnPrimary}
                    >
                        {tr('Зберегти')}
                    </button>
                    {asset && !asset.from_server && (
                        <button
                            type="button"
                            onClick={() =>
                                confirm(tr('Списати це майно?')) &&
                                router.delete(`${base}/assets/${asset.id}`, {
                                    preserveScroll: true,
                                    onSuccess: onClose,
                                })
                            }
                            className={cn(btnDanger, 'ml-auto')}
                        >
                            {tr('Списати')}
                        </button>
                    )}
                </div>
            }
        >
            <div className="space-y-3">
                {synced && (
                    <p className="text-xs text-white/50">
                        {tr(
                            'Назву й тип цього майна передає сервер. Тут можна закріпити його за людиною, змінити стан і примітку.',
                        )}
                    </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                    {!synced && (
                        <select
                            value={form.data.kind}
                            onChange={(e) =>
                                form.setData('kind', e.target.value)
                            }
                            className={select}
                            aria-label={tr('Тип')}
                        >
                            {Object.entries(kinds).map(([k, label]) => (
                                <option key={k} value={k}>
                                    {tr(label)}
                                </option>
                            ))}
                        </select>
                    )}
                    <select
                        value={form.data.condition}
                        onChange={(e) =>
                            form.setData('condition', e.target.value)
                        }
                        className={select}
                        aria-label={tr('Стан')}
                    >
                        {Object.entries(conditions).map(([k, label]) => (
                            <option key={k} value={k}>
                                {tr(label)}
                            </option>
                        ))}
                    </select>
                </div>
                {!synced && (
                    <>
                        <input
                            value={form.data.name}
                            onChange={(e) =>
                                form.setData('name', e.target.value)
                            }
                            placeholder={tr(
                                'Назва: Elegy Retro, будинок на Vinewood…',
                            )}
                            maxLength={80}
                            className={inputClass}
                            aria-label={tr('Назва')}
                        />
                        <input
                            value={form.data.details}
                            onChange={(e) =>
                                form.setData('details', e.target.value)
                            }
                            placeholder={tr('Номер, адреса чи деталі')}
                            maxLength={120}
                            className={inputClass}
                            aria-label={tr('Деталі')}
                        />
                    </>
                )}
                <select
                    value={form.data.owner_member_id}
                    onChange={(e) =>
                        form.setData(
                            'owner_member_id',
                            e.target.value === '' ? '' : Number(e.target.value),
                        )
                    }
                    className={select}
                    aria-label={tr('Закріплено за')}
                >
                    <option value="">
                        {tr('Не закріплено — бере будь-хто')}
                    </option>
                    {members.map((m) => (
                        <option key={m.id} value={m.id}>
                            {m.name}
                        </option>
                    ))}
                </select>
                <input
                    value={form.data.note}
                    onChange={(e) => form.setData('note', e.target.value)}
                    placeholder={tr('Примітка')}
                    maxLength={300}
                    className={inputClass}
                    aria-label={tr('Примітка')}
                />
                {Object.values(form.errors)[0] && (
                    <p className="text-sm text-red-400">
                        {Object.values(form.errors)[0]}
                    </p>
                )}
            </div>
        </Modal>
    );
}
