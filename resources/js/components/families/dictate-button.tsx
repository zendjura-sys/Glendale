import { Mic, MicOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Recognition = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult:
        | ((e: {
              resultIndex: number;
              results: ArrayLike<{
                  isFinal: boolean;
                  0: { transcript: string };
              }>;
          }) => void)
        | null;
    onend: (() => void) | null;
    onerror: (() => void) | null;
    start: () => void;
    stop: () => void;
};

type RecognitionCtor = new () => Recognition;

const engine = (): RecognitionCtor | null => {
    if (typeof window === 'undefined') return null;
    const w = window as unknown as {
        SpeechRecognition?: RecognitionCtor;
        webkitSpeechRecognition?: RecognitionCtor;
    };

    return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/**
 * Диктування голосом (мова браузера, українська). Готові фрази додаються в кінець тексту.
 * Якщо браузер не вміє розпізнавати мову — кнопки немає.
 */
export function DictateButton({
    onText,
    className,
}: {
    onText: (text: string) => void;
    className?: string;
}) {
    const [Ctor] = useState(engine);
    const [on, setOn] = useState(false);
    const rec = useRef<Recognition | null>(null);
    const push = useRef(onText);

    useEffect(() => {
        push.current = onText;
    }, [onText]);

    useEffect(() => () => rec.current?.stop(), []);

    if (!Ctor) return null;

    const toggle = () => {
        if (on) {
            rec.current?.stop();
            return;
        }
        const r = new Ctor();
        r.lang = 'uk-UA';
        r.continuous = true;
        r.interimResults = false;
        r.onresult = (e) => {
            for (let i = e.resultIndex; i < e.results.length; i++) {
                const res = e.results[i];
                if (res.isFinal) push.current(res[0].transcript.trim());
            }
        };
        r.onend = () => setOn(false);
        r.onerror = () => setOn(false);
        rec.current = r;
        r.start();
        setOn(true);
    };

    return (
        <button
            type="button"
            onClick={toggle}
            aria-pressed={on}
            title={on ? tr('Зупинити диктування') : tr('Надиктувати')}
            aria-label={on ? tr('Зупинити диктування') : tr('Надиктувати')}
            className={cn(
                'inline-flex size-9 items-center justify-center rounded-xl transition-colors',
                on
                    ? 'animate-pulse bg-rose-500/20 text-rose-400'
                    : 'gc-solid-2 text-white/60 hover:text-white',
                className,
            )}
        >
            {on ? <MicOff className="size-4" /> : <Mic className="size-4" />}
        </button>
    );
}
