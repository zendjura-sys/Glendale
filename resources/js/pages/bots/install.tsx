import { Head, router } from '@inertiajs/react';
import { Bot, Check, ExternalLink, Shield, Users } from 'lucide-react';
import { useState } from 'react';
import { plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Target = { type: string; id: number; name: string; hint: string };

type Props = {
    bot: {
        client_id: string;
        name: string;
        avatar: string | null;
        description: string | null;
        website: string | null;
        builder: boolean;
        servers: number;
    };
    permissions: { bit: number; label: string; on: boolean }[];
    targets: Target[];
    installed: string[];
};

/** Додати бота (як запрошення бота в Discord): куди — група чи ЛС, з якими правами. */
export default function BotInstall({
    bot,
    permissions,
    targets,
    installed,
}: Props) {
    const [target, setTarget] = useState<string>(() => {
        const free = targets.find(
            (t) => !installed.includes(`${t.type}:${t.id}`),
        );

        return free ? `${free.type}:${free.id}` : '';
    });
    const [bits, setBits] = useState<number[]>(
        permissions.filter((p) => p.on).map((p) => p.bit),
    );
    const [busy, setBusy] = useState(false);
    const [type, id] = target.split(':');
    const already = installed.includes(target);

    const submit = () =>
        router.post(
            `/bots/${bot.client_id}/install`,
            { target_type: type, target_id: Number(id), permissions: bits },
            {
                preserveScroll: true,
                onStart: () => setBusy(true),
                onFinish: () => setBusy(false),
            },
        );

    return (
        <>
            <Head title={tr('Додати бота {name}', { name: bot.name })} />
            <div className="mx-auto max-w-lg py-4">
                <section className="gc-solid space-y-5 rounded-2xl p-6">
                    <header className="flex items-center gap-4">
                        {bot.avatar ? (
                            <img
                                src={bot.avatar}
                                alt=""
                                className="size-16 rounded-2xl object-cover"
                            />
                        ) : (
                            <span className="grid size-16 place-items-center rounded-2xl bg-primary/15 text-primary">
                                <Bot className="size-8" />
                            </span>
                        )}
                        <div className="min-w-0">
                            <p className="text-xs font-semibold tracking-wide text-(color:--gc-text-secondary) uppercase">
                                {tr('Додати бота')}
                            </p>
                            <h1 className="truncate font-display text-2xl font-bold text-(color:--gc-text-primary)">
                                {bot.name}
                            </h1>
                            <p className="flex items-center gap-1.5 text-xs text-(color:--gc-text-secondary)">
                                <Users className="size-3.5" />
                                {bot.servers}{' '}
                                {plural(bot.servers, [
                                    tr('група'),
                                    tr('групи'),
                                    tr('груп'),
                                ])}
                                {bot.builder &&
                                    ` · ${tr('зібраний у конструкторі')}`}
                            </p>
                        </div>
                    </header>
                    {bot.description && (
                        <p className="text-sm text-(color:--gc-text-secondary)">
                            {bot.description}
                        </p>
                    )}

                    <div className="space-y-2">
                        <h2 className="text-sm font-semibold text-(color:--gc-text-primary)">
                            {tr('Куди додати')}
                        </h2>
                        <div className="grid gap-1.5">
                            {targets.map((t) => {
                                const key = `${t.type}:${t.id}`;
                                const done = installed.includes(key);

                                return (
                                    <button
                                        key={key}
                                        type="button"
                                        onClick={() => setTarget(key)}
                                        className={cn(
                                            'flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition',
                                            target === key
                                                ? 'border-primary bg-primary/10'
                                                : 'border-white/10 hover:bg-white/5',
                                        )}
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-sm font-medium text-(color:--gc-text-primary)">
                                                {t.name}
                                            </span>
                                            <span className="text-xs text-(color:--gc-text-secondary)">
                                                {tr(t.hint)}
                                            </span>
                                        </span>
                                        {done && (
                                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300">
                                                {tr('уже додано')}
                                            </span>
                                        )}
                                        {target === key && (
                                            <Check className="size-4 text-primary" />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-xs text-(color:--gc-text-secondary)">
                            {tr(
                                'Додавати ботів у сім’ю, клан, гільдію чи спільноту можуть лише керівники.',
                            )}
                        </p>
                    </div>

                    <div className="space-y-2">
                        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-(color:--gc-text-primary)">
                            <Shield className="size-4" />
                            {tr('Права бота')}
                        </h2>
                        <div className="grid gap-1">
                            {permissions.map((p) => (
                                <label
                                    key={p.bit}
                                    className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-white/5"
                                >
                                    <input
                                        type="checkbox"
                                        className="size-4 accent-(--primary)"
                                        checked={bits.includes(p.bit)}
                                        onChange={(e) =>
                                            setBits((current) =>
                                                e.target.checked
                                                    ? [...current, p.bit]
                                                    : current.filter(
                                                          (b) => b !== p.bit,
                                                      ),
                                            )
                                        }
                                    />
                                    <span className="text-(color:--gc-text-primary)">
                                        {tr(p.label)}
                                    </span>
                                </label>
                            ))}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            type="button"
                            disabled={!target || busy || bits.length === 0}
                            onClick={submit}
                            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                        >
                            <Bot className="size-4" />
                            {already ? tr('Оновити права') : tr('Додати бота')}
                        </button>
                        {bot.website && (
                            <a
                                href={bot.website}
                                target="_blank"
                                rel="noopener noreferrer nofollow"
                                className="inline-flex items-center gap-1 text-sm text-(color:--gc-text-secondary) hover:underline"
                            >
                                {tr('Сайт бота')}
                                <ExternalLink className="size-3.5" />
                            </a>
                        )}
                    </div>
                    <p className="text-xs text-(color:--gc-text-secondary)">
                        {tr(
                            'Бот бачить лише відкриті текстові канали й чат групи. Прибрати його можна будь-коли в налаштуваннях групи.',
                        )}
                    </p>
                </section>
            </div>
        </>
    );
}
