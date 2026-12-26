import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    Clock3,
    Lock,
    ShieldCheck,
    UserPlus,
    Users,
} from 'lucide-react';
import { DonationJarCard } from '@/components/gc/donation-jar';
import type { DonationJar } from '@/components/gc/donation-jar';
import { FamilyLogo } from '@/components/families/family-logo';
import {
    btnGhost,
    btnPrimary,
    RankBadge,
    textareaClass,
} from '@/components/families/ui';
import { JoinGuide } from '@/components/leader/join-guide';
import { EmptyState } from '@/components/gc/widget';
import { UserAvatar } from '@/components/gc/user-avatar';
import { ServerIcon } from '@/components/servers/server-icon';
import { DeclinedNote } from '@/components/gc/decline-dialog';
import type { Declined } from '@/components/gc/decline-dialog';
import { Field, inputClass } from '@/components/servers/server-form';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { FamilyCard, MemberCard } from '@/types';
import { tr } from '@/lib/i18n';

type Props = {
    family: Omit<FamilyCard, 'members_count'> & {
        members_count: number | null;
        description: string | null;
        created_at: string;
    };
    leaders: MemberCard[];
    application: {
        status: 'pending' | 'active' | 'left' | 'kicked' | 'declined';
        display: string;
        left_at: string | null;
        decline?: Declined | null;
    } | null;
    /** Закрита сім’я: лише назва, сервер і стан набору. */
    minimal: boolean;
    /** Анкета сім’ї: питання, на які відповідає кандидат. */
    questions?: { id: string; text: string; required: boolean }[];
    /** Статут і тест за ним (без правильних відповідей). */
    charter?: {
        has_text: boolean;
        quiz: { q: string; options: string[] }[];
        pass: number;
    };
    /** Банка Monobank сім’ї (відкладений проп). */
    donation?: DonationJar | null;
};

