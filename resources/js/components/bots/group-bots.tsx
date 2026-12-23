import { thumb } from '@/lib/thumb';
import { Link } from '@inertiajs/react';
import { Bot, Code2, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

type InstalledBot = {
    id: number;
    app_id: number;
    name: string;
    avatar: string | null;
    description: string | null;
    permissions: { bit: number; label: string; on: boolean }[];
    commands: string[];
    blocked: boolean;
};

/**
 * Боти групи (сім’я, клан чи гільдія, спільнота) або власних ЛС: список, команди, права, «Прибрати».
 * Додають ботів за посиланням-запрошенням бота (/bots/{client_id}/install), як у Discord.
 */
export function GroupBots({
    type,
    id,
}: {
    type: 'family' | 'clan' | 'community' | 'user';
    id: number;
}) {
    const on = usePlugin('gc_bots');
    const [bots, setBots] = useState<InstalledBot[] | null>(null);
    const [canManage, setCanManage] = useState(false);

    useEffect(() => {
        if (!on) return;
        api<{ bots: InstalledBot[]; can_manage: boolean }>(
            'GET',
            `/bots/installed?type=${type}&id=${id}`,
        )
            .then((data) => {
                setBots(data.bots);
                setCanManage(data.can_manage);
            })
            .catch(() => setBots([]));
    }, [on, type, id]);

    if (!on) return null;

    const remove = (bot: InstalledBot) => {
        if (!window.confirm(tr('Прибрати бота «{name}»?', { name: bot.name })))
            return;
        api('DELETE', `/bot-installs/${bot.id}`)
            .then(() => {
                setBots((list) => list?.filter((b) => b.id !== bot.id) ?? []);
                toast.success(tr('Бота прибрано.'));
            })
            .catch((e) => toast.error((e as Error).message));
    };

    return (
        <section className="gc-solid space-y-3 rounded-2xl p-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="flex items-center gap-2 font-display text-lg font-bold text-(color:--gc-text-primary)">
                        <Bot className="size-5 text-primary" />
                        {tr('Боти')}
                    </h2>
                    <p className="text-sm text-(color:--gc-text-secondary)">
                        {type === 'user'
                            ? tr('Боти у ваших особистих повідомленнях.')
                            : tr(
                                  'Команди через «/», картки й кнопки в чаті. Додати бота — за його посиланням-запрошенням.',
                              )}
                    </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                    <Link
                        href="/bots"
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary/15 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/25"
                    >
                        <Search className="size-3.5" />
                        {tr('Каталог')}
                    </Link>
                    <Link
                        href="/developers#bots"
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-xs font-medium text-(color:--gc-text-primary) hover:bg-white/[0.12]"
                    >
                        <Code2 className="size-3.5" />
                        {tr('Створити свого')}
                    </Link>
                </div>
            </header>

            {bots === null ? (
                <div className="h-14 animate-pulse rounded-xl bg-white/5" />
            ) : bots.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/10 px-4 py-5 text-center text-sm text-(color:--gc-text-secondary)">
                    {tr('Ботів ще немає.')}
                </p>
            ) : (
                <ul className="divide-y divide-white/[0.06]">
                    {bots.map((bot) => (
                        <li
                            key={bot.id}
                            className="flex items-start gap-3 py-3"
                        >
                            {bot.avatar ? (
                                <img
                                    src={thumb(bot.avatar, 160)}
                                    alt=""
                                    className="size-10 rounded-xl object-cover"
                                />
                            ) : (
                                <span className="grid size-10 place-items-center rounded-xl bg-primary/15 text-primary">
                                    <Bot className="size-5" />
                                </span>
                            )}
                            <div className="min-w-0 flex-1">
                                <p className="flex items-center gap-2 text-sm font-semibold text-(color:--gc-text-primary)">
                                    {bot.name}
                                    {bot.blocked && (
                                        <span className="rounded-full bg-red-500/15 px-2 text-[11px] font-normal text-red-300">
                                            {tr('вимкнено')}
                                        </span>
                                    )}
                                </p>
                                {bot.commands.length > 0 && (
                                    <p className="mt-0.5 truncate text-xs text-sky-400">
                                        {bot.commands
                                            .slice(0, 8)
                                            .map((c) => `/${c}`)
                                            .join('  ')}
                                    </p>
                                )}
                                <p className="mt-1 text-xs text-(color:--gc-text-secondary)">
                                    {bot.permissions
                                        .filter((p) => p.on)
                                        .map((p) => tr(p.label))
                                        .join(' · ')}
                                </p>
                            </div>
                            {canManage && (
                                <button
                                    type="button"
                                    onClick={() => remove(bot)}
                                    aria-label={tr('Прибрати бота')}
                                    className="rounded-lg p-2 text-(color:--gc-text-secondary) hover:bg-red-500/10 hover:text-red-300"
                                >
                                    <Trash2 className="size-4" />
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
