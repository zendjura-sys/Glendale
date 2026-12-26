import { FileText, Image, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Loading, Modal, useAction, useSite, when } from '@/components/kit';
import { useMe } from '@/lib/me';

type Item = { kind: 'post' | 'photo'; id: number; title: string; place: string | null; image: string | null; comments_count: number; deleted_at: string; days_left: number };

const URL = '/settings/trash';
const path = (item: Item): string => `${URL}/${item.kind}/${item.id}`;

/** «Кошик» у налаштуваннях: своє видалене 30 днів можна повернути. */
export function TrashButton() {
    const { plugins } = useMe();
    const [open, setOpen] = useState(false);
    if (!plugins?.trash) return null;
    return (
        <>
            <Button small onClick={() => setOpen(true)}>
                <Trash2 size={14} /> Кошик: видалені записи й фото
            </Button>
            {open && <TrashModal onClose={() => setOpen(false)} />}
        </>
    );
}

function TrashModal({ onClose }: { onClose: () => void }) {
    const { data, error, reload } = useSite<{ items: Item[]; days: number }>(URL);
    const { run, busy } = useAction();
    /** Видалити назавжди — лише другим натиском: спершу кнопка питає. */
    const [asking, setAsking] = useState<string | null>(null);
    const act = (method: 'POST' | 'DELETE', url: string): void => {
        if (method === 'DELETE' && asking !== url) return setAsking(url);
        setAsking(null);
        void run(method, url, undefined, undefined, reload);
    };
    return (
        <Modal title="Кошик" onClose={onClose}>
            {!data ? (
                <Loading id="trash" like="rows" error={error} />
            ) : (
                <>
                    <p className="text-sm text-ink/70">
                        {data.items.length === 0
                            ? 'Кошик порожній. Видалите запис чи фото — і ще місяць зможете все повернути.'
                            : `Видалені вами записи й фото лежать тут ${data.days} днів, а потім зникають назавжди. Бачите їх лише ви.`}
                    </p>
                    <ul className="mt-3 divide-y divide-ink/10">
                        {data.items.map((item) => (
                            <li key={path(item)} className="flex items-center gap-3 py-3">
                                <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-ink/10 text-ink/65">
                                    {item.image ? <img src={item.image} alt="" className="size-full object-cover" /> : item.kind === 'post' ? <FileText size={18} /> : <Image size={18} />}
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="line-clamp-2 text-sm font-medium break-words">{item.title || (item.kind === 'photo' ? 'Фото' : 'Запис без тексту')}</p>
                                    <p className="text-xs text-ink/65">
                                        {[item.place, `видалено ${when(item.deleted_at)}`, item.comments_count > 0 && `коментарів: ${item.comments_count}`, `лишилося днів: ${item.days_left}`].filter(Boolean).join(' · ')}
                                    </p>
                                </div>
                                <Button small disabled={busy} title="Повернути" onClick={() => act('POST', path(item))}>
                                    <RotateCcw size={14} />
                                </Button>
                                <Button small tone={asking === path(item) ? 'danger' : 'ghost'} disabled={busy} title="Видалити назавжди" onClick={() => act('DELETE', path(item))}>
                                    {asking === path(item) ? 'Назавжди?' : <Trash2 size={14} />}
                                </Button>
                            </li>
                        ))}
                    </ul>
                    {data.items.length > 0 && (
                        <Button small tone={asking === URL ? 'danger' : 'ghost'} disabled={busy} onClick={() => act('DELETE', URL)}>
                            {asking === URL ? 'Видалити все назавжди?' : 'Очистити кошик'}
                        </Button>
                    )}
                </>
            )}
        </Modal>
    );
}
