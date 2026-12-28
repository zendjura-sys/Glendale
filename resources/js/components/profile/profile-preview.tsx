import { Link, usePage } from '@inertiajs/react';
import { Eye, X } from 'lucide-react';
import type { ReactNode, SyntheticEvent } from 'react';
import { toast } from 'sonner';
import { tr } from '@/lib/i18n';
import type { PreviewKind } from '@/lib/profile-preview';
import { useProfilePreview } from '@/lib/profile-preview';
import { cn } from '@/lib/utils';

const kinds = (): { kind: PreviewKind; label: string }[] => [
    { kind: 'guest', label: tr('Гість') },
    { kind: 'member', label: tr('Учасник') },
    { kind: 'friend', label: tr('Друг') },
    { kind: 'close', label: tr('Близький друг') },
];

const hints = (): Record<PreviewKind, string> => ({
    guest: tr('Людина без акаунта або пошуковик.'),
    member: tr('Будь-хто з акаунтом GameCon, хто вам не друг.'),
    friend: tr('Людина з вашого списку друзів.'),
    close: tr('Друг, якого ви додали до близьких.'),
});

/** Кнопки, що лише гортають сторінку, працюють і в перегляді. */
const ALLOWED = '[role="tab"], [data-preview-ok]';
const CONTROL =
    'a, button, input, textarea, select, [role="button"], [role="menuitem"], [role="switch"], [contenteditable="true"]';

function block(event: SyntheticEvent, say: boolean) {
    const target = event.target as Element | null;
    if (!target?.closest?.(CONTROL) || target.closest(ALLOWED)) return;
    event.preventDefault();
    event.stopPropagation();
    if (say)
        toast(tr('Це лише перегляд: кнопки тут не працюють.'), {
            id: 'profile-preview',
        });
}

/**
 * «Як мене бачать»: смуга вгорі й сторінка, на якій нічого не можна натиснути, — інакше людина
 * ставила б уподобання чи писала б відгук сама собі від свого імені.
 */
export function ProfilePreviewFrame({ children }: { children: ReactNode }) {
    const kind = useProfilePreview();
    const { auth } = usePage().props;
    if (!kind || !auth.user) return children;
    const page = `/${auth.user.username}`;

    return (
        <>
            <section
                aria-label={tr('Як мене бачать')}
                className="gc-solid z-20 mb-4 rounded-[20px] p-3 shadow-[0_12px_32px_#0006] ring-1 ring-(--gc-hairline) sm:sticky sm:top-[calc(var(--gc-stick,4.5rem)+0.5rem)] sm:p-4"
            >
                <div className="flex items-center gap-3">
                    <Eye
                        aria-hidden
                        className="size-5 shrink-0 text-(--gc-text-2)"
                    />
                    <div className="min-w-0 flex-1">
                        <h2 className="text-[15px] font-semibold text-(--gc-text)">
                            {tr('Так бачать вашу сторінку')}
                        </h2>
                        <p
                            aria-live="polite"
                            className="text-[13px] leading-snug text-(--gc-text-2)"
                        >
                            {hints()[kind]}
                        </p>
                    </div>
                    <Link
                        href={page}
                        replace
                        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-(--gc-l2) px-3.5 text-sm font-medium text-(--gc-text) hover:bg-(--gc-l3)"
                    >
                        <X aria-hidden className="size-4" />
                        {tr('Вийти')}
                    </Link>
                </div>
                <nav
                    aria-label={tr('Чиїми очима')}
                    className="mt-3 grid grid-cols-4 gap-1 rounded-xl bg-(--gc-l1) p-1"
                >
                    {kinds().map((k) => (
                        <Link
                            key={k.kind}
                            href={`${page}?as=${k.kind}`}
                            replace
                            preserveScroll
                            aria-current={k.kind === kind ? 'true' : undefined}
                            className={cn(
                                'flex min-h-10 items-center justify-center rounded-[9px] px-1 text-center text-[13px] leading-tight font-medium transition-colors',
                                k.kind === kind
                                    ? 'bg-(--gc-l3) text-(--gc-text)'
                                    : 'text-(--gc-text-2) hover:text-(--gc-text)',
                            )}
                        >
                            {k.label}
                        </Link>
                    ))}
                </nav>
            </section>
            <div
                onClickCapture={(e) => block(e, true)}
                onPointerDownCapture={(e) => block(e, false)}
                onSubmitCapture={(e) => block(e, false)}
                onKeyDownCapture={(e) => {
                    // Меню відкривають і пробілом, і стрілкою; Tab і прокрутка лишаються.
                    if (
                        ['Enter', ' ', 'ArrowDown'].includes(e.key) ||
                        e.key.length === 1
                    )
                        block(e, e.key === 'Enter' || e.key === ' ');
                }}
            >
                {children}
            </div>
        </>
    );
}