export default function FamilyPublic({
    family,
    leaders,
    application,
    minimal,
    donation,
    questions = [],
    charter,
}: Props) {
    const quiz = charter?.quiz ?? [];
    const form = useForm({
        rp_nickname: '',
        static_id: '',
        note: '',
        answers: {} as Record<string, string>,
        quiz: [] as (number | null)[],
    });
    const errors = form.errors as Record<string, string>;
    const unanswered =
        questions.some(
            (q) => q.required && !(form.data.answers[q.id] ?? '').trim(),
        ) || quiz.some((_, i) => form.data.quiz[i] == null);
    const pending = application?.status === 'pending';
    const working = family.status === 'active' || family.status === 'verified';
    const canApply =
        working &&
        family.is_recruiting &&
        !pending &&
        application?.status !== 'kicked';

    return (
        <>
            <Head title={`[${family.tag}] ${family.name}`} />
            <div className="mx-auto max-w-4xl space-y-4">
                <Link
                    href="/families"
                    className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-white"
                >
                    <ArrowLeft className="size-4" /> {tr('До сімей')}
                </Link>
                <section className="gc-solid relative overflow-hidden rounded-2xl">
                    <div className="h-40 sm:h-52">
                        {family.cover_url ? (
                            <img
                                loading="lazy"
                                decoding="async"
                                src={thumb(family.cover_url, 1280)}
                                alt=""
                                className="size-full object-cover"
                            />
                        ) : (
                            <div className="size-full bg-[radial-gradient(120%_120%_at_0%_0%,#38bdf855,transparent_55%),radial-gradient(120%_120%_at_100%_0%,#2f7bff66,transparent_60%),linear-gradient(135deg,#0b0f1d,#141a33)]" />
                        )}
                    </div>
                    <div className="relative flex flex-wrap items-start gap-4 px-5 pb-5 sm:px-7">
                        <FamilyLogo
                            family={family}
                            size="xl"
                            className="gc-art-landing -mt-12 ring-4 ring-(--gc-l1)"
                        />
                        <div className="min-w-[14rem] flex-1 pt-3">
                            <h1 className="flex flex-wrap items-center gap-2 font-display text-2xl font-bold text-white sm:text-3xl">
                                <span className="text-amber-400">
                                    [{family.tag}]
                                </span>
                                {family.name}
                                {family.status === 'verified' && (
                                    <ShieldCheck className="size-6 text-emerald-400" />
                                )}
                            </h1>
                            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/50">
                                {family.server && (
                                    <Link
                                        href={`/servers/${family.server.slug}`}
                                        className="flex items-center gap-1.5 hover:text-white"
                                    >
                                        <ServerIcon
                                            name={family.server.name}
                                            icon={family.server.icon}
                                            className="size-5 rounded-md text-[8px]"
                                        />
                                        {family.server.name}
                                    </Link>
                                )}
                                {family.members_count !== null && (
                                    <span className="flex items-center gap-1">
                                        <Users className="size-4" />
                                        {tr('{n} учасників', {
                                            n: family.members_count,
                                        })}
                                    </span>
                                )}
                                <span>
                                    {tr('з')} {formatDate(family.created_at)}
                                </span>
                            </div>
                        </div>
                    </div>
                </section>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_360px]">
                    <div className="space-y-4">
                        {minimal ? (
                            <EmptyState
                                icon={Lock}
                                title={tr('Це закрита сім’я')}
                                text={tr(
                                    'Склад, опис і справи бачать лише свої. Вступити можна за запрошенням від керівництва.',
                                )}
                            />
                        ) : (
                            <JoinGuide
                                kind="family"
                                mode={
                                    working && family.is_recruiting
                                        ? 'request'
                                        : 'closed'
                                }
                            />
                        )}
                        {family.description && (
                            <section className="gc-solid rounded-2xl p-3.5">
                                <h2 className="mb-2 font-display font-semibold text-white">
                                    {tr('Про сім’ю')}
                                </h2>
                                <p className="text-sm leading-relaxed whitespace-pre-line text-white/65">
                                    {formatText(family.description)}
                                </p>
                            </section>
                        )}
                        <DonationJarCard
                            jar={donation}
                            title={tr('Підтримати сім’ю')}
                        />
                        {leaders.length > 0 && (
                            <section className="gc-solid rounded-2xl p-3.5">
                                <h2 className="mb-3 font-display font-semibold text-white">
                                    {tr('Керівництво')}
                                </h2>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    {leaders.map((m) => (
                                        <div
                                            key={m.id}
                                            className="gc-solid-2 flex items-center gap-3 rounded-2xl p-2.5"
                                        >
                                            <UserAvatar
                                                user={{
                                                    name: m.nickname,
                                                    avatar_url: m.avatar_url,
                                                }}
                                                size="sm"
                                            />
                                            <div className="min-w-0">
                                                <div className="font-mono text-sm break-words text-white">
                                                    {m.display}
                                                </div>
                                                <RankBadge
                                                    rank={m.rank}
                                                    title={m.rank_title}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )}
                    </div>

                    <section className="gc-solid h-fit rounded-2xl p-3.5">
                        {pending ? (
                            <div className="text-center">
                                <Clock3 className="mx-auto size-8 text-amber-400" />
                                <div className="mt-2 font-semibold text-white">
                                    {tr('Заявку надіслано')}
                                </div>
                                <p className="mt-1 text-sm text-white/50">
                                    {tr('Як')}{' '}
                                    <span className="font-mono text-white">
                                        {application.display}
                                    </span>
                                    {tr('. Офіцери отримали сповіщення.')}
                                </p>
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.delete(
                                            `/f/${family.slug}/apply`,
                                            {
                                                preserveScroll: true,
                                            },
                                        )
                                    }
                                    className={cn(btnGhost, 'mt-4 w-full')}
                                >
                                    {tr('Відкликати заявку')}
                                </button>
                            </div>
                        ) : application?.decline &&
                          (!canApply || application.decline.retry_at) ? (
                            <DeclinedNote data={application.decline} />
                        ) : canApply ? (
                            <div className="space-y-3">
                                <h2 className="flex items-center gap-2 font-display font-semibold text-white">
                                    <UserPlus className="size-4 text-amber-400" />
                                    {tr('Вступити до сім’ї')}
                                </h2>
                                {application?.status === 'declined' && (
                                    <DeclinedNote
                                        data={
                                            application.decline ?? {
                                                reason: null,
                                                retry_at: null,
                                            }
                                        }
                                    />
                                )}
                                <Field
                                    label={tr('RP-нік')}
                                    error={form.errors.rp_nickname}
                                >
                                    <input
                                        value={form.data.rp_nickname}
                                        onChange={(e) =>
                                            form.setData(
                                                'rp_nickname',
                                                e.target.value,
                                            )
                                        }
                                        placeholder={tr('Ім’я_Прізвище')}
                                        className={cn(inputClass, 'font-mono')}
                                    />
                                </Field>
                                <Field
                                    label="Static ID"
                                    error={form.errors.static_id}
                                >
                                    <input
                                        value={form.data.static_id}
                                        onChange={(e) =>
                                            form.setData(
                                                'static_id',
                                                e.target.value.replace(
                                                    /\D/g,
                                                    '',
                                                ),
                                            )
                                        }
                                        inputMode="numeric"
                                        className={cn(inputClass, 'font-mono')}
                                    />
                                </Field>
                                {questions.length > 0 && (
                                    <div className="space-y-3 rounded-2xl bg-white/[0.04] p-3">
                                        <p className="text-xs font-semibold text-white/55">
                                            {tr('Анкета сім’ї')}
                                        </p>
                                        {questions.map((q) => (
                                            <Field
                                                key={q.id}
                                                label={
                                                    q.required
                                                        ? `${q.text} *`
                                                        : q.text
                                                }
                                                error={
                                                    errors[`answers.${q.id}`]
                                                }
                                            >
                                                <textarea
                                                    value={
                                                        form.data.answers[
                                                            q.id
                                                        ] ?? ''
                                                    }
                                                    onChange={(e) =>
                                                        form.setData(
                                                            'answers',
                                                            {
                                                                ...form.data
                                                                    .answers,
                                                                [q.id]: e.target
                                                                    .value,
                                                            },
                                                        )
                                                    }
                                                    rows={2}
                                                    maxLength={500}
                                                    className={textareaClass}
                                                />
                                            </Field>
                                        ))}
                                    </div>
                                )}
                                {quiz.length > 0 && (
                                    <div
                                        className="space-y-3 rounded-2xl bg-white/[0.04] p-3"
                                        data-charter-quiz-apply
                                    >
                                        <p className="text-xs font-semibold text-white/55">
                                            {tr(
                                                'Тест за статутом — потрібно {pass}% правильних',
                                                { pass: charter?.pass ?? 80 },
                                            )}
                                            {charter?.has_text && (
                                                <>
                                                    {' · '}
                                                    <Link
                                                        href={`/f/${family.slug}/charter`}
                                                        className="text-primary hover:underline"
                                                    >
                                                        {tr('Прочитати статут')}
                                                    </Link>
                                                </>
                                            )}
                                        </p>
                                        {quiz.map((item, i) => (
                                            <fieldset
                                                key={i}
                                                className="space-y-1.5"
                                            >
                                                <legend className="text-sm text-white/85">
                                                    {i + 1}. {item.q}
                                                </legend>
                                                {item.options.map(
                                                    (option, o) => (
                                                        <label
                                                            key={o}
                                                            className="flex cursor-pointer items-center gap-2 text-sm text-white/70"
                                                        >
                                                            <input
                                                                type="radio"
                                                                name={`quiz-${i}`}
                                                                checked={
                                                                    form.data
                                                                        .quiz[
                                                                        i
                                                                    ] === o
                                                                }
                                                                onChange={() => {
                                                                    const next =
                                                                        [
                                                                            ...form
                                                                                .data
                                                                                .quiz,
                                                                        ];
                                                                    next[i] = o;
                                                                    form.setData(
                                                                        'quiz',
                                                                        next,
                                                                    );
                                                                }}
                                                                className="accent-gc-indigo"
                                                            />
                                                            {option}
                                                        </label>
                                                    ),
                                                )}
                                            </fieldset>
                                        ))}
                                        {errors.quiz && (
                                            <p className="text-sm text-red-400">
                                                {errors.quiz}
                                            </p>
                                        )}
                                    </div>
                                )}
                                <textarea
                                    value={form.data.note}
                                    onChange={(e) =>
                                        form.setData('note', e.target.value)
                                    }
                                    rows={3}
                                    placeholder={tr(
                                        'Коротко про себе: досвід, онлайн, рекомендації',
                                    )}
                                    className={textareaClass}
                                />
                                <button
                                    type="button"
                                    disabled={form.processing || unanswered}
                                    onClick={() =>
                                        form.post(`/f/${family.slug}/apply`, {
                                            preserveScroll: true,
                                        })
                                    }
                                    className={cn(btnPrimary, 'h-11 w-full')}
                                >
                                    {tr('Надіслати заявку')}
                                </button>
                            </div>
                        ) : (
                            <p className="text-center text-sm text-white/50">
                                {!working
                                    ? tr('Сім’ю призупинено.')
                                    : application?.status === 'kicked'
                                      ? tr('Вас було виключено з цієї сім’ї.')
                                      : tr('Набір до сім’ї зараз закрито.')}
                            </p>
                        )}
                    </section>
                </div>
            </div>
        </>
    );
}
