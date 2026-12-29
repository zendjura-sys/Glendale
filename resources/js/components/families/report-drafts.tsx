import { router } from '@inertiajs/react';
import { FilePen, ImageIcon, Monitor, Trash2 } from 'lucide-react';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { ReportDraft } from '@/types';
import { Panel, btnGhost, kyivDate } from './ui';

/** Чернетки звітів: кадри з ПК чи збережена форма. Звітом стають лише після «Надіслати звіт». */
export function ReportDrafts({
    action,
    drafts,
    onOpen,
}: {
    action: string;
    drafts: ReportDraft[];
    onOpen: (id: number) => void;
}) {
    return (
        <Panel title={`${tr('Чернетки')} · ${drafts.length}`} icon={FilePen}>
            <p className="mb-2.5 text-xs text-white/50">
                {tr(
                    'Їх бачите лише ви. У норми й рейтинг чернетка не йде, доки ви не надішлете звіт.',
                )}
            </p>
            <ul className="space-y-2">
                {drafts.map((d) => (
                    <li
                        key={d.id}
                        className="gc-solid-2 flex items-center gap-3 rounded-2xl p-2.5"
                    >
                        <button
                            type="button"
                            onClick={() => onOpen(d.id)}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                            <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/[0.06] text-white/40">
                                {d.shots[0] ? (
                                    <img
                                        loading="lazy"
                                        decoding="async"
                                        src={d.shots[0].url}
                                        alt=""
                                        className="size-full object-cover"
                                    />
                                ) : (
                                    <ImageIcon className="size-5" />
                                )}
                                {d.shots.length > 1 && (
                                    <span className="absolute right-1 bottom-1 rounded-md bg-black/70 px-1 text-[11px] font-semibold text-white">
                                        {d.shots.length}
                                    </span>
                                )}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold text-white">
                                    {d.type_label} · {kyivDate(d.event_date)}
                                </span>
                                <span className="block truncate text-xs text-white/60">
                                    {d.description ?? d.game ?? tr('Без опису')}
                                </span>
                                <span className="flex items-center gap-1 text-xs text-white/45">
                                    {d.source === 'pc' && (
                                        <Monitor className="size-3" />
                                    )}
                                    {timeAgo(d.updated_at)}
                                </span>
                                {d.expired && (
                                    <span className="block text-xs text-amber-400">
                                        {tr(
                                            'Термін подання минув, оновіть дату',
                                        )}
                                    </span>
                                )}
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => onOpen(d.id)}
                            className={`${btnGhost} max-sm:hidden`}
                        >
                            {tr('Продовжити')}
                        </button>
                        <button
                            type="button"
                            aria-label={tr('Видалити чернетку')}
                            onClick={() => {
                                if (
                                    window.confirm(
                                        tr(
                                            'Видалити чернетку разом із кадрами?',
                                        ),
                                    )
                                )
                                    router.delete(`${action}/drafts/${d.id}`, {
                                        preserveScroll: true,
                                    });
                            }}
                            className="flex size-10 shrink-0 items-center justify-center rounded-xl text-white/45 transition hover:bg-white/10 hover:text-red-400"
                        >
                            <Trash2 className="size-4" />
                        </button>
                    </li>
                ))}
            </ul>
        </Panel>
    );
}
