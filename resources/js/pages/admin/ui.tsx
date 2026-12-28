import { Head } from '@inertiajs/react';
import { ExternalLink, Moon, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '@/components/gc/admin';
import { tr } from '@/lib/i18n';

const THEMES = [
    { key: 'dark', label: () => tr('Темна тема'), icon: Moon },
    { key: 'light', label: () => tr('Світла тема'), icon: Sun },
] as const;

/** Адмінка → Зразок вигляду: ті самі живі компоненти сайту в обох темах поруч. */
export default function Ui() {
    return (
        <>
            <Head title={tr('Зразок вигляду — Адмін-панель')} />
            <PageHeader
                title={tr('Зразок вигляду')}
                description={tr(
                    'Справжні кнопки, поля, перемикачі й картки сайту в усіх станах. Біля кожного — як зветься в коді й коли його брати.',
                )}
            />
            <div className="grid gap-4 xl:grid-cols-2">
                {THEMES.map(({ key, label, icon: Icon }) => (
                    <section key={key} className="min-w-0">
                        <div className="mb-2 flex items-center gap-2 px-1">
                            <Icon className="size-4 text-(--gc-text-2)" />
                            <h2 className="flex-1 text-[15px] font-semibold text-(--gc-text)">
                                {label()}
                            </h2>
                            <a
                                href={`/admin/ui/${key}`}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={tr('Відкрити окремо: {name}', {
                                    name: label(),
                                })}
                                className="gc-solid-2 inline-flex size-11 items-center justify-center rounded-xl"
                            >
                                <ExternalLink className="size-4" />
                            </a>
                        </div>
                        <Sample src={`/admin/ui/${key}`} title={label()} />
                    </section>
                ))}
            </div>
        </>
    );
}

/** Рамка на висоту вмісту: гортається вся сторінка, а не два вікна окремо. */
function Sample({ src, title }: { src: string; title: string }) {
    const frame = useRef<HTMLIFrameElement>(null);
    const [height, setHeight] = useState(1200);
    const watch = useRef<ResizeObserver | null>(null);
    useEffect(() => () => watch.current?.disconnect(), []);

    return (
        <iframe
            ref={frame}
            src={src}
            title={title}
            style={{ height }}
            className="gc-solid block w-full rounded-2xl"
            onLoad={() => {
                const page = frame.current?.contentDocument;
                if (!page) return;
                watch.current?.disconnect();
                watch.current = new ResizeObserver(() => {
                    const main = page.querySelector('main');
                    if (main) setHeight(Math.ceil(main.scrollHeight));
                });
                watch.current.observe(page.body);
            }}
        />
    );
}
