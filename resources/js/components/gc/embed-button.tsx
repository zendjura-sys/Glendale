import { Code2, Copy } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';

/**
 * «Віджет для сайту»: код <script>, що показує картку гравця чи сервера на будь-якому сайті
 * (Discord-боти, форуми, сайт сервера).
 */
export function EmbedButton({
    path,
    className,
}: {
    /** Наприклад, /widget/u/nick або /widget/s/quant-rp */
    path: string;
    className?: string;
}) {
    const on = usePlugin('embed_widgets');
    const [open, setOpen] = useState(false);
    const [theme, setTheme] = useState<'dark' | 'light' | 'auto'>('dark');
    if (!on) return null;
    const code = `<script src="${window.location.origin}${path}/card.js" data-theme="${theme}" async></script>`;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className={cn(
                    'inline-flex h-10 items-center gap-2 rounded-xl bg-white/[0.07] px-4 text-sm font-semibold text-white transition hover:bg-white/[0.11]',
                    className,
                )}
            >
                <Code2 className="size-4" />
                {tr('Віджет')}
            </button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="gap-4 sm:max-w-lg">
                    <div>
                        <DialogTitle className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                            <Code2 className="size-5 text-sky-400" />
                            {tr('Віджет для сайту')}
                        </DialogTitle>
                        <DialogDescription className="mt-1 text-sm text-white/50">
                            {tr(
                                'Вставте код на свій сайт чи форум — з’явиться картка з посиланням на GameCon. Дані оновлюються самі.',
                            )}
                        </DialogDescription>
                    </div>
                    <div
                        role="group"
                        aria-label={tr('Тема')}
                        className="flex gap-2"
                    >
                        {(
                            [
                                ['dark', tr('Темна')],
                                ['light', tr('Світла')],
                                ['auto', tr('Як у людини')],
                            ] as const
                        ).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={theme === key}
                                onClick={() => setTheme(key)}
                                className={cn(
                                    'min-h-10 flex-1 rounded-xl px-3 text-sm font-medium',
                                    theme === key
                                        ? 'bg-primary text-primary-foreground'
                                        : 'gc-soft-btn',
                                )}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    {/* Той самий код, що отримає сайт, — перегляд не розходиться зі справжнім виглядом. */}
                    <iframe
                        key={theme}
                        title={tr('Попередній перегляд')}
                        srcDoc={`<!doctype html><body style="margin:0;padding:12px;background:${theme === 'light' ? '#edf0f6' : '#0d121c'}">${code}</body>`}
                        className="h-48 w-full rounded-xl"
                    />
                    <textarea
                        aria-label={tr('Код для вставлення')}
                        data-plain
                        readOnly
                        rows={3}
                        value={code}
                        onFocus={(e) => e.currentTarget.select()}
                        className="input-glass w-full resize-none rounded-xl px-3 py-2.5 font-mono text-xs text-white"
                    />
                    <div className="flex justify-end">
                        <button
                            type="button"
                            onClick={() => {
                                void navigator.clipboard.writeText(code);
                                toast.success(tr('Код скопійовано'));
                            }}
                            className="btn-glow inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-semibold"
                        >
                            <Copy className="size-4" />
                            {tr('Копіювати')}
                        </button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
