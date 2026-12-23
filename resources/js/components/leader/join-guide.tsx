import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';

export type JoinMode = 'open' | 'request' | 'closed';

type Kind = 'family' | 'clan' | 'community';

/** Хто це — одним реченням, без знання місцевих слів. */
const about = (kind: Kind): string =>
    ({
        family: tr(
            'Сім’я — команда гравців одного GTA-сервера: спільні події, звіти, банк і чат.',
        ),
        clan: tr(
            'Клан — команда гравців однієї гри: збори, матчі, внески й спільний чат.',
        ),
        community: tr(
            'Спільнота — люди зі спільним інтересом: записи, канали, голос і події.',
        ),
    })[kind];

const steps = (kind: Kind, mode: JoinMode, guest: boolean): string[] => {
    const list = guest ? [tr('Створіть акаунт або увійдіть')] : [];
    if (mode === 'closed') {
        return [
            ...list,
            tr('Набір зараз закрито: попросіть запрошення в керівництва'),
            tr('Відкрийте посилання-запрошення — і ви в складі'),
        ];
    }
    if (mode === 'open') {
        return [
            ...list,
            tr('Натисніть «Вступити» — приймають одразу'),
            tr('Привітайтеся в чаті й загляньте в події'),
        ];
    }

    return [
        ...list,
        kind === 'family'
            ? tr('Подайте заявку: RP-нікнейм і Static ID з гри')
            : tr('Подайте заявку й скажіть кілька слів про себе'),
        tr('Керівництво розгляне її — відповідь прийде у сповіщення'),
    ];
};

/** «Хто це і як вступити» — однаково для сім’ї, клану та спільноти. */
export function JoinGuide({
    kind,
    mode,
    guest = false,
    className,
}: {
    kind: Kind;
    mode: string;
    guest?: boolean;
    className?: string;
}) {
    const known: JoinMode =
        mode === 'open' || mode === 'closed' ? mode : 'request';

    return (
        <section className={cn('gc-solid rounded-2xl p-4', className)}>
            <h2 className="font-display text-base font-semibold text-white">
                {tr('Як вступити')}
            </h2>
            <p className="mt-1 text-sm text-white/60">{about(kind)}</p>
            <ol className="mt-3 grid gap-2 sm:auto-cols-fr sm:grid-flow-col">
                {steps(kind, known, guest).map((step, i) => (
                    <li
                        key={step}
                        className="flex items-start gap-2.5 rounded-xl bg-white/[0.05] p-3 text-sm text-white/80"
                    >
                        <b className="font-display text-base leading-5 text-white">
                            {i + 1}
                        </b>
                        {step}
                    </li>
                ))}
            </ol>
        </section>
    );
}
