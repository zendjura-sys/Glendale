import { MicOff, Play, Upload, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ListSkeleton } from '@/components/gc/skeletons';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { SettingsSwitch } from '@/layouts/settings/layout';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
    playJoinSound,
    setMutedHint,
    setSoundsOff,
    useVoiceSettings,
} from '@/lib/voice';

type JoinSounds = {
    choice: string | null;
    own: { id: number; url: string } | null;
    sounds: { id: string; name: string; emoji: string; url: string }[];
    can_upload: boolean;
};

/** Мій звук входу в голосові кімнати: набір, свій файл або тиша. Тут же — не чути чужих. */
export function JoinSoundDialog({
    open,
    onOpenChange,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const [data, setData] = useState<JoinSounds | null>(null);
    const [busy, setBusy] = useState(false);
    const file = useRef<HTMLInputElement>(null);
    const settings = useVoiceSettings();

    const run = async (request: () => Promise<JoinSounds>, play = false) => {
        setBusy(true);
        try {
            const next = await request();
            setData(next);
            const url =
                next.choice === 'own'
                    ? next.own?.url
                    : next.sounds.find((s) => s.id === next.choice)?.url;
            if (play && url) playJoinSound(url);
        } catch (e) {
            toast.error(
                e instanceof Error
                    ? e.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        } finally {
            setBusy(false);
        }
    };
    useEffect(() => {
        if (open) void run(() => api('GET', '/voice/join-sound'));
    }, [open]);

    const choose = (choice: string | null) =>
        void run(() => api('PUT', '/voice/join-sound', { choice }), true);
    const upload = (picked: File) => {
        const form = new FormData();
        form.append('file', picked);
        void run(() => api('POST', '/voice/join-sound', form), true);
    };
    const options = data
        ? [
              { id: null, name: tr('Без звуку'), emoji: null },
              ...data.sounds.map((s) => ({ ...s, name: tr(s.name) })),
              ...(data.own
                  ? [{ id: 'own', name: tr('Свій звук'), emoji: '🎙️' }]
                  : []),
          ]
        : [];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogTitle>{tr('Звук входу')}</DialogTitle>
                <DialogDescription>
                    {tr(
                        'Його чують у голосовій кімнаті, коли ви заходите. Не частіше ніж раз на хвилину, у тихих кімнатах — ніколи.',
                    )}
                </DialogDescription>
                {!data ? (
                    <ListSkeleton rows={3} card={false} />
                ) : (
                    <div
                        role="group"
                        aria-label={tr('Звук входу')}
                        className="grid grid-cols-2 gap-2"
                    >
                        {options.map((o) => (
                            <button
                                key={o.id ?? 'none'}
                                type="button"
                                disabled={busy}
                                aria-pressed={data.choice === o.id}
                                onClick={() => choose(o.id)}
                                className={cn(
                                    'flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium',
                                    data.choice === o.id
                                        ? 'gc-on'
                                        : 'gc-solid-2',
                                )}
                            >
                                {o.emoji ? (
                                    <span aria-hidden>{o.emoji}</span>
                                ) : (
                                    <VolumeX className="size-4 shrink-0" />
                                )}
                                <span className="min-w-0 flex-1 truncate">
                                    {o.name}
                                </span>
                                {o.id !== null && (
                                    <Play
                                        aria-hidden
                                        className="size-3.5 shrink-0 opacity-60"
                                    />
                                )}
                            </button>
                        ))}
                    </div>
                )}
                {data?.can_upload && (
                    <div>
                        <input
                            ref={file}
                            type="file"
                            accept="audio/*"
                            className="hidden"
                            onChange={(e) => {
                                const picked = e.target.files?.[0];
                                e.target.value = '';
                                if (picked) upload(picked);
                            }}
                        />
                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => file.current?.click()}
                                className="gc-solid-2 inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium"
                            >
                                <Upload className="size-4" />
                                {data.own
                                    ? tr('Замінити свій звук')
                                    : tr('Додати свій звук')}
                            </button>
                            {data.own && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                        void run(() =>
                                            api('DELETE', '/voice/join-sound'),
                                        )
                                    }
                                    className="h-11 rounded-xl px-3 text-sm text-(--gc-text-2) hover:text-(--gc-text)"
                                >
                                    {tr('Видалити')}
                                </button>
                            )}
                        </div>
                        <p className="mt-2 text-xs text-(--gc-text-2)">
                            {tr(
                                'Візьмемо перші 2 секунди й вирівняємо гучність.',
                            )}
                        </p>
                    </div>
                )}
                <SettingsSwitch
                    icon={<Volume2 />}
                    label={tr('Чути звуки інших людей')}
                    checked={!settings.sounds_off}
                    onChange={(on) => setSoundsOff(!on)}
                />
                <SettingsSwitch
                    icon={<MicOff />}
                    label={tr('Підказувати «Вас не чути»')}
                    hint={tr(
                        'Коли ви говорите з вимкненим мікрофоном. Звук лишається на вашому пристрої.',
                    )}
                    checked={settings.muted_hint}
                    onChange={setMutedHint}
                />
            </DialogContent>
        </Dialog>
    );
}
