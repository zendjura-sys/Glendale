import { router, useForm } from '@inertiajs/react';
import { ChevronsUp, Clock, ListChecks, Pencil, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { FamilyShell } from '@/components/families/family-shell';
import {
    PromotionNeeds,
    examAgain,
    needLabel,
} from '@/components/families/promotion-card';
import type {
    MyExam,
    MyPromotion,
    PromotionNeed,
} from '@/components/families/promotion-card';
import { QuizEditor } from '@/components/families/quiz-editor';
import type { QuizItem } from '@/components/families/quiz-editor';
import {
    Empty,
    Modal,
    Panel,
    RankBadge,
    btnGhost,
    btnPrimary,
} from '@/components/families/ui';
import { UserAvatar } from '@/components/gc/user-avatar';
import { Toggle, selectClass } from '@/components/gc/admin';
import { inputClass } from '@/components/servers/server-form';
import { api } from '@/lib/api';
import { plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { FamilyShellProps, MemberCard } from '@/types';

type Ready = {
    member: MemberCard;
    to_rank: number;
    to_title: string;
    away: boolean;
    needs: PromotionNeed[];
    exam_result: string | null;
};

type Rule = {
    rank: number;
    title: string;
    on: boolean;
    days: number;
    reports: number;
    shifts: number;
    exam: { questions: QuizItem[]; pass: number; pause_hours: number };
};

type Props = FamilyShellProps & {
    mine: MyPromotion | null;
    ready: Ready[] | null;
    rules: Rule[] | null;
};

/** Підвищення: мій поступ, екзамен на ранг, а лідеру — хто готовий і які умови. */
export default function FamilyPromotions(props: Props) {
    const { mine, ready, rules, family } = props;
    const url = `/f/${family.slug}/promotions`;

    return (
        <FamilyShell {...props} title={tr('Підвищення')}>
            {ready && <ReadyList rows={ready} url={url} />}
            <Panel title={tr('Мій наступний ранг')} icon={ChevronsUp}>
                {mine ? (
                    <div className="max-w-xl space-y-4" data-promotion-mine>
                        <p className="text-base font-semibold text-white">
                            {tr('Шлях до рангу «{rank}»', { rank: mine.title })}
                        </p>
                        <PromotionNeeds data={mine} />
                        {mine.ready && (
                            <p className="text-sm text-white/60">
                                {tr(
                                    'Усі умови виконано. Рішення — за лідером.',
                                )}
                            </p>
                        )}
                        {mine.exam && !mine.exam.passed && (
                            <Exam exam={mine.exam} url={`${url}/exam`} />
                        )}
                    </div>
                ) : (
                    <Empty
                        icon={ChevronsUp}
                        text={tr('Для вашого наступного рангу умов не задано')}
                    />
                )}
            </Panel>
            {rules && rules.length > 0 && <Rules rules={rules} url={url} />}
        </FamilyShell>
    );
}

function ReadyList({ rows, url }: { rows: Ready[]; url: string }) {
    const [busy, setBusy] = useState<number | null>(null);
    const decide = (row: Ready, action: 'promote' | 'later') => {
        setBusy(row.member.id);
        router.post(
            `${url}/${row.member.id}`,
            { action, rank: row.to_rank },
            {
                preserveScroll: true,
                onError: (e) =>
                    toast.error(Object.values(e)[0] ?? tr('Не вдалося')),
                onFinish: () => setBusy(null),
            },
        );
    };

    return (
        <Panel title={tr('Готові до підвищення')} icon={UserCheck}>
            {rows.length === 0 ? (
                <Empty
                    icon={UserCheck}
                    text={tr('Поки ніхто не виконав умови')}
                />
            ) : (
                <ul className="space-y-2" data-promotion-ready>
                    {rows.map((row) => (
                        <li
                            key={row.member.id}
                            className="gc-solid-2 flex flex-wrap items-center gap-3 rounded-xl p-3"
                        >
                            <UserAvatar
                                user={{
                                    name: row.member.nickname,
                                    avatar_url: row.member.avatar_url,
                                }}
                                size="md"
                            />
                            <div className="min-w-0 flex-1 basis-48">
                                <p className="truncate text-sm font-semibold text-white">
                                    {row.member.display}
                                </p>
                                <p className="flex flex-wrap items-center gap-1.5 text-xs text-white/55">
                                    <RankBadge
                                        rank={row.member.rank}
                                        title={row.member.rank_title}
                                    />
                                    <span aria-hidden>→</span>
                                    <span className="font-medium text-white/85">
                                        {row.to_title}
                                    </span>
                                    {row.away && (
                                        <span className="text-amber-300">
                                            {tr('у відпустці')}
                                        </span>
                                    )}
                                </p>
                                <p className="mt-1 text-xs text-white/45">
                                    {[
                                        ...row.needs.map(
                                            (n) =>
                                                `${needLabel(n.key)}: ${n.need}`,
                                        ),
                                        row.exam_result &&
                                            `${tr('Екзамен')}: ${row.exam_result}`,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </p>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() => decide(row, 'later')}
                                    className={btnGhost}
                                >
                                    <Clock className="size-4" />
                                    {tr('Пізніше')}
                                </button>
                                <button
                                    type="button"
                                    disabled={busy !== null}
                                    onClick={() => decide(row, 'promote')}
                                    className={btnPrimary}
                                >
                                    <ChevronsUp className="size-4" />
                                    {tr('Підвищити')}
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </Panel>
    );
}

function Exam({ exam, url }: { exam: MyExam; url: string }) {
    const [questions, setQuestions] = useState(exam.attempt);
    const [answers, setAnswers] = useState<(number | null)[]>([]);
    const [busy, setBusy] = useState(false);
    const fail = (e: unknown) =>
        toast.error(
            e instanceof Error && e.message ? e.message : tr('Не вдалося'),
        );

    const start = () => {
        setBusy(true);
        api<{ questions: { q: string; options: string[] }[] }>('POST', url)
            .then((r) => {
                setAnswers([]);
                setQuestions(r.questions);
            })
            .catch(fail)
            .finally(() => setBusy(false));
    };
    const finish = () => {
        setBusy(true);
        api<{ passed: boolean; score: number; total: number }>('PUT', url, {
            answers: questions?.map((_, i) => answers[i] ?? null),
        })
            .then((r) => {
                const result = tr('{score} з {total}', {
                    score: r.score,
                    total: r.total,
                });
                if (r.passed)
                    toast.success(tr('Складено: {result}', { result }));
                else toast.error(tr('Не складено: {result}', { result }));
                setQuestions(null);
                router.reload();
            })
            .catch(fail)
            .finally(() => setBusy(false));
    };

    if (!questions)
        return exam.again_at ? (
            <p className="text-sm text-white/60">
                {tr('Минулого разу: {result}.', { result: exam.result ?? '' })}{' '}
                {examAgain(exam.again_at)}
            </p>
        ) : (
            <div className="gc-solid-2 flex flex-wrap items-center gap-3 rounded-xl p-3">
                <p className="min-w-0 flex-1 basis-56 text-sm text-white/70">
                    {tr(
                        '{n}, потрібно {pass}% правильних. Після невдалої спроби — пауза {hours} год.',
                        {
                            n: `${exam.questions} ${plural(exam.questions, ['питання', 'питання', 'питань'])}`,
                            pass: exam.pass ?? 0,
                            hours: exam.pause_hours ?? 0,
                        },
                    )}
                </p>
                <button
                    type="button"
                    onClick={start}
                    disabled={busy}
                    className={btnPrimary}
                >
                    {tr('Почати екзамен')}
                </button>
            </div>
        );

    const missing = questions.filter((_, i) => answers[i] == null).length;
    return (
        <div className="space-y-4" data-rank-exam>
            {questions.map((item, i) => (
                <fieldset key={i} className="gc-solid-2 rounded-xl p-3">
                    <legend className="float-left mb-2 w-full text-sm font-medium text-white">
                        {i + 1}. {item.q}
                    </legend>
                    <div className="clear-both space-y-1">
                        {item.options.map((option, o) => (
                            <label
                                key={o}
                                className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm text-white/80 hover:bg-[var(--gc-l3)]"
                            >
                                <input
                                    type="radio"
                                    name={`exam-${i}`}
                                    checked={answers[i] === o}
                                    onChange={() => {
                                        const next = [...answers];
                                        next[i] = o;
                                        setAnswers(next);
                                    }}
                                    className="accent-gc-indigo"
                                />
                                {option}
                            </label>
                        ))}
                    </div>
                </fieldset>
            ))}
            <button
                type="button"
                onClick={finish}
                disabled={busy || missing > 0}
                className={btnPrimary}
            >
                {missing > 0
                    ? tr('Ще без відповіді: {n}', { n: missing })
                    : tr('Здати')}
            </button>
        </div>
    );
}

function Rules({ rules, url }: { rules: Rule[]; url: string }) {
    const [editing, setEditing] = useState<Rule | null>(null);

    return (
        <Panel title={tr('Умови до рангів')} icon={ListChecks}>
            <p className="mb-3 max-w-prose text-sm text-white/55">
                {tr(
                    'Хто виконає умови — з’явиться у списку готових. Само нікого не підвищує.',
                )}
            </p>
            <ul className="space-y-1.5" data-promotion-rules>
                {rules.map((r) => (
                    <li
                        key={r.rank}
                        className="gc-solid-2 flex items-center gap-3 rounded-xl py-2 pr-2 pl-3"
                    >
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-white">
                                {r.rank}. {r.title}
                            </p>
                            <p className="text-xs text-white/50">
                                {r.on
                                    ? [
                                          ...(
                                              [
                                                  'days',
                                                  'reports',
                                                  'shifts',
                                              ] as const
                                          )
                                              .filter((k) => r[k] > 0)
                                              .map(
                                                  (k) =>
                                                      `${needLabel(k)}: ${r[k]}`,
                                              ),
                                          r.exam.questions.length > 0 &&
                                              `${tr('Екзамен')}: ${r.exam.pass}%`,
                                      ]
                                          .filter(Boolean)
                                          .join(' · ') ||
                                      tr('Лише без діючих покарань')
                                    : tr('Умов немає')}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setEditing(r)}
                            className={btnGhost}
                            aria-label={tr('Умови до рангу «{rank}»', {
                                rank: r.title,
                            })}
                        >
                            <Pencil className="size-4" />
                        </button>
                    </li>
                ))}
            </ul>
            {editing && (
                <RuleDialog
                    key={editing.rank}
                    rule={editing}
                    url={`${url}/rules/${editing.rank}`}
                    onClose={() => setEditing(null)}
                />
            )}
        </Panel>
    );
}

function RuleDialog({
    rule,
    url,
    onClose,
}: {
    rule: Rule;
    url: string;
    onClose: () => void;
}) {
    const form = useForm({
        on: rule.on,
        days: rule.days,
        reports: rule.reports,
        shifts: rule.shifts,
        exam: rule.exam,
    });
    const setExam = (patch: Partial<Rule['exam']>) =>
        form.setData('exam', { ...form.data.exam, ...patch });

    return (
        <Modal
            open
            wide
            onClose={onClose}
            title={tr('Умови до рангу «{rank}»', { rank: rule.title })}
            description={tr(
                'Рахуємо від дня, коли людина отримала нинішній ранг. Відпустка цей відлік не збиває.',
            )}
            footer={
                <button
                    type="button"
                    disabled={form.processing}
                    onClick={() =>
                        form.put(url, {
                            preserveScroll: true,
                            onSuccess: onClose,
                        })
                    }
                    className={btnPrimary}
                >
                    {tr('Зберегти')}
                </button>
            }
        >
            <div className="flex items-center justify-between gap-3">
                <span className="text-sm">
                    {tr('Показувати, хто готовий до цього рангу')}
                </span>
                <Toggle
                    checked={form.data.on}
                    onChange={(v) => form.setData('on', v)}
                    label={tr('Показувати, хто готовий до цього рангу')}
                />
            </div>
            {form.data.on && (
                <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        {(['days', 'reports', 'shifts'] as const).map((k) => (
                            <label key={k} className="space-y-1.5 text-sm">
                                <span className="text-white/60">
                                    {needLabel(k)}
                                </span>
                                <input
                                    type="number"
                                    min={0}
                                    value={form.data[k]}
                                    onChange={(e) =>
                                        form.setData(k, Number(e.target.value))
                                    }
                                    className={inputClass}
                                />
                            </label>
                        ))}
                    </div>
                    <div className="space-y-3">
                        <p className="text-sm font-semibold">
                            {tr('Екзамен')}{' '}
                            <span className="font-normal text-white/50">
                                {tr('за бажанням, від 3 до 20 питань')}
                            </span>
                        </p>
                        <QuizEditor
                            items={form.data.exam.questions}
                            max={20}
                            onChange={(questions) => setExam({ questions })}
                        >
                            <label className="flex items-center gap-2 text-sm text-white/70">
                                {tr('Прохідний бал')}
                                <select
                                    value={form.data.exam.pass}
                                    onChange={(e) =>
                                        setExam({
                                            pass: Number(e.target.value),
                                        })
                                    }
                                    className={selectClass}
                                >
                                    {[50, 60, 70, 80, 90, 100].map((n) => (
                                        <option key={n} value={n}>
                                            {n}%
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="flex items-center gap-2 text-sm text-white/70">
                                {tr('Пауза після невдачі, год')}
                                <select
                                    value={form.data.exam.pause_hours}
                                    onChange={(e) =>
                                        setExam({
                                            pause_hours: Number(e.target.value),
                                        })
                                    }
                                    className={selectClass}
                                >
                                    {[1, 6, 12, 24, 48, 72, 168].map((n) => (
                                        <option key={n} value={n}>
                                            {n}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        </QuizEditor>
                    </div>
                </>
            )}
            {Object.values(form.errors)[0] && (
                <p className="text-sm text-red-400" role="alert">
                    {Object.values(form.errors)[0]}
                </p>
            )}
        </Modal>
    );
}
