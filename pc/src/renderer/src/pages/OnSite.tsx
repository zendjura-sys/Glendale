import { ExternalLink } from 'lucide-react';
import { PageHeader } from '@/components/kit';

const NAMES: Record<string, string> = {
    settings: 'Налаштування',
    tournaments: 'Турніри',
    cards: 'Картки',
    season: 'Сезон',
    level: 'Рівень',
    alerts: 'Стежити',
    invite: 'Запросити друзів',
    today: 'Мій день',
    listen: 'Слухати разом',
    support: 'Підтримка',
    help: 'Довідка',
    plus: 'Підписки',
    wrapped: 'Підсумки року',
    search: 'Пошук',
};

/** Сторінка, якої в програмі ще немає: кажемо про це прямо й відкриваємо її на сайті. */
export function OnSitePage({ path }: { path: string }) {
    const name = NAMES[path.split(/[/?]/)[1] ?? ''] ?? 'Ця сторінка';
    return (
        <div className="flex h-full flex-col">
            <PageHeader title={name} />
            <div data-no-skeleton className="grid min-h-0 flex-1 place-items-center p-8 text-center">
                <div className="max-w-md">
                    <p className="text-lg font-semibold">Поки що лише на сайті</p>
                    <p className="mt-2 text-sm text-white/70">У програмі для цього ще немає екрана. Відкриємо в браузері: акаунт і дані ті самі.</p>
                    <a
                        href={`https://gamecon.online${path}`}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-gc-action px-4 text-sm font-semibold text-white hover:brightness-110"
                    >
                        <ExternalLink size={16} /> Відкрити на сайті
                    </a>
                </div>
            </div>
        </div>
    );
}
