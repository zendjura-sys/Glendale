import { Head } from '@inertiajs/react';
import { Send, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { SettingsCard } from '@/layouts/settings/layout';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Program = { key: string; label: string; hint: string; scopes: string[] };

type Grant = {
    id: number;
    program_label: string;
    status: 'pending' | 'active' | 'rejected' | 'revoked';
    working: boolean;
    until: string | null;
    review_note: string | null;
};

type Pack = {
    label: string;
    product: string;
    price: number;
    days: number;
    enabled: boolean;
    features: string[];
    active?: boolean;
    until?: string | null;
    by_partner?: boolean;
};

type Props = {
    programs: Program[];
    perks: { key: string; label: string }[];
    grants: Grant[];
    pending: boolean;
    studio: Pack;
    clan_pack: Pack;
    clans: { id: number; name: string; type: string; plus: Pack }[];
};

const STATUS: Record<Grant['status'], string> = {
    pending: 'На розгляді',
    active: 'Діє',
    rejected: 'Відхилено',
    revoked: 'Завершено',
};

const date = (iso: string) => new Date(iso).toLocaleDateString('uk-UA');

export default function PartnerSettings(props: Props) {
    const [state, setState] = useState(props);
    const [program, setProgram] = useState(props.programs[0]?.key ?? '');
    const [link, setLink] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const chosen = state.programs.find((p) => p.key === program);

    const send = async () => {
        setBusy(true);
        try {
            const next = await api<Props & { message: string }>(
                'POST',
                '/settings/partner',
                { program, link: link || null, note: note || null },
            );
            setState(next);
            setLink('');
            setNote('');
            toast.success(next.message);
        } catch (e) {
            toast.error(
                e instanceof Error ? e.message : tr('Не вдалося надіслати.'),
            );
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <Head title={tr('Партнерство й пакети')} />

            <SettingsCard
                title={tr('Партнерська програма')}
                description={tr(
                    'Верифікація для тих, хто розвиває GameCon: програма відкриває свої платні функції безкоштовно. Адміністрація розглядає кожну заявку.',
                )}
            >
                {state.perks.length > 0 && (
                    <div className="mb-4 flex flex-wrap gap-1.5">
                        {state.perks.map((p) => (
                            <span
                                key={p.key}
                                className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/12 px-3 py-1 text-xs text-indigo-200"
                            >
                                <Sparkles className="size-3.5" />
                                {tr(p.label)}
                            </span>
                        ))}
                    </div>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                    {state.programs.map((p) => (
                        <button
                            key={p.key}
                            type="button"
                            onClick={() => setProgram(p.key)}
                            className={cn(
                                'rounded-2xl border p-3 text-left transition-colors',
                                program === p.key
                                    ? 'border-indigo-400/60 bg-indigo-500/[0.08]'
                                    : 'border-[var(--gc-hairline)] hover:bg-white/[0.04]',
                            )}
                        >
                            <p className="font-semibold">{tr(p.label)}</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                                {tr(p.hint)}
                            </p>
                        </button>
                    ))}
                </div>

                {state.pending ? (
                    <p className="mt-4 rounded-xl bg-white/[0.04] px-3 py-2.5 text-sm text-muted-foreground">
                        {tr(
                            'Заявка на розгляді — відповідь прийде в сповіщення.',
                        )}
                    </p>
                ) : (
                    <div className="mt-4 grid gap-2">
                        <input
                            value={link}
                            onChange={(e) => setLink(e.target.value)}
                            placeholder={tr(
                                'Посилання: канал, сайт, репозиторій, сервер',
                            )}
                            className="h-10 rounded-xl border border-[var(--gc-hairline)] bg-transparent px-3 text-sm"
                        />
                        <textarea
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            rows={3}
                            placeholder={tr(
                                'Коротко про себе й чому ця програма',
                            )}
                            className="rounded-xl border border-[var(--gc-hairline)] bg-transparent px-3 py-2 text-sm"
                        />
                        <div className="flex justify-end">
                            <button
                                type="button"
                                disabled={busy || !chosen}
                                onClick={send}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                            >
                                <Send className="size-4" />
                                {tr('Подати заявку')}
                            </button>
                        </div>
                    </div>
                )}

                {state.grants.length > 0 && (
                    <ul className="mt-4 grid gap-1.5 border-t border-[var(--gc-hairline)] pt-3 text-sm">
                        {state.grants.map((g) => (
                            <li
                                key={g.id}
                                className="flex flex-wrap items-center gap-x-2"
                            >
                                <span className="font-medium">
                                    {tr(g.program_label)}
                                </span>
                                <span className="text-muted-foreground">
                                    · {tr(STATUS[g.status])}
                                    {g.working &&
                                        g.until &&
                                        ` ${tr('до {date}', { date: date(g.until) })}`}
                                </span>
                                {g.review_note && (
                                    <span className="w-full text-xs text-muted-foreground">
                                        {g.review_note}
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </SettingsCard>
        </>
    );
}
