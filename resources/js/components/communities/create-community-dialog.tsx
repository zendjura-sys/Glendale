import { useForm } from '@inertiajs/react';
import { Globe2, Lock, Megaphone, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { CHANNEL_ICONS } from './channel-dialog';
import type { ChannelType } from './channel-dialog';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { selectClass } from '@/components/gc/admin';
import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';

type Template = {
    key: string;
    name: string;
    text: string;
    category: string;
    channels: { name: string; type: ChannelType }[];
    roles: { name: string; color: string }[];
};

const types = [
    {
        value: 'group',
        title: tr('Група'),
        text: tr('Спілкування й обговорення: учасники пишуть на стіні.'),
        icon: UsersRound,
    },
    {
        value: 'public',
        title: tr('Публічна сторінка'),
        text: tr('Новини від імені сторінки для підписників.'),
        icon: Megaphone,
    },
] as const;

export function CreateCommunityDialog({
    open,
    onOpenChange,
    categories,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    categories: Record<string, string>;
}) {
    const form = useForm({
        name: '',
        type: 'group' as 'group' | 'public',
        category: 'games',
        privacy: 'open' as 'open' | 'closed',
        template: '',
    });
    const [templates, setTemplates] = useState<Template[]>([]);
    useEffect(() => {
        if (!open) return;
        void api<{ templates: Template[] }>('GET', '/community-templates')
            .then((r) => setTemplates(r.templates))
            .catch(() => undefined);
    }, [open]);
    const chosen = templates.find((t) => t.key === form.data.template);

    const submit = () =>
        form.post('/communities', {
            onSuccess: () => {
                form.reset();
                onOpenChange(false);
            },
        });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="glass-strong max-h-[92dvh] gap-0 overflow-y-auto rounded-dialog p-6 text-white sm:max-w-lg">
                <DialogTitle className="font-display text-xl">
                    {tr('Нова спільнота')}
                </DialogTitle>
                <DialogDescription className="mt-1 text-sm text-white/50">
                    {tr('Зберіть людей навколо гри, команди, фандому чи ідеї.')}
                </DialogDescription>

                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {types.map((type) => (
                        <button
                            key={type.value}
                            type="button"
                            onClick={() => form.setData('type', type.value)}
                            className={cn(
                                'relative flex flex-col items-start gap-2 rounded-2xl p-4 text-left transition',
                                form.data.type === type.value
                                    ? 'bg-gc-indigo/15'
                                    : 'gc-solid-2 hover:border-white/15',
                            )}
                        >
                            <span
                                className={cn(
                                    'flex size-10 items-center justify-center rounded-xl',
                                    form.data.type === type.value
                                        ? 'bg-sky-500'
                                        : 'gc-solid-2',
                                )}
                            >
                                <type.icon className="size-5 text-white" />
                            </span>
                            <span className="font-semibold">{type.title}</span>
                            <span className="text-xs leading-relaxed text-white/50">
                                {type.text}
                            </span>
                        </button>
                    ))}
                </div>

                <label className="mt-5 block text-sm font-medium text-white/80">
                    {tr('Назва')}
                    <input
                        value={form.data.name}
                        onChange={(event) =>
                            form.setData('name', event.target.value)
                        }
                        maxLength={100}
                        autoFocus
                        placeholder={tr('Наприклад, «Кіберкотлета UA»')}
                        className="input-glass mt-1.5 h-11 w-full rounded-xl px-3.5 text-sm text-white placeholder:text-white/30 focus:outline-none"
                    />
                </label>
                {form.errors.name && (
                    <p className="mt-1 text-xs text-red-400">
                        {form.errors.name}
                    </p>
                )}

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-white/80">
                        {tr('Тематика')}
                        <select
                            value={form.data.category}
                            onChange={(event) =>
                                form.setData('category', event.target.value)
                            }
                            className={cn(selectClass, 'mt-1.5 h-11 w-full')}
                        >
                            {Object.entries(categories).map(([key, label]) => (
                                <option key={key} value={key}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </label>
                    {form.data.type === 'group' && (
                        <div className="text-sm font-medium text-white/80">
                            {tr('Доступ')}
                            <div className="gc-solid-2 mt-1.5 grid h-11 grid-cols-2 gap-1 rounded-xl p-1">
                                {(
                                    [
                                        ['open', tr('Відкрита'), Globe2],
                                        ['closed', tr('Закрита'), Lock],
                                    ] as const
                                ).map(([value, label, Icon]) => (
                                    <button
                                        key={value}
                                        type="button"
                                        onClick={() =>
                                            form.setData('privacy', value)
                                        }
                                        className={cn(
                                            'inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition',
                                            form.data.privacy === value
                                                ? 'bg-white/10 text-white'
                                                : 'text-white/50 hover:text-white',
                                        )}
                                    >
                                        <Icon className="size-3.5" />
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {form.data.type === 'group' && templates.length > 0 && (
                    <fieldset className="mt-5">
                        <legend className="text-sm font-medium text-white/80">
                            {tr('Шаблон каналів і ролей')}
                        </legend>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {[
                                { key: '', name: tr('Без шаблону') },
                                ...templates,
                            ].map((t) => (
                                <button
                                    key={t.key}
                                    type="button"
                                    aria-pressed={form.data.template === t.key}
                                    onClick={() =>
                                        form.setData({
                                            ...form.data,
                                            template: t.key,
                                            ...('category' in t
                                                ? { category: t.category }
                                                : {}),
                                        })
                                    }
                                    className={cn(
                                        'h-9 rounded-xl px-3 text-sm transition',
                                        form.data.template === t.key
                                            ? 'bg-gc-indigo font-medium text-white'
                                            : 'gc-solid-2 text-white/75 hover:text-white',
                                    )}
                                >
                                    {tr(t.name)}
                                </button>
                            ))}
                        </div>
                        {chosen && (
                            <div className="gc-solid-2 mt-2 space-y-2 rounded-xl p-3 text-xs text-white/65">
                                <p>{tr(chosen.text)}</p>
                                <p className="flex flex-wrap gap-x-3 gap-y-1">
                                    {chosen.channels.map((c) => {
                                        const Icon = CHANNEL_ICONS[c.type];

                                        return (
                                            <span
                                                key={`${c.type}-${c.name}`}
                                                className="inline-flex items-center gap-1"
                                            >
                                                <Icon className="size-3.5 text-white/40" />
                                                {c.name}
                                            </span>
                                        );
                                    })}
                                </p>
                                {chosen.roles.length > 0 && (
                                    <p className="flex flex-wrap gap-x-3 gap-y-1">
                                        {chosen.roles.map((r) => (
                                            <span
                                                key={r.name}
                                                className="inline-flex items-center gap-1.5"
                                            >
                                                <span
                                                    className="size-2 rounded-full"
                                                    style={{
                                                        background: r.color,
                                                    }}
                                                />
                                                {r.name}
                                            </span>
                                        ))}
                                    </p>
                                )}
                            </div>
                        )}
                    </fieldset>
                )}

                <div className="mt-6 flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={() => onOpenChange(false)}
                        className="rounded-xl px-4 py-2.5 text-sm text-white/60 hover:bg-white/5 hover:text-white"
                    >
                        {tr('Скасувати')}
                    </button>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={
                            form.processing || form.data.name.trim().length < 3
                        }
                        className="btn-glow rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
                    >
                        {tr('Створити')}
                    </button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
