import { viewerZone } from '@/lib/event-time';
import type { VisitOptions } from '@inertiajs/core';
import { createInertiaApp, router } from '@inertiajs/react';
import { countVisit } from '@/lib/lobby-use';
import { toast } from 'sonner';
import { shapesOf, variant } from '@/lib/skeleton-memory';
import { tr } from '@/lib/i18n';
import { installVitals } from '@/lib/vitals';
import { registerOffline } from '@/lib/offline';
import { SkipLink } from '@/components/gc/skip-link';
import { HandoffCard } from '@/components/cinema/handoff-card';
import { CookieConsent } from '@/components/gc/cookie-consent';
import { OfflineBar } from '@/components/gc/offline-bar';
import { ErrorBoundary } from '@/components/gc/error-boundary';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { formatSelection, installKeyboardGuard } from '@/lib/keyboard';
import { installModalFocus } from '@/lib/modal-focus';
import { startSmoothScroll } from '@/lib/smooth-scroll';
import { LazyMotion, MotionConfig } from 'motion/react';
import { SPRING_SMOOTH } from '@/lib/motion';
import { lazy, Suspense, useEffect } from 'react';
import { bootChimeOnce } from '@/lib/sound-fx';
import { SkeletonFrame } from '@/components/gc/skeleton-frame';
import { installThumbFallback, setThumbExt } from '@/lib/thumb';
import { syncDataSaverFlag } from '@/lib/data-saver';
import { warmMotionAssets } from '@/lib/motion-assets';
import {
    CONTENT_CACHE,
    NAV_CACHE,
    installTouchPrefetch,
    isCoarsePointer,
    PRIMARY_WARM_URLS,
    warmIdle,
} from '@/lib/prefetch';

// Швидкий перший кадр: стартовий файл без макетів. Кожен макет (соцмережа, адмінка, вхід, налаштування) —
// окремим файлом, що вантажиться, коли вперше знадобиться, і далі лишається в кеші.
const socialLayout = () => import('@/layouts/social-layout');
const adminLayout = () => import('@/layouts/admin-layout');
const authLayout = () => import('@/layouts/auth-layout');
const settingsLayout = () => import('@/layouts/settings/layout');
const musicLayout = () => import('@/layouts/music-layout');
const publicLayout = () => import('@/layouts/public-layout');
const SocialLayout = lazy(socialLayout);
const AdminLayout = lazy(adminLayout);
const AuthLayout = lazy(authLayout);
const SettingsLayout = lazy(settingsLayout);
const MusicLayout = lazy(musicLayout);
const PublicLayout = lazy(publicLayout);

// Макет першої сторінки починаємо качати одразу, паралельно зі сторінкою, — без другого очікування.
if (typeof document !== 'undefined') {
    const initial = document.querySelector('script[data-page]')?.textContent;
    const name = initial
        ? ((JSON.parse(initial) as { component?: string }).component ?? '')
        : '';
    if (name.startsWith('auth/')) void authLayout();
    else if (name.startsWith('admin/')) void adminLayout();
    else if (name.startsWith('music/') && name !== 'music/together')
        void musicLayout();
    else if (
        name &&
        name !== 'welcome' &&
        name !== 'start/mode' &&
        name !== 'start/phone' &&
        !name.startsWith('legal/')
    ) {
        void socialLayout();
        if (name.startsWith('settings/')) void settingsLayout();
    }
}

// Анімації: легке ядро одразу, решта можливостей (layout, drag) — окремим файлом після першого кадру.
const motionFeatures = () =>
    import('@/lib/motion-features').then((module) => module.default);

installKeyboardGuard();
installModalFocus();
if (typeof window !== 'undefined')
    window.addEventListener('keydown', formatSelection);
installVitals();
installThumbFallback();
startSmoothScroll();

const appName = import.meta.env.VITE_APP_NAME || 'GameCon';

// Клас gc-vt стоїть на <html> ще до рендера нової сторінки, тож каскад
// появи не потрапляє у знімок View Transition (див. PageTransition).
// На телефоні View Transitions не ставимо — знімки шару їдять GPU/пам’ять.
if (
    typeof document !== 'undefined' &&
    document.startViewTransition &&
    !document.documentElement.dataset.vt &&
    !isCoarsePointer()
) {
    document.documentElement.dataset.vt = '1';
    const startViewTransition = document.startViewTransition.bind(document);

    document.startViewTransition = (callbackOptions) => {
        document.documentElement.classList.add('gc-vt');
        const transition = startViewTransition(callbackOptions);
        const clear = () => document.documentElement.classList.remove('gc-vt');
        transition.finished.then(clear, clear);

        return transition;
    };
}

