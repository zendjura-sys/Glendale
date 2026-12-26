import { Check } from 'lucide-react';
import { useState } from 'react';
import { Modal, useToast } from '@/components/kit';
import { api } from '@/lib/api';
import { NOTIFY_SOUNDS, playNotifySound, type NotifySound } from '@/lib/sounds';

const LABELS: Record<NotifySound | 'default', string> = { default: 'Як для всіх', off: 'Без звуку', soft: 'Дзвіночок', pixel: '8-біт', arcade: 'Монетка', drop: 'Крапля' };

/** Свій звук чату на всіх пристроях: натиснули — почули й зберегли. */
export function ChatSound({ conversationId, value, onSaved, onClose }: { conversationId: number; value: NotifySound | null; onSaved: () => void; onClose: () => void }) {
    const toast = useToast();
    const [chosen, setChosen] = useState<NotifySound | 'default'>(value ?? 'default');
    const pick = async (sound: NotifySound | 'default'): Promise<void> => {
        const before = chosen;
        setChosen(sound);
        // «Як для всіх» на комп’ютері — звук самої системи, тож програти його тут не можна.
        if (sound !== 'default') playNotifySound(sound, true);
        try {
            await api('PUT', `/api/v1/site/messages/${conversationId}/sound`, { sound });
            onSaved();
        } catch (e) {
            setChosen(before);
            toast((e as Error).message, 'error');
        }
    };
    return (
        <Modal title="Звук чату" onClose={onClose}>
            <p className="mb-3 text-sm text-ink/70">Діє на всіх ваших пристроях. Натисніть, щоб почути.</p>
            <div role="radiogroup" aria-label="Звук чату" className="grid gap-1">
                {(['default', ...NOTIFY_SOUNDS] as const).map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={chosen === s} onClick={() => void pick(s)} className={`flex min-h-10 items-center rounded-xl px-3 text-left text-sm text-ink ${chosen === s ? 'bg-ink/10' : 'hover:bg-ink/5'}`}>
                        <span className="flex-1">{LABELS[s]}</span>
                        {chosen === s && <Check size={16} />}
                    </button>
                ))}
            </div>
        </Modal>
    );
}
