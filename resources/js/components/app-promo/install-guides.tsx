import type { ReactNode } from 'react';
import type { StoreKey } from '@/components/app-promo/store-buttons';
import { tr } from '@/lib/i18n';

/** Файл, завантажений в адмінці: розмір і SHA-256 для перевірки. */
export type DownloadFile = {
    name: string;
    size: number;
    sha256: string;
    version: string | null;
};

type Guide = {
    key: StoreKey;
    steps: () => ReactNode[];
    note?: () => string;
};

/** Команда в терміналі — моноширинним шрифтом, щоб легко скопіювати. */
function Cmd({ children }: { children: string }) {
    return (
        <code className="mt-1.5 block overflow-x-auto rounded-xl bg-[#05080f] px-3 py-2 font-mono text-[13px] whitespace-pre text-sky-200">
            {children}
        </code>
    );
}

const GUIDES: Guide[] = [
    {
        key: 'apk',
        steps: () => [
            tr('Завантажте файл APK і дочекайтеся кінця.'),
            tr(
                'Відкрийте файл у сповіщенні про завантаження або в застосунку «Файли» → «Завантаження».',
            ),
            tr(
                'Якщо телефон попросить, дозвольте встановлення з цього джерела: «Налаштування» → «Безпека» → «Встановлення невідомих застосунків» → оберіть браузер чи «Файли» → «Дозволити».',
            ),
            tr('Натисніть «Встановити», а потім «Відкрити».'),
            tr('Увійдіть у свій акаунт GameCon — той самий, що й на сайті.'),
        ],
        note: () =>
            tr(
                'Нові версії встановлюються поверх старої так само — дані й вхід зберігаються. Якщо Google Play Protect попередить, натисніть «Усе одно встановити»: файл з офіційного сайту.',
            ),
    },
    {
        key: 'windows',
        steps: () => [
            tr('Завантажте інсталятор.'),
            tr('Відкрийте завантажений файл (зазвичай у теці «Завантаження»).'),
            tr(
                'Якщо з’явиться вікно SmartScreen «Windows захистив ваш ПК», натисніть «Докладніше» → «Однаково запустити».',
            ),
            tr(
                'Дозвольте внесення змін (контроль облікових записів) і пройдіть кроки майстра встановлення.',
            ),
            tr(
                'Запустіть GameCon з меню «Пуск» або з ярлика на робочому столі й увійдіть у свій акаунт.',
            ),
        ],
        note: () =>
            tr(
                'Потрібна Windows 10 або 11 (64-біт). Видалення — «Параметри» → «Програми» → GameCon → «Видалити».',
            ),
    },
    {
        key: 'macos',
        steps: () => [
            tr('Завантажте файл .dmg і відкрийте його.'),
            tr(
                'У вікні, що відкрилося, перетягніть значок GameCon у теку «Програми» (Applications).',
            ),
            tr('Відкрийте «Програми» й запустіть GameCon.'),
            tr(
                'Якщо macOS напише, що не може перевірити розробника: «Системні параметри» → «Конфіденційність і безпека» → внизу «Усе одно відкрити» → «Відкрити». Або клацніть значок із затиснутою Control → «Відкрити».',
            ),
            tr(
                'Після встановлення образ диска можна вилучити (значок у Finder → «Вилучити»).',
            ),
        ],
        note: () =>
            tr(
                'Потрібен Mac з Apple Silicon (M1 і новіший). Нова версія — так само перетягніть значок у «Програми» із заміною.',
            ),
    },
    {
        key: 'linux',
        steps: () => [
            tr('Завантажте файл.'),
            <>
                {tr(
                    'Пакет .deb (Ubuntu, Debian, Mint): двічі клацніть файл і натисніть «Встановити» в «Центрі програм» — або в терміналі:',
                )}
                <Cmd>{'sudo apt install ./gamecon*.deb'}</Cmd>
            </>,
            <>
                {tr(
                    'Файл .AppImage (будь-який дистрибутив): зробіть його виконуваним і запустіть:',
                )}
                <Cmd>{'chmod +x GameCon*.AppImage\n./GameCon*.AppImage'}</Cmd>
            </>,
            tr(
                'Якщо AppImage не запускається на Ubuntu 22.04 і новіше, встановіть бібліотеку FUSE: sudo apt install libfuse2.',
            ),
            tr('Знайдіть GameCon у меню програм і увійдіть у свій акаунт.'),
        ],
        note: () =>
            tr(
                'Оновлення .deb — так само встановіть новий файл поверх старого; видалення — sudo apt remove gamecon.',
            ),
    },
];

/** Кроки встановлення для файлу; для магазинів їх немає — магазин усе робить сам. */
export function hasGuide(key: StoreKey): boolean {
    return GUIDES.some((g) => g.key === key);
}

export function InstallSteps({
    store,
    file,
}: {
    store: StoreKey;
    file?: DownloadFile;
}) {
    const guide = GUIDES.find((g) => g.key === store);
    if (!guide) return null;

    return (
        <>
            <Steps steps={guide.steps()} />
            {guide.note && (
                <p className="mt-4 rounded-xl bg-[var(--gc-l2)] px-4 py-3 text-sm leading-relaxed text-[var(--gc-text-2)]">
                    {guide.note()}
                </p>
            )}
            {file?.sha256 && (
                <details className="mt-3 text-sm text-[var(--gc-text-2)]">
                    <summary className="flex min-h-11 cursor-pointer items-center">
                        {tr('Перевірити, що файл справжній')}
                    </summary>
                    <p>
                        {tr(
                            'Контрольна сума SHA-256 — звірте, щоб переконатися, що файл не підмінено:',
                        )}
                        <span className="mt-1 block font-mono text-xs break-all text-[var(--gc-text)] select-all">
                            {file.sha256}
                        </span>
                    </p>
                </details>
            )}
        </>
    );
}

/** Нумеровані кроки: порядок тут важливий. */
export function Steps({ steps }: { steps: ReactNode[] }) {
    return (
        <ol className="space-y-3">
            {steps.map((step, i) => (
                <li
                    key={i}
                    className="flex gap-3 text-[15px] leading-relaxed text-[var(--gc-text)]"
                >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground tabular-nums">
                        {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 pt-0.5">{step}</span>
                </li>
            ))}
        </ol>
    );
}