/**
 * Перший рендер готовий: ховаємо сплеш з app.blade.php, тихо підтягуємо головні розділи
 * (ПК; решта сторінок — за наведенням чи дотиком)
 * і граємо привітальний акорд — раз за сесію вкладки.
 */
function SplashDone({
    user,
    dataSaver,
}: {
    user: object | null;
    dataSaver?: boolean;
}) {
    useEffect(() => {
        // Часовий пояс пристрою — для нічного режиму стрічки (23:00–06:00 за місцевим часом).
        document.cookie = `gc_tz=${-new Date().getTimezoneOffset()}; path=/; max-age=31536000; samesite=lax`;
        // Назва поясу — щоб нагадування й сповіщення називали час за годинником людини.
        document.cookie = `gc_zone=${viewerZone()}; path=/; max-age=31536000; samesite=lax`;
        syncDataSaverFlag(
            Boolean(dataSaver) ||
                Boolean(
                    (
                        navigator as Navigator & {
                            connection?: { saveData?: boolean };
                        }
                    ).connection?.saveData,
                ),
        );
        const frame = requestAnimationFrame(() => {
            (
                window as unknown as { gcHideSplash?: () => void }
            ).gcHideSplash?.();
            bootChimeOnce();
            // Rive/Lottie-ресурси — у фоні після першого кадру (spec Motion §Phase 1).
            warmMotionAssets(Boolean(dataSaver));
            // Prefetch основних розділів — лише ПК; на телефоні гріє мережу й CPU.
            if (user && !isCoarsePointer()) {
                warmIdle(PRIMARY_WARM_URLS, NAV_CACHE);
            }
        });
        const stopTouch = isCoarsePointer() ? () => {} : installTouchPrefetch();

        return () => {
            cancelAnimationFrame(frame);
            stopTouch();
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return null;
}

function shouldViewTransition(options: VisitOptions): boolean {
    const method = (options.method ?? 'get').toLowerCase();
    const partial =
        (options.only?.length ?? 0) > 0 ||
        (options.except?.length ?? 0) > 0 ||
        (options.reset?.length ?? 0) > 0;

    if (
        method !== 'get' ||
        options.prefetch ||
        options.preserveState === true ||
        partial
    ) {
        return false;
    }

    if (typeof document === 'undefined' || !document.startViewTransition) {
        return false;
    }

    // Телефон: миттєвий своп без анімації шарів.
    if (isCoarsePointer()) return false;

    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

registerOffline();

// Перехід не вдався через мережу (офлайн, сервер недоступний) — кажемо людині, а не мовчки лишаємо стару сторінку.
if (typeof window !== 'undefined') {
    // Підтягування наперед (наведення, прогрів) людина не просила — його збій мовчазний.
    let visiting = false;
    router.on('navigate', (event) =>
        countVisit(
            event.detail.page.props.auth?.user?.id,
            event.detail.page.url,
        ),
    );
    router.on('start', (event) => {
        if (!event.detail.visit.prefetch) visiting = true;
    });
    router.on('finish', (event) => {
        if (!event.detail.visit.prefetch) visiting = false;
    });
    router.on('networkError', (event) => {
        // Без мережі про це вже каже OfflineBar, а сторінку дає збережена копія.
        if (!visiting || !navigator.onLine) {
            event.preventDefault();
            return;
        }
        toast.error(
            tr(
                'Немає зв’язку з GameCon. Перевірте інтернет і спробуйте ще раз.',
            ),
            { id: 'network-error' },
        );
    });
}

/** Поки вантажиться макет розділу — скелетон сторінки замість порожнього екрана. */
function BootSkeleton({ name }: { name: string }) {
    if (/^(auth\/|legal\/|welcome|error|wrapped|start\/)/.test(name)) {
        return null;
    }

    return (
        <div className="mx-auto max-w-[1240px] px-3 pt-[92px] sm:px-6">
            <SkeletonFrame
                shapes={shapesOf(variant(name, window.location.pathname))}
            />
        </div>
    );
}

/** Сторінки, які бачать гості (без входу). */
const PUBLIC_PAGES = new Set([
    'changelog',
    'profile/show',
    'profile/frozen',
    'games/index',
    'games/show',
    'communities/index',
    'communities/guest',
    // Турнір за посиланням /t/{id}: сітка й результати без реєстрації.
    'tournaments/show',
    // Медіакит стримера за посиланням для спонсорів.
    'media-kit/show',
    'status',
    'transparency',
    'app/index',
    'public/entity',
    'public/directory',
    // Розробникам: документація й плагіни відкриті гостям.
    'developers/index',
    'developers/oauth',
    'developers/plugins',
    'developers/plugin',
    'developers/sdk',
    'developers/ideas',
]);

void createInertiaApp({
    title: (title) => (title ? `${title} · ${appName}` : appName),
    layout: (name, page) => {
        switch (true) {
            // Довідка відкрита гостям: без входу — власна легка оболонка (components/help/help-shell).
            case name.startsWith('help/') &&
                !(page?.props as { auth?: { user?: unknown } } | undefined)
                    ?.auth?.user:
                return null;
            // Профілі й ігри відкриті гостям і пошуковикам — легка оболонка без макета сайту.
            case PUBLIC_PAGES.has(name) &&
                !(page?.props as { auth?: { user?: unknown } } | undefined)
                    ?.auth?.user:
                return PublicLayout;
            case name === 'welcome':
            case name === 'error':
            case name === 'wrapped':
            case name === 'parental/rest':
            case name === 'links/show':
            case name === 'start/mode':
            case name === 'start/phone':
            case name.startsWith('legal/'):
                return null;
            case name.startsWith('auth/'):
                return AuthLayout;
            case name.startsWith('admin/'):
                return AdminLayout;
            // «Музика» — у загальній оболонці сайту; вкладки розділу й завантаження — у MusicLayout.
            case name.startsWith('music/') &&
                name !== 'music/together' &&
                name !== 'music/index':
                return [SocialLayout, MusicLayout];
            case name.startsWith('settings/'):
                return [SocialLayout, SettingsLayout];
            default:
                return SocialLayout;
        }
    },
    strictMode: true,
    defaults: {
        // Довший кеш і швидший hover — перехід частіше з готових даних.
        prefetch: {
            cacheFor: CONTENT_CACHE,
            hoverDelay: 40,
        },
        visitOptions: (_href: string, options: VisitOptions) => ({
            viewTransition: shouldViewTransition(options),
        }),
    },
    withApp(app, { page }) {
        setThumbExt(page?.props?.thumbExt as string | undefined);
        const analytics =
            (page.props as { site?: { analytics?: string | null } }).site
                ?.analytics ?? null;
        // «Продовжити на цьому пристрої» — лише для входу й увімкненого «Кіно».
        const handoff = Boolean(
            (page.props as { auth?: { user?: unknown } }).auth?.user &&
            (page.props as { modules?: string[] }).modules?.includes('cinema'),
        );
        const authUser =
            (
                page.props as {
                    auth?: {
                        user?: {
                            username?: string;
                            data_saver?: boolean;
                            simple_ui?: boolean;
                            mode_look?: { motion: boolean } | null;
                        } | null;
                    };
                }
            ).auth?.user ?? null;

        return (
            <LazyMotion features={motionFeatures} strict>
                {/* Режим «Простий» (№280) — без анімацій, як за системним «менше руху». */}
                <MotionConfig
                    transition={SPRING_SMOOTH}
                    reducedMotion={
                        authUser?.simple_ui ||
                        authUser?.mode_look?.motion === false
                            ? 'always'
                            : 'user'
                    }
                >
                    <TooltipProvider delayDuration={0}>
                        <SplashDone
                            user={authUser}
                            dataSaver={authUser?.data_saver}
                        />
                        <SkipLink />
                        {/* Збій сторінки — картка з кнопкою оновлення; збій тостів чи банера — лише вони зникають. */}
                        <ErrorBoundary>
                            <Suspense
                                fallback={
                                    <BootSkeleton name={page.component} />
                                }
                            >
                                {app}
                            </Suspense>
                        </ErrorBoundary>
                        <ErrorBoundary fallback={null}>
                            <Toaster />
                            <OfflineBar />
                            <CookieConsent analytics={analytics} />
                            <HandoffCard enabled={handoff} />
                        </ErrorBoundary>
                    </TooltipProvider>
                </MotionConfig>
            </LazyMotion>
        );
    },
    // Тонка сапфірова смужка, лише якщо запит довший за 250 мс.
    progress: {
        color: '#00D2FF',
        delay: 250,
        showSpinner: false,
    },
});
