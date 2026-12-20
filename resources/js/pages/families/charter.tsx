import { formatText } from '@/components/gc/inline-format';
import { router, useForm } from '@inertiajs/react';
import {
    CircleCheck,
    ClipboardCheck,
    History,
    Plus,
    RotateCcw,
    Scale,
    Trash2,
} from 'lucide-react';
import { FamilyShell } from '@/components/families/family-shell';
import { FamilyAiHelper } from '@/components/families/ai-helper';
import {
    Empty,
    Panel,
    btnGhost,
    btnPrimary,
    textareaClass,
} from '@/components/families/ui';
import { inputClass } from '@/components/servers/server-form';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { FamilyShellProps } from '@/types';

type QuizItem = { q: string; options: string[]; correct: number };

type Props = FamilyShellProps & {
    text: string | null;
    quiz: { q: string; options: string[] }[];
    pass: number;
    edit: { text: string; quiz: QuizItem[]; pass: number } | null;
    versions?: CharterVersion[];
    version?: {
        id: number;
        text: string;
        author: string | null;
        at: string | null;
    } | null;
};

type CharterVersion = {
    id: number;
    author: string | null;
    at: string | null;
    chars: number;
    note: string | null;
    current: boolean;
};

/** Статут сім’ї: текст для всіх і тест, який кандидат проходить перед заявкою. */
export default function FamilyCharter(props: Props) {
    const { text, quiz, pass, edit } = props;

    return (
        <FamilyShell {...props} title={tr('Статут')}>
            <Panel title={tr('Статут сім’ї')} icon={Scale}>
                {text ? (
                    <div
                        className="text-sm leading-relaxed whitespace-pre-line text-white/85"
                        data-charter-text
                    >
                        {formatText(text)}
                    </div>
                ) : (
                    <Empty
                        icon={Scale}
                        text={tr('Лідер ще не написав статут')}
                    />
                )}
                {quiz.length > 0 && (
                    <p className="mt-4 flex items-center gap-2 text-xs text-white/50">
                        <ClipboardCheck className="size-4 text-primary" />
                        {tr(
                            'Перед заявкою кандидат проходить тест за статутом: {n} питань, потрібно {pass}% правильних.',
                            { n: quiz.length, pass },
                        )}
                    </p>
                )}
            </Panel>
            {edit && <CharterEditor initial={edit} slug={props.family.slug} />}
            {edit && (props.versions ?? []).length > 0 && (
                <CharterHistory
                    slug={props.family.slug}
                    versions={props.versions ?? []}
                    open={props.version ?? null}
                    current={text ?? ''}
                />
            )}
        </FamilyShell>
    );
}

