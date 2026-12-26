import { Link } from '@inertiajs/react';
import {
    BookOpen,
    LifeBuoy,
    LoaderCircle,
    MessageCircleQuestion,
    Send,
    Zap,
} from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

type Source = { title: string; url: string };
/** Дія режиму («Знайти паті», «Створити сім’ю»…) — кнопка під відповіддю. */
type Action = { label: string; href: string };
type Turn = {
    role: 'user' | 'assistant';
    content: string;
    sources?: Source[];
    actions?: Action[];
};

/** Рядок відповіді: посилання виду [Назва](/help/…) стають переходами, решта — текстом. */
function Rich({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
    const parts = text.split(/(\[[^\]]+\]\(\/[^)\s]+\))/g);

    return (
        <>
            {parts.map((part, i) => {
                const link = part.match(/^\[([^\]]+)\]\((\/[^)\s]+)\)$/);

                return link ? (
                    <Link
                        key={i}
                        href={link[2]}
                        onClick={onNavigate}
                        className="text-primary underline-offset-2 hover:underline"
                    >
                        {link[1]}
                    </Link>
                ) : (
                    <Fragment key={i}>{part.replace(/\*\*/g, '')}</Fragment>
                );
            })}
        </>
    );
}

/**
 * ШІ-помічник GameCon: питання словами — відповідь за довідкою й живими даними
 * («що нового в друзів?», «знайди паті в CS2 на вечір») з кнопками в потрібний розділ.
 * Гостям і без ключа ШІ — добірка статей на тему питання.
 * `initial` — питання з Ctrl+K: ставиться одразу; `compact` — вигляд у палітрі.
 */
export function SiteAssistant({
    initial,
    compact = false,
    onNavigate,
}: {
    initial?: string;
    compact?: boolean;
    onNavigate?: () => void;
} = {}) {
    const reduce = useReducedMotion();
    const [turns, setTurns] = useState<Turn[]>([]);
    const [question, setQuestion] = useState('');
    const [busy, setBusy] = useState(false);
    const asked = useRef(false);

    const ask = async (preset?: string) => {
        const text = (preset ?? question).trim();
        if (text.length < 2 || busy) return;
        const history = turns.map(({ role, content }) => ({ role, content }));
        setTurns((list) => [...list, { role: 'user', content: text }]);
        setQuestion('');
        setBusy(true);
        try {
            const res = await api<{
                answer: string;
                sources: Source[];
                actions?: Action[];
            }>('POST', '/help-assistant', { question: text, history });
            setTurns((list) => [
                ...list,
                {
                    role: 'assistant',
                    content: res.answer,
                    sources: res.sources,
                    actions: res.actions ?? [],
                },
            ]);
        } catch (e) {
            setTurns((list) => [
                ...list,
                {
                    role: 'assistant',
                    content:
                        e instanceof Error && e.message
                            ? e.message
                            : tr(
                                  'Не вдалося отримати відповідь. Спробуйте ще раз.',
                              ),
                },
            ]);
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        if (initial && !asked.current) {
            asked.current = true;
            void ask(initial);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initial]);

    return (
        <section
            className={compact ? 'p-3' : 'gc-solid mb-8 rounded-2xl p-4'}
            data-site-assistant
        >
            <div className="mb-3 flex items-center gap-2.5">
                <MessageCircleQuestion className="size-5 shrink-0 text-primary" />
                <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold text-white">
                        {tr('ШІ-помічник GameCon')}
                    </h2>
                    <p className="text-xs text-white/50">
                        {tr(
                            'Запитайте словами: як щось зробити, що нового в друзів, де знайти паті.',
                        )}
                    </p>
                </div>
            </div>

            <AnimatePresence initial={false}>
                {turns.map((turn, i) => (
                    <m.div
                        key={i}
                        initial={reduce ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={
                            turn.role === 'user'
                                ? 'mb-2 ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary/20 px-3.5 py-2 text-sm text-white'
                                : 'mb-3 max-w-[95%] text-sm leading-relaxed whitespace-pre-line text-white/85'
                        }
                    >
                        {turn.role === 'assistant' ? (
                            <Rich text={turn.content} onNavigate={onNavigate} />
                        ) : (
                            turn.content
                        )}
                        {turn.actions && turn.actions.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                                {turn.actions.map((a) => (
                                    <Link
                                        key={a.href}
                                        href={a.href}
                                        onClick={onNavigate}
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary/20 px-2.5 text-xs font-medium text-white hover:bg-primary/30"
                                    >
                                        {/support/.test(a.href) ? (
                                            <LifeBuoy className="size-3.5 text-primary" />
                                        ) : (
                                            <Zap className="size-3.5 text-primary" />
                                        )}
                                        {tr(a.label)}
                                    </Link>
                                ))}
                            </div>
                        )}
                        {turn.sources && turn.sources.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                                {turn.sources.map((s) => (
                                    <Link
                                        key={s.url}
                                        href={s.url}
                                        onClick={onNavigate}
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 text-xs text-white/75 hover:text-white"
                                    >
                                        <BookOpen className="size-3.5 text-primary" />
                                        {s.title}
                                    </Link>
                                ))}
                            </div>
                        )}
                    </m.div>
                ))}
            </AnimatePresence>
            {busy && (
                <p className="mb-3 flex items-center gap-2 text-sm text-white/50">
                    <LoaderCircle
                        className={reduce ? 'size-4' : 'size-4 animate-spin'}
                    />
                    {tr('Думаю…')}
                </p>
            )}

            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    void ask();
                }}
                className="flex gap-2"
            >
                <input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    maxLength={500}
                    placeholder={tr('Напр.: що нового в друзів?')}
                    aria-label={tr('Питання помічнику')}
                    className="input-glass h-11 min-w-0 flex-1 rounded-xl px-3.5 text-sm text-white placeholder:text-white/40"
                />
                <button
                    type="submit"
                    disabled={busy || question.trim().length < 2}
                    aria-label={tr('Запитати')}
                    className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-white transition disabled:opacity-40"
                >
                    <Send className="size-4" />
                </button>
            </form>
        </section>
    );
}
