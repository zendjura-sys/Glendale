import { router } from '@inertiajs/react';
import { ImageUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

type Result = {
    found: boolean;
    message: string;
    href?: string | null;
    search?: string;
};

/** Пошук за скріншотом: ШІ впізнає гру, сервер чи фільм і відкриває сторінку. Працює й зі вставкою Ctrl+V. */
export function ScreenshotSearch() {
    const on = usePlugin('screenshot_search');
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);

    const send = async (file: File) => {
        const form = new FormData();
        form.append('image', file);
        setBusy(true);
        try {
            const r = await api<Result>('POST', '/search/screenshot', form);
            if (r.found && r.href) {
                toast.success(tr(r.message));
                router.visit(r.href);
            } else if (r.found && r.search) {
                toast(tr(r.message));
                router.visit(r.search);
            } else {
                toast(tr(r.message));
            }
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(false);
            if (input.current) {
                input.current.value = '';
            }
        }
    };

    useEffect(() => {
        if (!on) {
            return;
        }
        const onPaste = (e: ClipboardEvent) => {
            const file = Array.from(e.clipboardData?.files ?? []).find((f) =>
                f.type.startsWith('image/'),
            );
            if (file) {
                e.preventDefault();
                void send(file);
            }
        };
        window.addEventListener('paste', onPaste);

        return () => window.removeEventListener('paste', onPaste);
    }, [on]);

    if (!on) {
        return null;
    }

    return (
        <>
            <input
                ref={input}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                        void send(file);
                    }
                }}
            />
            <button
                type="button"
                disabled={busy}
                onClick={() => input.current?.click()}
                aria-label={tr('Пошук за скріншотом')}
                title={tr(
                    'Пошук за скріншотом: ШІ впізнає гру, сервер чи фільм. Можна вставити Ctrl+V.',
                )}
                className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white disabled:animate-pulse"
            >
                <ImageUp className="size-5" />
            </button>
        </>
    );
}
