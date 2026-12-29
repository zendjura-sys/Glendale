import { Signature } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Toggle } from '@/components/gc/admin';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type SignatureSettings = {
    on: boolean;
    corner: 'tl' | 'tr' | 'bl' | 'br';
    bold: boolean;
    text: string;
};

const PLACE: Record<SignatureSettings['corner'], string> = {
    tl: 'top-[2.5%] left-[2.5%]',
    tr: 'top-[2.5%] right-[2.5%]',
    bl: 'bottom-[2.5%] left-[2.5%]',
    br: 'bottom-[2.5%] right-[2.5%]',
};

/** «Підпис на фото» (T112): кнопка поруч із завантаженням і вікно з вибором та прикладом. */
export function PhotoSignatureButton({
    value,
    sample,
    className,
}: {
    value: SignatureSettings;
    /** Фото для прикладу; без нього — світле й темне тло. */
    sample?: string | null;
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    const [now, setNow] = useState(value);

    const save = async (patch: Partial<SignatureSettings>) => {
        const before = now;
        const next = { ...now, ...patch };
        setNow(next);
        try {
            await api('PUT', '/photos/signature', {
                on: next.on,
                corner: next.corner,
                bold: next.bold,
            });
        } catch (error) {
            setNow(before);
            toast.error(
                error instanceof ApiError
                    ? error.message
                    : tr('Не вдалося зберегти.'),
            );
        }
    };

    const corners: [SignatureSettings['corner'], string][] = [
        ['tl', tr('Угорі ліворуч')],
        ['tr', tr('Угорі праворуч')],
        ['bl', tr('Унизу ліворуч')],
        ['br', tr('Унизу праворуч')],
    ];
    const mark = (
        <span
            className={cn(
                'absolute max-w-[60%] truncate font-[Montserrat,sans-serif] text-[#fff] [text-shadow:0_0_2px_#000,0_1px_2px_#000]',
                PLACE[now.corner],
                now.bold ? 'text-sm font-bold' : 'text-[10px] opacity-60',
            )}
        >
            {now.text}
        </span>
    );

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className={cn(
                    'gc-solid-2 inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white',
                    className,
                )}
            >
                <Signature className="size-4" />
                {now.on
                    ? tr('Підпис: {name}', { name: now.text })
                    : tr('Підпис')}
            </button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto sm:max-w-md">
                    <div>
                        <DialogTitle className="font-display text-lg font-semibold text-white">
                            {tr('Підпис на фото')}
                        </DialogTitle>
                        <DialogDescription className="mt-1 text-sm text-white/60">
                            {tr(
                                'Ставимо на нові фото в альбомах. Копію без підпису зможете завантажити лише ви.',
                            )}
                        </DialogDescription>
                    </div>
                    <div className="flex min-h-11 items-center justify-between gap-3 text-sm font-semibold text-white">
                        {tr('Додавати мій нік')}
                        <Toggle
                            checked={now.on}
                            label={tr('Додавати мій нік')}
                            onChange={(on) => void save({ on })}
                        />
                    </div>
                    <div
                        aria-label={tr('Приклад')}
                        role="img"
                        className="relative aspect-video overflow-hidden rounded-xl bg-[linear-gradient(90deg,#f1f3f7_50%,#10131c_50%)]"
                    >
                        {sample && (
                            <img
                                src={sample}
                                alt=""
                                className="size-full object-cover"
                            />
                        )}
                        {now.on && mark}
                    </div>
                    <div
                        role="radiogroup"
                        aria-label={tr('Кут')}
                        className="grid grid-cols-2 gap-2"
                    >
                        {corners.map(([corner, label]) => (
                            <Choice
                                key={corner}
                                on={now.corner === corner}
                                disabled={!now.on}
                                onClick={() => void save({ corner })}
                                label={label}
                            />
                        ))}
                    </div>
                    <div
                        role="radiogroup"
                        aria-label={tr('Вигляд')}
                        className="grid grid-cols-2 gap-2"
                    >
                        <Choice
                            on={!now.bold}
                            disabled={!now.on}
                            onClick={() => void save({ bold: false })}
                            label={tr('Непомітний')}
                        />
                        <Choice
                            on={now.bold}
                            disabled={!now.on}
                            onClick={() => void save({ bold: true })}
                            label={tr('Виразний')}
                        />
                    </div>
                    <p className="text-xs text-white/55">
                        {tr('GIF і дуже малі картинки лишаються без підпису.')}
                    </p>
                </DialogContent>
            </Dialog>
        </>
    );
}

function Choice({
    on,
    disabled,
    onClick,
    label,
}: {
    on: boolean;
    disabled: boolean;
    onClick: () => void;
    label: string;
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={onClick}
            className={cn(
                'h-11 rounded-xl px-3 text-sm font-medium transition disabled:opacity-40',
                on
                    ? 'bg-(--gc-text) text-(--gc-l1)'
                    : 'bg-white/[0.07] text-white/80 hover:bg-white/[0.12]',
            )}
        >
            {label}
        </button>
    );
}
