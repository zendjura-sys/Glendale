import { router, usePage } from '@inertiajs/react';
import { Loader2, RotateCw, Send } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { checkConnection } from '@/lib/connection-check';
import type {
    CheckResult,
    ConnectionInfo,
    StepKey,
    StepState,
    Steps,
} from '@/lib/connection-check';
import { stepLabel, stepText, verdictText } from '@/lib/connection-text';
import { tr } from '@/lib/i18n';
import { openSoundCheck } from '@/lib/sound-check-open';

const ORDER: StepKey[] = ['internet', 'site', 'socket', 'voice', 'mic'];
const DOT: Record<StepState, string> = {
    ok: '#3ecf8e',
    slow: '#e0a100',
    fail: '#e5484d',
    ours: '#e5484d',
    ask: 'var(--gc-l3)',
    skip: 'var(--gc-l3)',
};

const load = () => api<ConnectionInfo>('GET', '/api/v1/connection');

/** «Перевірка зв’язку»: п’ять кроків, висновок одним реченням і звіт у підтримку. */
export default function ConnectionCheckDialog({
    onClose,
}: {
    onClose: () => void;
}) {
    const signedIn = Boolean(usePage().props.auth?.user);
    const [steps, setSteps] = useState<Partial<Steps>>({});
    const [result, setResult] = useState<CheckResult | null>(null);
    const [sending, setSending] = useState(false);
    const [failed, setFailed] = useState(false);
    const run = useRef(0);
    const start = useCallback(() => {
        const mine = ++run.current;
        void checkConnection(
            load,
            (part) =>
                mine === run.current &&
                setSteps((all) => ({ ...all, ...part })),
        ).then((done) => mine === run.current && setResult(done));
    }, []);
    useEffect(() => {
        start();

        return () => {
            run.current++;
        };
    }, [start]);
    const again = () => {
        setSteps({});
        setResult(null);
        setFailed(false);
        start();
    };

    const verdict = result && verdictText(result.verdict, result.incident);
    const lines = result
        ? ORDER.map(
              (key) => `${stepLabel(key)}: ${stepText(key, result.steps[key])}`,
          )
        : [];
    const send = async () => {
        if (!verdict) return;
        setSending(true);
        setFailed(false);
        try {
            const ticket = await api<{ id: number }>('POST', '/support', {
                category: 'bug',
                subject: tr('Перевірка зв’язку'),
                body: [verdict.title, '', ...lines].join('\n'),
            });
            onClose();
            router.visit(`/support/${ticket.id}`);
        } catch {
            setFailed(true);
            setSending(false);
        }
    };

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogTitle>{tr('Перевірка зв’язку')}</DialogTitle>
                <DialogDescription className={verdict ? 'sr-only' : undefined}>
                    {tr('Дивимося, де саме гальмує. Це до 15 секунд.')}
                </DialogDescription>
                {verdict && (
                    <div role="status">
                        <p className="text-base font-semibold text-(--gc-text)">
                            {verdict.title}
                        </p>
                        <p className="mt-1 text-sm text-(--gc-text-2)">
                            {verdict.text}
                        </p>
                    </div>
                )}
                <ul className="rounded-xl bg-(--gc-l2) px-4 py-1.5">
                    {ORDER.map((key) => {
                        const step = steps[key];

                        return (
                            <li
                                key={key}
                                className="flex min-h-11 items-center gap-3 text-sm text-(--gc-text)"
                            >
                                {step ? (
                                    <span
                                        aria-hidden
                                        className="mx-1 size-2 shrink-0 rounded-full"
                                        style={{ background: DOT[step.state] }}
                                    />
                                ) : (
                                    <Loader2
                                        aria-hidden
                                        className="size-4 shrink-0 animate-spin text-(--gc-text-2)"
                                    />
                                )}
                                <span className="flex-1">{stepLabel(key)}</span>
                                {step?.state === 'ask' ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onClose();
                                            openSoundCheck();
                                        }}
                                        className="min-h-9 text-[#2f5df0] hover:underline dark:text-[#8fabff]"
                                    >
                                        {tr('Перевірити звук')}
                                    </button>
                                ) : (
                                    step && (
                                        <span className="text-right text-(--gc-text-2)">
                                            {stepText(key, step)}
                                        </span>
                                    )
                                )}
                            </li>
                        );
                    })}
                </ul>
                {result && (
                    <div className="grid gap-3">
                        {signedIn && result.support && (
                            <p className="text-xs text-(--gc-text-2)">
                                {tr(
                                    'У підтримку підуть лише висновок і ці п’ять рядків. Адресу, назву мережі й список програм не збираємо.',
                                )}
                            </p>
                        )}
                        {failed && (
                            <p role="alert" className="text-sm text-[#e5484d]">
                                {tr(
                                    'Не вдалося надіслати. Спробуйте ще раз за кілька хвилин.',
                                )}
                            </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                            {signedIn && result.support && (
                                <Button
                                    disabled={sending}
                                    onClick={() => void send()}
                                >
                                    <Send />
                                    {tr('Надіслати в підтримку')}
                                </Button>
                            )}
                            <Button variant="secondary" onClick={again}>
                                <RotateCw />
                                {tr('Перевірити ще раз')}
                            </Button>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
