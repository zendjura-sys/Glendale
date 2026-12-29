import { Head } from '@inertiajs/react';
import {
    Clapperboard,
    Compass,
    Crown,
    Feather,
    Gamepad2,
    Globe,
    Heart,
    Layers,
    Music2,
    Sparkles,
    Swords,
    UserPlus,
    UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/gc/admin';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

type Option = { id: string; name: string; description: string; icon: string };

const ICONS: Record<string, LucideIcon> = {
    globe: Globe,
    'user-plus': UserPlus,
    crown: Crown,
    'gamepad-2': Gamepad2,
    sparkles: Sparkles,
    compass: Compass,
    clapperboard: Clapperboard,
    feather: Feather,
    layers: Layers,
    'music-2': Music2,
    'users-round': UsersRound,
    swords: Swords,
    heart: Heart,
};

/** «Сайт чужими очима»: кого показати. Далі — весь сайт, угорі смуга з виходом. */
export default function AdminViewAs({ options }: { options: Option[] }) {
    const [busy, setBusy] = useState(false);
    const start = (kind: string) => {
        setBusy(true);
        api<{ url: string }>('POST', '/admin/view-as', { kind })
            // Повне завантаження: збережені наперед сторінки ще ваші.
            .then((r) => window.location.assign(r.url))
            .catch((e: unknown) => {
                setBusy(false);
                toast.error(
                    e instanceof Error ? e.message : tr('Не вдалося відкрити.'),
                );
            });
    };

    return (
        <>
            <Head title={tr('Сайт чужими очима — Адмін-панель')} />
            <PageHeader
                title={tr('Сайт чужими очима')}
                description={tr(
                    'Виберіть, ким побути. Дані зразкові, змінити нічого не можна, у чужі акаунти ми не заходимо. Вийти можна зі смуги вгорі сторінки.',
                )}
            />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {options.map((option) => {
                    const Icon = ICONS[option.icon] ?? Layers;

                    return (
                        <button
                            key={option.id}
                            type="button"
                            disabled={busy}
                            onClick={() => start(option.id)}
                            className="gc-solid flex items-start gap-3 rounded-2xl p-4 text-left transition hover:bg-(--gc-l2) disabled:opacity-60"
                        >
                            <Icon className="mt-0.5 size-5 shrink-0" />
                            <span>
                                <span className="block font-semibold">
                                    {tr(option.name)}
                                </span>
                                <span className="mt-0.5 block text-sm text-(--gc-text-2)">
                                    {tr(option.description)}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>
        </>
    );
}
