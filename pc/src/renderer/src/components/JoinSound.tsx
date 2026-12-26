import { Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

type State = { choice: string | null; own: { id: number; url: string } | null; sounds: { id: string; name: string; emoji: string; url: string }[] };

export function playSound(url: string, volume = 100): void {
    const sound = new Audio(url);
    sound.volume = Math.min(1, volume / 100) * 0.7;
    void sound.play().catch(() => undefined);
}

/** Посилання на звук входу з підписаних сервером даних учасника LiveKit. */
export function joinSoundOf(metadata: string | undefined): string | null {
    try {
        const url = (JSON.parse(metadata || '{}') as { join_sound?: unknown }).join_sound;
        return typeof url === 'string' ? url : null;
    } catch {
        return null;
    }
}

/** Мій звук входу. Свій файл додають на сайті чи в застосунку, тут його можна вибрати. */
export function JoinSoundPicker() {
    const [state, setState] = useState<State | null>(null);
    useEffect(() => {
        api<State>('GET', '/api/v1/voice/join-sound')
            .then(setState)
            .catch(() => undefined);
    }, []);
    if (!state) return null;
    const url = state.choice === 'own' ? state.own?.url : state.sounds.find((s) => s.id === state.choice)?.url;
    return (
        <label className="flex items-center gap-2">
            <span className="flex-1">Мій звук входу</span>
            <select
                className="rounded-lg bg-white/[0.07] px-2 py-1"
                value={state.choice ?? ''}
                onChange={(e) =>
                    void api<State>('PUT', '/api/v1/voice/join-sound', { choice: e.target.value || null })
                        .then(setState)
                        .catch(() => undefined)
                }
            >
                <option value="">Без звуку</option>
                {state.sounds.map((s) => (
                    <option key={s.id} value={s.id}>
                        {s.name}
                    </option>
                ))}
                {state.own && <option value="own">Свій звук</option>}
            </select>
            {url && (
                <button type="button" aria-label="Прослухати" className="rounded-lg bg-white/[0.07] p-1.5 hover:bg-white/15" onClick={() => playSound(url)}>
                    <Play size={12} />
                </button>
            )}
        </label>
    );
}
