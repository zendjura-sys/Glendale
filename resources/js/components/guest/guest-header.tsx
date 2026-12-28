import { Link, usePage } from '@inertiajs/react';
import { CircleHelp } from 'lucide-react';
import { LanguageButton } from '@/components/gc/language-switcher';
import { Logo } from '@/components/gc/logo';
import { ThemeButton } from '@/components/gc/theme-toggle';
import { SheenPillButton } from '@/components/ui/sheen-pill-button';
import { tr } from '@/lib/i18n';

const quiet =
    'inline-flex min-h-10 items-center rounded-full px-3 text-sm font-medium whitespace-nowrap text-(--gc-text-2) transition hover:bg-white/5 hover:text-white sm:px-4';

/**
 * Шапка для гостей: суцільна смуга з рейкою внизу, як у тих, хто ввійшов.
 */
export function GuestHeader() {
    const page = usePage();
    const open = page.props.site?.registration_open !== false;
    // Підтвердження пароля, 2FA, перевірка пошти — людина вже ввійшла: замість «Увійти» — повернення на сайт.
    const signedIn = Boolean(page.props.auth?.user);
    const path = page.url.split('?')[0];

    return (
        <header className="gc-guest-bar fixed inset-x-0 top-0 z-40 pt-[env(safe-area-inset-top)]">
            <div className="gc-guest-pill relative flex h-16 items-center gap-2 px-4 sm:px-6 xl:mx-auto xl:max-w-[1288px]">
                <Link href="/" aria-label="GameCon" className="shrink-0">
                    <Logo compact className="min-[420px]:hidden" />
                    <Logo className="max-[419px]:hidden" />
                </Link>
                <nav className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
                    <Link
                        href="/help"
                        title={tr('Довідка')}
                        className="gc-icon-button flex h-10 items-center justify-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-(--gc-text-2) transition hover:bg-white/5 hover:text-white max-[399px]:hidden"
                    >
                        <CircleHelp className="size-[18px]" aria-hidden />
                        <span className="max-lg:sr-only">{tr('Довідка')}</span>
                    </Link>
                    <LanguageButton className="flex" />
                    <ThemeButton className="flex" />
                    {signedIn ? (
                        <Link
                            href="/feed"
                            className="inline-flex min-h-10 items-center rounded-full px-3 text-sm font-medium whitespace-nowrap text-(--gc-text-2) transition hover:bg-white/5 hover:text-white sm:px-4"
                        >
                            {tr('Повернутися на сайт')}
                        </Link>
                    ) : (
                        <>
                            {path !== '/login' && (
                                <Link href="/login" className={quiet}>
                                    {tr('Увійти')}
                                </Link>
                            )}
                            {/* На сторінці входу головна дія одна — «Увійти» у формі. */}
                            {open && path === '/login' && (
                                <Link href="/register" className={quiet}>
                                    {tr('Реєстрація')}
                                </Link>
                            )}
                            {open &&
                                path !== '/login' &&
                                path !== '/register' && (
                                    <SheenPillButton
                                        href="/register"
                                        tone="primary"
                                        className="!h-10 !px-4 text-sm"
                                    >
                                        {tr('Реєстрація')}
                                    </SheenPillButton>
                                )}
                        </>
                    )}
                </nav>
            </div>
        </header>
    );
}
