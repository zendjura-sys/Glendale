import { Activity, Loader2, RotateCw, Send } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Modal, useToast } from '@/components/kit';
import { api } from '@/lib/api';
import { type CheckResult, type ConnectionInfo, type Step, type StepKey, type StepState, type Steps, type Verdict, checkConnection } from '@/lib/connection-check';

const STEPS: [StepKey, string][] = [
    ['internet', 'Інтернет'],
    ['site', 'Відповідь сайту'],
    ['socket', 'Постійне з’єднання'],
    ['voice', 'Голосовий сервер'],
    ['mic', 'Мікрофон'],
];
const STATES: Record<StepState, string> = { ok: 'Добре', slow: 'Повільно', fail: 'Немає зв’язку', ours: 'Не працює в нас', ask: 'Ще не дозволено', skip: 'Не перевіряли' };
const DOTS: Record<StepState, string> = { ok: '#3ecf8e', slow: '#e0a100', fail: '#e5484d', ours: '#e5484d', ask: '#8a8f98', skip: '#8a8f98' };

const VERDICTS: Record<Verdict, [string, string]> = {
    ok: ['Зв’язок добрий', 'Якщо щось усе одно не працює, напишіть у підтримку — розберемося.'],
    offline: ['Немає інтернету', 'Перевірте Wi-Fi чи кабель і спробуйте ще раз.'],
    site_down: ['Проблема в нас: сайт не відповідає', 'Інтернет у вас працює. Спробуйте за кілька хвилин.'],
    known: ['Проблема в нас, уже знаємо', 'Лагодимо. Вам нічого робити не треба.'],
    server_slow: ['Проблема в нас: сайт відповідає повільно', 'Ваш інтернет ні до чого. Надішліть перевірку в підтримку — так знайдемо швидше.'],
    voice_ours: ['Проблема в нас: голосовий сервер не працює', 'Дзвінки й голосові кімнати зараз недоступні, решта працює.'],
    socket_ours: ['Проблема в нас: немає живих оновлень', 'Нові повідомлення можуть з’являтися із затримкою.'],
    network_slow: ['Проблема у вашому інтернеті', 'Відповіді йдуть повільно або губляться. Підійдіть ближче до роутера чи під’єднайтеся кабелем.'],
    voice_blocked: ['Ваша мережа не пускає до голосового сервера', 'Так буває в мережах школи чи роботи та з VPN. Вимкніть VPN або спробуйте іншу мережу.'],
    socket_blocked: ['Ваша мережа обриває постійне з’єднання', 'Повідомлення приходитимуть із затримкою. Вимкніть VPN або спробуйте іншу мережу.'],
    mic: ['Зв’язок добрий, але мікрофон недоступний', 'Дозвольте мікрофон у налаштуваннях комп’ютера або перевірте, чи його не зайняла інша програма.'],
};

const stepText = (key: StepKey, step: Step): string => (key === 'mic' && step.state === 'fail' ? 'Недоступний' : STATES[step.state]) + (step.ms === undefined ? '' : ` · ${step.ms} мс`);

/** Що саме піде в підтримку: висновок і п’ять рядків, які людина бачить. */
export const reportOf = (result: CheckResult): string => [VERDICTS[result.verdict][0], '', ...STEPS.map(([key, label]) => `${label}: ${stepText(key, result.steps[key])}`)].join('\n');

export function ConnectionCheckButton() {
    const [open, setOpen] = useState(false);
    return (
        <>
            <Button onClick={() => setOpen(true)}>
                <Activity size={15} /> Перевірити зв’язок
            </Button>
            {open && <ConnectionCheckModal onClose={() => setOpen(false)} />}
        </>
    );
}

function ConnectionCheckModal({ onClose }: { onClose: () => void }) {
    const toast = useToast();
    const [steps, setSteps] = useState<Partial<Steps>>({});
    const [result, setResult] = useState<CheckResult | null>(null);
    const [sending, setSending] = useState(false);
    const run = useRef(0);
    const start = useCallback(() => {
        const mine = ++run.current;
        void checkConnection(
            () => api<ConnectionInfo>('GET', '/api/v1/connection'),
            (part) => mine === run.current && setSteps((all) => ({ ...all, ...part })),
        ).then((done) => mine === run.current && setResult(done));
    }, []);
    useEffect(() => {
        start();
        return () => {
            run.current++;
        };
    }, [start]);
    const again = (): void => {
        setSteps({});
        setResult(null);
        start();
    };
    const send = async (): Promise<void> => {
        if (!result) return;
        setSending(true);
        try {
            await api('POST', '/api/v1/site/support', { category: 'bug', subject: 'Перевірка зв’язку', body: reportOf(result), device: 'GameCon для ПК' });
            toast('Надіслали. Відповідь прийде сповіщенням.');
            onClose();
        } catch (e) {
            toast((e as Error).message, 'error');
            setSending(false);
        }
    };
    const verdict = result && VERDICTS[result.verdict];
    return (
        <Modal title="Перевірка зв’язку" onClose={onClose}>
            <div className="space-y-4">
                {verdict ? (
                    <div role="status">
                        <p className="font-semibold">{verdict[0]}</p>
                        <p className="mt-1 text-sm text-ink/65">{result.verdict === 'known' ? (result.incident ?? verdict[1]) : verdict[1]}</p>
                    </div>
                ) : (
                    <p className="text-sm text-ink/65">Дивимося, де саме гальмує. Це до 15 секунд.</p>
                )}
                <ul className="rounded-xl bg-ink/5 px-4 py-1">
                    {STEPS.map(([key, label]) => {
                        const step = steps[key];
                        return (
                            <li key={key} className="flex min-h-10 items-center gap-3 text-sm">
                                {step ? <span aria-hidden className="mx-1 size-2 shrink-0 rounded-full" style={{ background: DOTS[step.state] }} /> : <Loader2 aria-hidden size={16} className="shrink-0 animate-spin text-ink/65" />}
                                <span className="flex-1">{label}</span>
                                {step && <span className="text-right text-ink/65">{stepText(key, step)}</span>}
                            </li>
                        );
                    })}
                </ul>
                {result && (
                    <>
                        {result.support && <p className="text-xs text-ink/65">У підтримку підуть лише висновок, ці п’ять рядків і позначка «ПК». Адресу, назву мережі й список програм не збираємо.</p>}
                        <div className="flex flex-wrap gap-2">
                            {result.support && (
                                <Button tone="primary" disabled={sending} onClick={() => void send()}>
                                    <Send size={15} /> Надіслати в підтримку
                                </Button>
                            )}
                            <Button onClick={again}>
                                <RotateCw size={15} /> Перевірити ще раз
                            </Button>
                        </div>
                    </>
                )}
            </div>
        </Modal>
    );
}
