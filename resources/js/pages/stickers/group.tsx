import { Head, Link, router } from '@inertiajs/react';
import { ChevronLeft, Sticker, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { StickerMedia } from '@/components/gc/stickers';
import { forgetPacks } from '@/components/messenger/emoji-panel';
import { EmptyState } from '@/components/gc/widget';
import { tr } from '@/lib/i18n';

type StickerItem = {
    id: number;
    url: string;
    emoji: string | null;
    shortcode: string | null;
};

type Group = { type: string; id: number; name: string; url: string };

/** Стікери й :емодзі: сім'ї, клану чи сервера: керівники додають, учасники надсилають у будь-якому чаті. */
export default function GroupStickers({
    group,
    pack,
    can_manage,
    limit,
}: {
    group: Group;
    pack: { id: number; name: string; stickers: StickerItem[] } | null;
    can_manage: boolean;
    limit: number;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const stickers = pack?.stickers ?? [];
    const base = `/stickers/group/${group.type}/${group.id}`;

    const upload = (files: FileList | null) => {
        if (!files || files.length === 0) return;
        setBusy(true);
        router.post(
            base,
            { stickers: Array.from(files) },
            {
                forceFormData: true,
                preserveScroll: true,
                onSuccess: forgetPacks,
                onFinish: () => {
                    setBusy(false);
                    if (input.current) input.current.value = '';
                },
            },
        );
    };

    const setCode = (sticker: StickerItem) => {
        const code = prompt(
            tr('Код емодзі (латиниця, цифри, «_»). Порожньо — прибрати.'),
            sticker.shortcode ?? '',
        );
        if (code === null) return;
        router.patch(
            `${base}/${sticker.id}`,
            { shortcode: code.trim().toLowerCase() || null },
            { preserveScroll: true },
        );
    };

    return (
        <>
            <Head title={tr('Стікери · {name}', { name: group.name })} />
            <div className="mx-auto max-w-3xl space-y-4">
                <Link
                    href={group.url}
                    className="inline-flex items-center gap-1 text-sm text-white/60 hover:text-white"
                >
                    <ChevronLeft className="size-4" />
                    {group.name}
                </Link>
                <header className="flex flex-wrap items-end gap-3">
                    <div className="min-w-0 flex-1">
                        <h1 className="font-display text-xl font-bold text-white sm:text-2xl">
                            {tr('Стікери й емодзі')}
                        </h1>
                        <p className="mt-1 text-sm text-white/50">
                            {group.type === 'user'
                                ? tr(
                                      'Ваш власний набір: надсилайте в будь-якому чаті. Застосунок GameCon уміє вирізати стікер просто з фото.',
                                  )
                                : tr(
                                      'Учасники надсилають їх у будь-якому чаті, а під стікером усі бачать, звідки він. Стікер із кодом — ще й емодзі: напишіть :код: у повідомленні.',
                                  )}
                        </p>
                    </div>
                    {can_manage && (
                        <>
                            <input
                                ref={input}
                                type="file"
                                accept="image/png,image/webp,image/gif,video/webm"
                                multiple
                                hidden
                                onChange={(e) => upload(e.target.files)}
                            />
                            <button
                                type="button"
                                disabled={busy || stickers.length >= limit}
                                onClick={() => input.current?.click()}
                                className="flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
                            >
                                <Upload className="size-4" />
                                {tr('Додати стікери')}
                            </button>
                        </>
                    )}
                </header>
                {stickers.length === 0 ? (
                    <EmptyState
                        icon={Sticker}
                        title={tr('Набору ще немає')}
                        text={
                            group.type === 'user'
                                ? tr(
                                      'Додайте перший стікер — він з’явиться у виборі стікерів чату.',
                                  )
                                : can_manage
                                  ? tr(
                                        'Завантажте перші стікери — і їх зможуть надсилати всі учасники.',
                                    )
                                  : tr('Керівники ще не додали стікерів.')
                        }
                    />
                ) : (
                    <div className="gc-solid grid grid-cols-4 gap-3 rounded-2xl p-4 sm:grid-cols-6">
                        {stickers.map((sticker) => (
                            <div key={sticker.id} className="group relative">
                                <StickerMedia
                                    url={sticker.url}
                                    alt={sticker.shortcode ?? ''}
                                    className="aspect-square w-full object-contain"
                                />
                                {can_manage ? (
                                    <button
                                        type="button"
                                        onClick={() => setCode(sticker)}
                                        className="mt-1 w-full truncate text-center text-[11px] text-white/55 hover:text-white"
                                    >
                                        {sticker.shortcode
                                            ? `:${sticker.shortcode}:`
                                            : tr('+ код емодзі')}
                                    </button>
                                ) : (
                                    sticker.shortcode && (
                                        <p className="mt-1 truncate text-center text-[11px] text-white/55">
                                            :{sticker.shortcode}:
                                        </p>
                                    )
                                )}
                                {can_manage && (
                                    <button
                                        type="button"
                                        aria-label={tr('Видалити')}
                                        onClick={() => {
                                            if (
                                                confirm(
                                                    tr(
                                                        'Прибрати стікер з набору?',
                                                    ),
                                                )
                                            )
                                                router.delete(
                                                    `${base}/${sticker.id}`,
                                                    { preserveScroll: true },
                                                );
                                        }}
                                        className="absolute top-0 right-0 rounded-lg bg-black/60 p-1 text-white/80 opacity-0 transition group-hover:opacity-100 focus:opacity-100 max-sm:opacity-100"
                                    >
                                        <Trash2 className="size-3.5" />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </>
    );
}
