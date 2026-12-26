import { Mic, Send, X } from 'lucide-react';
import { useState } from 'react';
import { Button, useToast } from '@/components/kit';
import { useVoiceRecorder } from '@/hooks/use-voice-recorder';
import { api } from '@/lib/api';

/** Мій дзвінок лишився без відповіді: коротке голосове в той самий чат. Запис починається лише з натискання. */
export function MissedCallVoice({ conversationId, onSent }: { conversationId: number; onSent: () => void }) {
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const send = async (note: { blob: Blob; duration: number; waveform: number[] } | null): Promise<void> => {
        if (!note) return;
        setBusy(true);
        const type = note.blob.type.split(';')[0] || 'audio/webm';
        try {
            await api('POST', `/api/v1/messages/${conversationId}`, {
                __form: true,
                fields: { voice_duration: note.duration, voice_waveform: JSON.stringify(note.waveform) },
                files: [{ field: 'voice', name: type === 'audio/webm' ? 'voice.webm' : 'voice.ogg', type, data: await note.blob.arrayBuffer() }],
            });
            onSent();
        } catch (e) {
            toast((e as Error).message, 'error');
        }
        setBusy(false);
    };
    const voice = useVoiceRecorder((note) => void send(note));
    if (!voice.recording)
        return (
            <Button small disabled={busy} onClick={() => void voice.start().catch(() => toast('Програма не має доступу до мікрофона. Дозвольте його в налаштуваннях комп’ютера.', 'error'))}>
                <Mic size={14} /> {busy ? 'Надсилаємо…' : 'Залишити голосове'}
            </Button>
        );
    return (
        <div className="flex items-center gap-2 text-sm text-ink">
            <span className="size-2 rounded-full bg-rose-500" aria-hidden />
            <span className="tabular-nums" aria-label="Тривалість запису">
                {Math.floor(voice.elapsed / 60)}:{String(voice.elapsed % 60).padStart(2, '0')}
            </span>
            <Button small onClick={voice.cancel}>
                <X size={14} /> Скасувати
            </Button>
            <Button small tone="primary" onClick={() => void voice.stop().then(send)}>
                <Send size={14} /> Надіслати
            </Button>
        </div>
    );
}
