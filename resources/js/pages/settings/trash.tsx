import { Head, router } from '@inertiajs/react';
import { FileText, ImageOff, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogTitle,
} from '@/components/ui/dialog';
import { SettingsCard } from '@/layouts/settings/layout';
import { api } from '@/lib/api';
import { plural, timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { thumb } from '@/lib/thumb';

type Item = {
    kind: 'post' | 'photo';
    id: number;
    title: string;
    place: string | null;
    image: string | null;
    comments_count: number;
    likes_count: number;
    deleted_at: string;
    days_left: number;
};

const URL = '/settings/trash';
const path = (item: Item) => `${URL}/${item.kind}/${item.id}`;

/** «Кошик»: своє видалене можна повернути разом із коментарями або прибрати назавжди. */
export default function Trash({
    items,
    days,
}: {
    items: Item[];
    days: number;
}) {
    const [busy, setBusy] = useState(false);
    /** Що питаємо видалити назавжди: один запис чи весь кошик. */
    const [asking, setAsking] = useState<Item | 'all' | null>(null);

    const run = (method: 'POST' | 'DELETE', url: string) => {
        setBusy(true);
        api<{ message: string }>(method, url)
            .then(({ message }) => {
                toast.success(tr(message));
                setAsking(null);
                router.reload({ only: ['items'] });
            })
            .catch((e: unknown) =>
                toast.error(
                    e instanceof Error
                        ? e.message
                        : tr('Не вдалося. Спробуйте ще раз.'),
                ),
            )
            .finally(() => setBusy(false));
    };

    return (
        <>
            <Head title={tr('Кошик')} />
            <SettingsCard
                title={tr('Кошик')}
                description={tr(
                    'Видалені вами записи й фото лежать тут {days} днів, а потім зникають назавжди. Бачите їх лише ви.',
                    { days },
                )}
            >
                {items.length === 0 ? (
                    <p className="text-sm text-(--gc-text-2)">
                        {tr(
                            'Кошик порожній. Видалите запис чи фото — і ще місяць зможете все повернути.',
                        )}
                    </p>
                ) : (
                    <>
                        <ul className="divide-y divide-[var(--gc-hairline)]">
                            {items.map((item) => (
                                <li
                                    key={`${item.kind}${item.id}`}
                                    className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0"
                                >
                                    <Preview item={item} />
                                    <div className="min-w-0 flex-1 basis-48 text-sm">
                                        <p className="line-clamp-2 font-medium break-words text-(--gc-text)">
                                            {item.title ||
                                                (item.kind === 'photo'
                                                    ? tr('Фото')
                                                    : tr('Запис без тексту'))}
                                        </p>
                                        <p className="mt-0.5 text-xs text-(--gc-text-2)">
                                            {[
                                                item.place,
                                                tr('видалено {time}', {
                                                    time: timeAgo(
                                                        item.deleted_at,
                                                    ),
                                                }),
                                                item.comments_count > 0 &&
                                                    `${item.comments_count} ${plural(item.comments_count, ['коментар', 'коментарі', 'коментарів'])}`,
                                            ]
                                                .filter(Boolean)
                                                .join(' · ')}
                                        </p>
                                        <p className="mt-0.5 text-xs text-(--gc-text-2)">
                                            {tr('Зникне через {time}', {
                                                time: `${item.days_left} ${plural(item.days_left, ['день', 'дні', 'днів'])}`,
                                            })}
                                        </p>
                                    </div>
                                    <div className="flex gap-2">
                                        <Button
                                            variant="secondary"
                                            size="sm"
                                            disabled={busy}
                                            onClick={() =>
                                                run('POST', path(item))
                                            }
                                        >
                                            <RotateCcw />
                                            {tr('Повернути')}
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            disabled={busy}
                                            aria-label={tr('Видалити назавжди')}
                                            title={tr('Видалити назавжди')}
                                            onClick={() => setAsking(item)}
                                        >
                                            <Trash2 />
                                        </Button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                        <Button
                            variant="secondary"
                            className="mt-4"
                            disabled={busy}
                            onClick={() => setAsking('all')}
                        >
                            <Trash2 />
                            {tr('Очистити кошик')}
                        </Button>
                    </>
                )}
            </SettingsCard>
            <Dialog
                open={asking !== null}
                onOpenChange={(open) => !open && setAsking(null)}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogTitle>
                        {asking === 'all'
                            ? tr('Очистити кошик?')
                            : tr('Видалити назавжди?')}
                    </DialogTitle>
                    <DialogDescription>
                        {tr(
                            'Разом зникнуть коментарі й уподобання. Повернути вже не вийде.',
                        )}
                    </DialogDescription>
                    <DialogFooter>
                        <Button
                            variant="secondary"
                            onClick={() => setAsking(null)}
                        >
                            {tr('Скасувати')}
                        </Button>
                        <Button
                            variant="destructive"
                            disabled={busy}
                            onClick={() =>
                                asking &&
                                run(
                                    'DELETE',
                                    asking === 'all' ? URL : path(asking),
                                )
                            }
                        >
                            {tr('Видалити назавжди')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

function Preview({ item }: { item: Item }) {
    const Icon = item.kind === 'post' ? FileText : ImageOff;

    return (
        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-(--gc-l2) text-(--gc-text-2)">
            {item.image ? (
                <img
                    src={thumb(item.image, 160)}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                />
            ) : (
                <Icon className="size-5" aria-hidden />
            )}
        </span>
    );
}
