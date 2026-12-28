import { Link } from '@inertiajs/react';
import { ChevronRight } from 'lucide-react';
import type { LeaderWaiting } from '@/components/feed/side-widgets';
import { tr } from '@/lib/i18n';
import { thumb } from '@/lib/thumb';

/** Блок лобі для лідера: у яких групах чекають заявки, звіти чи записи. */
export function LobbyLeader({ items }: { items: LeaderWaiting[] }) {
    return (
        <Link href="/leader" className="group block px-5 pt-3 pb-4">
            <span className="flex items-center text-sm font-semibold text-white">
                <span className="flex-1">{tr('Панель лідера')}</span>
                <ChevronRight className="size-4 text-white/40 group-hover:text-white" />
            </span>
            <ul className="mt-2 space-y-2">
                {items.map((item) => (
                    <li
                        key={item.name}
                        className="flex items-center gap-2.5 text-sm text-white/80"
                    >
                        <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/[0.08] text-xs font-semibold">
                            {item.image ? (
                                <img
                                    src={thumb(item.image, 160)}
                                    alt=""
                                    loading="lazy"
                                    className="size-full object-cover"
                                />
                            ) : (
                                item.name.replace(/^\[/, '').slice(0, 1)
                            )}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                            {item.name}
                        </span>
                        <b className="text-white tabular-nums">
                            {item.waiting}
                        </b>
                    </li>
                ))}
            </ul>
        </Link>
    );
}
