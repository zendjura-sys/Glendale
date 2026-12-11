import { usePage } from '@inertiajs/react';
import { Gamepad2, Phone, Play, Trash2, Upload, Users } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { NOTIFY_SOUNDS, playCategorySound } from '@/lib/sounds';
import type { CategorySound, NotifyCategory } from '@/lib/sounds';

type State = {
    sounds: Record<NotifyCategory, CategorySound>;
    file: string | null;
};

const CATEGORIES: { key: NotifyCategory; label: string; icon: typeof Users }[] =
    [
        {
            key: 'game',
            label: tr('Друг у грі, паті, ігровий вечір'),
            icon: Gamepad2,
        },
        { key: 'family', label: tr('Сім’я: події, зміни, звіти'), icon: Users },
        { key: 'call', label: tr('Дзвінки й пропущені'), icon: Phone },
    ];

const LABELS: Record<CategorySound, string> = {
    default: tr('Як усі'),
    off: tr('Без звуку'),
    soft: tr('Дзвіночок'),
    pixel: tr('8-біт'),
    arcade: tr('Монетка'),
    drop: tr('Крапля'),
    custom: tr('Свій файл'),
};

/** Свої звуки за категоріями й свій короткий файл (до 300 КБ). */
export function NotifyCategorySounds() {
    const user = usePage().props.auth.user;
    const [state, setState] = useState<State>({
        sounds: {
            game: user?.notify_sounds?.game ?? 'default',
            family: user?.notify_sounds?.family ?? 'default',
            call: user?.notify_sounds?.call ?? 'default',
        },
        file: user?.notify_sound_file ?? null,
    });
    const input = useRef<HTMLInputElement>(null);
    const options: CategorySound[] = [
        'default',
        ...NOTIFY_SOUNDS,
        ...(state.file ? (['custom'] as const) : []),
    ];
    const preview = (category: NotifyCategory, next = state) =>
        playCategorySound(
            category,
            {
                notify_sound: user?.notify_sound,
                notify_sounds: next.sounds,
                notify_sound_file: next.file,
            },
            true,
        );

    const choose = async (category: NotifyCategory, sound: CategorySound) => {
        const next = {
            ...state,
            sounds: { ...state.sounds, [category]: sound },
        };
        setState(next);
        preview(category, next);
        try {
            setState(
                await api<State>('PATCH', '/settings/notify-sounds', {
                    [category]: sound,
                }),
            );
        } catch (error) {
            toast.error((error as Error).message);
            setState(state);
        }
    };

    const upload = async (file: File) => {
        const form = new FormData();
        form.append('file', file);
        try {
            setState(
                await api<State>('POST', '/settings/notify-sound-file', form),
            );
            toast.success(
                tr('Свій звук завантажено — оберіть його для категорії.'),
            );
        } catch (error) {
            toast.error((error as Error).message);
        }
    };

    return (
        <div className="space-y-3 px-4 py-3">
            {CATEGORIES.map(({ key, label, icon: Icon }) => (
                <div key={key} className="flex flex-wrap items-center gap-2">
                    <Icon className="size-4 text-white/60" />
                    <span className="min-w-40 flex-1 text-sm text-white/85">
                        {label}
                    </span>
                    <select
                        value={state.sounds[key]}
                        onChange={(event) =>
                            void choose(
                                key,
                                event.target.value as CategorySound,
                            )
                        }
                        aria-label={label}
                        className="h-9 rounded-control bg-white/[0.06] px-2 text-sm text-white ring-1 ring-white/10 [&>option]:bg-[#11141f]"
                    >
                        {options.map((sound) => (
                            <option key={sound} value={sound}>
                                {LABELS[sound]}
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        onClick={() => preview(key)}
                        aria-label={tr('Прослухати')}
                        className="inline-flex size-9 items-center justify-center rounded-full bg-white/[0.06] text-white/80 ring-1 ring-white/10 hover:bg-white/10"
                    >
                        <Play className="size-4" />
                    </button>
                </div>
            ))}
            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
                <input
                    ref={input}
                    type="file"
                    accept="audio/mpeg,audio/ogg,audio/wav,audio/mp4,audio/aac,.mp3,.ogg,.wav,.m4a"
                    className="hidden"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void upload(file);
                        event.target.value = '';
                    }}
                />
                <button
                    type="button"
                    onClick={() => input.current?.click()}
                    className="inline-flex h-9 items-center gap-2 rounded-full bg-white/[0.06] px-3 text-sm text-white/85 ring-1 ring-white/10 hover:bg-white/10"
                >
                    <Upload className="size-4" />
                    {state.file
                        ? tr('Замінити свій звук')
                        : tr('Завантажити свій звук')}
                </button>
                {state.file && (
                    <button
                        type="button"
                        onClick={async () => {
                            try {
                                setState(
                                    await api<State>(
                                        'DELETE',
                                        '/settings/notify-sound-file',
                                    ),
                                );
                            } catch (error) {
                                toast.error((error as Error).message);
                            }
                        }}
                        className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm text-white/60 hover:text-red-300"
                    >
                        <Trash2 className="size-4" />
                        {tr('Прибрати')}
                    </button>
                )}
                <span className="w-full text-xs text-white/45">
                    {tr('Короткий сигнал: mp3, ogg, wav чи m4a до 300 КБ.')}
                </span>
            </div>
        </div>
    );
}
