import { Link } from '@inertiajs/react';
import {
    ArrowUpRight,
    Clapperboard,
    Compass,
    Gamepad2,
    MessageSquareText,
    Music2,
    Server,
    Shield,
    User,
    Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChatMessage } from '@/types';

type Card = NonNullable<ChatMessage['card']>;

const ICONS: Record<string, LucideIcon> = {
    movie: Clapperboard,
    game: Gamepad2,
    track: Music2,
    server: Server,
    community: Users,
    family: Users,
    clan: Shield,
    profile: User,
    message: MessageSquareText,
};

/** Внутрішнє посилання в чаті: постер, назва, підпис (жанри) і кнопка на джерело. */
export function LinkCard({
    card,
    own,
    conversationId,
    onJump,
}: {
    card: Card;
    own: boolean;
    conversationId: number;
    onJump: (id: number) => void;
}) {
    const Icon = ICONS[card.kind] ?? Compass;
    // Тайтл і гра — вертикальний постер, трек — квадратна обкладинка, решта — значок.
    const poster = card.kind === 'movie' || card.kind === 'game';

    return (
        <div
            className={cn(
                'mb-1.5 flex w-[min(300px,100%)] gap-3 rounded-2xl border p-2.5',
                own
                    ? 'border-transparent bg-(--gc-quote)'
                    : 'border-transparent bg-(--gc-quote)',
            )}
        >
            {card.image ? (
                <img
                    loading="lazy"
                    decoding="async"
                    src={card.image}
                    alt=""
                    className={cn(
                        'shrink-0 rounded-xl object-cover',
                        poster ? 'h-[88px] w-[62px]' : 'size-[62px]',
                        card.kind === 'profile' && 'rounded-full',
                    )}
                />
            ) : (
                <span
                    className={cn(
                        'flex shrink-0 items-center justify-center rounded-xl bg-[var(--gc-accent)]/15 text-[var(--gc-accent)]',
                        poster ? 'h-[88px] w-[62px]' : 'size-[62px]',
                    )}
                >
                    <Icon className="size-6" />
                </span>
            )}
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[11px] tracking-wide opacity-60">
                    {tr(card.hint)}
                </span>
                <span className="line-clamp-2 text-[14px] leading-snug font-semibold">
                    {card.kind === 'message' ? tr(card.title) : card.title}
                </span>
                {card.tags && card.tags.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                        {card.tags.map((tag) => (
                            <span
                                key={tag}
                                className="rounded-full bg-white/10 px-2 py-px text-[10.5px] opacity-80"
                            >
                                {tag}
                            </span>
                        ))}
                    </span>
                )}
                <Link
                    href={card.href}
                    onClick={(event) => {
                        // Повідомлення з цього ж чату — гортаємо до нього, а не відкриваємо чат наново.
                        if (
                            card.href ===
                            `/messages/${conversationId}?m=${card.id}`
                        ) {
                            event.preventDefault();
                            onJump(card.id);
                        }
                    }}
                    className="mt-auto inline-flex w-fit items-center gap-1 self-start rounded-full bg-primary px-3 py-1 text-[12px] font-semibold text-primary-foreground transition hover:brightness-110"
                >
                    {tr('Відкрити')}
                    <ArrowUpRight className="size-3.5" />
                </Link>
            </span>
        </div>
    );
}
