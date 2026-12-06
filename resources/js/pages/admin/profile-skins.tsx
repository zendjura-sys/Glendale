import { Head, router } from '@inertiajs/react';
import { Music2, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/gc/admin';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { tr } from '@/lib/i18n';

type Skin = {
    id: string;
    name: string;
    thumb: string;
    track: {
        title: string | null;
        url: string;
        updated_at: string | null;
    } | null;
};

/** Адмінка → Музика скінів: трек до кожного скіна профілю (mp3/ogg/m4a до 20 МБ). */
export default function ProfileSkinsAdmin({
    skins,
    listeners,
}: {
    skins: Skin[];
    listeners: number;
}) {
    return (
        <>
            <Head title={tr('Музика скінів')} />
            <PageHeader
                title={tr('Музика скінів')}
                description={tr(
                    'Саундтрек до скіна профілю. Грає гостям сторінки, якщо власник увімкнув «Музика скіна». Увімкнули: {n}. Права на трек — за адміністрацією.',
                    { n: listeners },
                )}
            />
            <div className="grid gap-3 md:grid-cols-2">
                {skins.map((skin) => (
                    <SkinRow key={skin.id} skin={skin} />
                ))}
            </div>
        </>
    );
}

function SkinRow({ skin }: { skin: Skin }) {
    const [title, setTitle] = useState(skin.track?.title ?? '');
    const [file, setFile] = useState<File | null>(null);
    const [busy, setBusy] = useState(false);
    const upload = () => {
        if (!file) return;
        setBusy(true);
        router.post(
            `/admin/profile-skins/${skin.id}/track`,
            { file, title },
            {
                forceFormData: true,
                preserveScroll: true,
                onFinish: () => {
                    setBusy(false);
                    setFile(null);
                },
            },
        );
    };

    return (
        <div
            className="gc-solid flex gap-3 rounded-2xl p-3"
            data-skin={skin.id}
        >
            <img
                src={skin.thumb}
                alt=""
                className="h-24 w-16 shrink-0 rounded-xl object-cover"
            />
            <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2">
                    <span className="font-medium">{skin.name}</span>
                    {skin.track ? (
                        <span className="flex items-center gap-1 text-xs text-emerald-300">
                            <Music2 className="size-3.5" />
                            {tr('Є трек')}
                        </span>
                    ) : (
                        <span className="text-xs text-white/40">
                            {tr('Без треку')}
                        </span>
                    )}
                </div>
                {skin.track && (
                    <audio
                        controls
                        preload="none"
                        src={skin.track.url}
                        className="h-8 w-full"
                    />
                )}
                <div className="flex flex-wrap items-center gap-2">
                    <Input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={tr('Назва треку (необов’язково)')}
                        aria-label={tr('Назва треку')}
                        className="h-8 min-w-0 flex-1"
                    />
                    <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 text-xs hover:bg-white/10">
                        <Upload className="size-3.5" />
                        {file ? file.name.slice(0, 18) : tr('Файл')}
                        <input
                            type="file"
                            accept="audio/*"
                            className="sr-only"
                            onChange={(e) =>
                                setFile(e.target.files?.[0] ?? null)
                            }
                        />
                    </label>
                </div>
                <div className="flex gap-2">
                    <Button size="sm" disabled={!file || busy} onClick={upload}>
                        {skin.track ? tr('Замінити трек') : tr('Завантажити')}
                    </Button>
                    {skin.track &&
                        !file &&
                        title !== (skin.track.title ?? '') && (
                            <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                    router.put(
                                        `/admin/profile-skins/${skin.id}/track`,
                                        { title },
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                {tr('Зберегти назву')}
                            </Button>
                        )}
                    {skin.track && (
                        <Button
                            size="sm"
                            variant="ghost"
                            aria-label={tr('Прибрати трек')}
                            onClick={() =>
                                confirm(
                                    tr('Прибрати трек скіна «{name}»?', {
                                        name: skin.name,
                                    }),
                                ) &&
                                router.delete(
                                    `/admin/profile-skins/${skin.id}/track`,
                                    { preserveScroll: true },
                                )
                            }
                        >
                            <Trash2 className="size-4" />
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}