function CharterEditor({
    initial,
    slug,
}: {
    initial: { text: string; quiz: QuizItem[]; pass: number };
    slug: string;
}) {
    const form = useForm<{ text: string; quiz: QuizItem[]; pass: number }>(
        initial,
    );
    const setItem = (i: number, patch: Partial<QuizItem>) =>
        form.setData(
            'quiz',
            form.data.quiz.map((item, n) =>
                n === i ? { ...item, ...patch } : item,
            ),
        );

    return (
        <Panel title={tr('Редагувати статут і тест')} icon={ClipboardCheck}>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    form.put(`/f/${slug}/settings/charter`, {
                        preserveScroll: true,
                    });
                }}
                className="space-y-4"
                data-charter-editor
            >
                <FamilyAiHelper<{ text: string; quiz: QuizItem[] }>
                    url={`/f/${slug}/ai/charter`}
                    field="brief"
                    multiline
                    label={tr('Статут від помічника')}
                    placeholder={tr(
                        'Що важливо: дисципліна, звіти, вступ, поведінка в RP… Помічник врахує опис сім’ї, ранги й типи звітів.',
                    )}
                    button={tr('Написати')}
                    onResult={(r) => {
                        form.setData('text', r.text);
                        if (r.quiz.length > 0) form.setData('quiz', r.quiz);
                    }}
                />
                <textarea
                    value={form.data.text}
                    onChange={(e) => form.setData('text', e.target.value)}
                    rows={8}
                    placeholder={tr(
                        'Правила сім’ї: поведінка, звіти, склад, покарання…',
                    )}
                    className={textareaClass}
                    aria-label={tr('Текст статуту')}
                />
                <div className="space-y-3" data-charter-quiz>
                    <p className="text-sm font-semibold text-white">
                        {tr('Тест при вступі')}
                    </p>
                    {form.data.quiz.map((item, i) => (
                        <div
                            key={i}
                            className="gc-solid-2 space-y-2 rounded-xl p-3"
                        >
                            <div className="flex gap-2">
                                <input
                                    value={item.q}
                                    onChange={(e) =>
                                        setItem(i, { q: e.target.value })
                                    }
                                    placeholder={tr('Питання')}
                                    className={inputClass}
                                    maxLength={200}
                                />
                                <button
                                    type="button"
                                    aria-label={tr('Прибрати питання')}
                                    onClick={() =>
                                        form.setData(
                                            'quiz',
                                            form.data.quiz.filter(
                                                (_, n) => n !== i,
                                            ),
                                        )
                                    }
                                    className={btnGhost}
                                >
                                    <Trash2 className="size-4" />
                                </button>
                            </div>
                            {item.options.map((option, o) => (
                                <label
                                    key={o}
                                    className="flex items-center gap-2"
                                >
                                    <button
                                        type="button"
                                        role="radio"
                                        aria-checked={item.correct === o}
                                        aria-label={tr('Правильна відповідь')}
                                        onClick={() =>
                                            setItem(i, { correct: o })
                                        }
                                        className={cn(
                                            'flex size-8 shrink-0 items-center justify-center rounded-lg transition',
                                            item.correct === o
                                                ? 'bg-emerald-500/20 text-emerald-300'
                                                : 'bg-white/[0.05] text-white/30 hover:text-white/60',
                                        )}
                                    >
                                        <CircleCheck className="size-4" />
                                    </button>
                                    <input
                                        value={option}
                                        onChange={(e) =>
                                            setItem(i, {
                                                options: item.options.map(
                                                    (v, n) =>
                                                        n === o
                                                            ? e.target.value
                                                            : v,
                                                ),
                                            })
                                        }
                                        placeholder={tr('Варіант {n}', {
                                            n: o + 1,
                                        })}
                                        className={inputClass}
                                        maxLength={120}
                                    />
                                </label>
                            ))}
                            {item.options.length < 4 && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setItem(i, {
                                            options: [...item.options, ''],
                                        })
                                    }
                                    className="text-xs font-medium text-primary"
                                >
                                    {tr('+ варіант')}
                                </button>
                            )}
                        </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-3">
                        {form.data.quiz.length < 10 && (
                            <button
                                type="button"
                                onClick={() =>
                                    form.setData('quiz', [
                                        ...form.data.quiz,
                                        {
                                            q: '',
                                            options: ['', ''],
                                            correct: 0,
                                        },
                                    ])
                                }
                                className={btnGhost}
                            >
                                <Plus className="size-4" />
                                {tr('Додати питання')}
                            </button>
                        )}
                        <label className="flex items-center gap-2 text-sm text-white/70">
                            {tr('Прохідний бал')}
                            <select
                                value={form.data.pass}
                                onChange={(e) =>
                                    form.setData('pass', Number(e.target.value))
                                }
                                className="input-glass h-10 rounded-xl px-2 text-sm text-white"
                            >
                                {[50, 60, 70, 80, 90, 100].map((n) => (
                                    <option key={n} value={n}>
                                        {n}%
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                    {Object.values(form.errors)[0] && (
                        <p className="text-sm text-red-400">
                            {Object.values(form.errors)[0]}
                        </p>
                    )}
                </div>
                <button
                    type="submit"
                    disabled={form.processing}
                    className={btnPrimary}
                >
                    {tr('Зберегти статут')}
                </button>
            </form>
        </Panel>
    );
}

/**
 * Історія версій статуту: хто й коли змінив, різниця з чинним текстом і відкат.
 * Відкат сам стає новою версією, тож нічого не губиться.
 */
function CharterHistory({
    slug,
    versions,
    open,
    current,
}: {
    slug: string;
    versions: CharterVersion[];
    open: Props['version'];
    current: string;
}) {
    const show = (id: number | null) =>
        router.get(`/f/${slug}/charter`, id ? { version: id } : {}, {
            preserveScroll: true,
            preserveState: true,
            only: ['version'],
        });

    return (
        <Panel title={tr('Історія версій')} icon={History}>
            <ul className="space-y-1.5" data-charter-versions>
                {versions.map((v) => (
                    <li
                        key={v.id}
                        className={cn(
                            'flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-sm',
                            open?.id === v.id
                                ? 'bg-primary/15'
                                : 'bg-white/[0.03]',
                        )}
                    >
                        <span className="min-w-0 flex-1 text-white/80">
                            {v.author ?? tr('Без автора')}
                            <span className="text-white/40">
                                {' · '}
                                {v.at ? timeAgo(v.at) : ''}
                                {' · '}
                                {tr('{n} знаків', { n: v.chars })}
                            </span>
                            {v.note && (
                                <span className="block text-xs text-white/40">
                                    {tr(v.note)}
                                </span>
                            )}
                        </span>
                        {v.current ? (
                            <span className="text-xs font-semibold text-emerald-300">
                                {tr('Чинна')}
                            </span>
                        ) : (
                            <button
                                type="button"
                                onClick={() =>
                                    show(open?.id === v.id ? null : v.id)
                                }
                                className="text-xs font-semibold text-primary"
                            >
                                {open?.id === v.id
                                    ? tr('Сховати')
                                    : tr('Порівняти')}
                            </button>
                        )}
                    </li>
                ))}
            </ul>
            {open && (
                <div className="mt-4 space-y-3" data-charter-diff>
                    <p className="text-xs text-white/50">
                        {tr(
                            'Червоне — є у версії, але немає в чинному статуті; зелене — додано після неї.',
                        )}
                    </p>
                    <div className="gc-solid-2 max-h-96 overflow-auto rounded-xl p-3 font-mono text-xs leading-relaxed">
                        {lineDiff(open.text, current).map((line, i) => (
                            <div
                                key={i}
                                className={cn(
                                    'whitespace-pre-wrap',
                                    line.kind === 'del' &&
                                        'bg-red-500/10 text-red-300',
                                    line.kind === 'add' &&
                                        'bg-emerald-500/10 text-emerald-300',
                                    line.kind === 'same' && 'text-white/55',
                                )}
                            >
                                {line.kind === 'del'
                                    ? '− '
                                    : line.kind === 'add'
                                      ? '+ '
                                      : '  '}
                                {line.text || ' '}
                            </div>
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            if (
                                !confirm(
                                    tr(
                                        'Повернути статут до цієї версії? Чинний текст лишиться в історії.',
                                    ),
                                )
                            )
                                return;
                            router.post(
                                `/f/${slug}/settings/charter/versions/${open.id}/restore`,
                                {},
                                { preserveScroll: true },
                            );
                        }}
                        className={btnGhost}
                    >
                        <RotateCcw className="size-4" />
                        {tr('Відновити цю версію')}
                    </button>
                </div>
            )}
        </Panel>
    );
}

/** Порядкова різниця двох текстів (найдовша спільна підпослідовність рядків). */
function lineDiff(
    before: string,
    after: string,
): { kind: 'same' | 'add' | 'del'; text: string }[] {
    const a = before.split('\n');
    const b = after.split('\n');
    const n = a.length;
    const m = b.length;
    const lcs: number[][] = Array.from({ length: n + 1 }, () =>
        Array.from({ length: m + 1 }, () => 0),
    );
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            lcs[i][j] =
                a[i] === b[j]
                    ? lcs[i + 1][j + 1] + 1
                    : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
        }
    }
    const out: { kind: 'same' | 'add' | 'del'; text: string }[] = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (a[i] === b[j]) {
            out.push({ kind: 'same', text: a[i] });
            i++;
            j++;
        } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
            out.push({ kind: 'del', text: a[i++] });
        } else {
            out.push({ kind: 'add', text: b[j++] });
        }
    }
    while (i < n) out.push({ kind: 'del', text: a[i++] });
    while (j < m) out.push({ kind: 'add', text: b[j++] });

    return out;
}
