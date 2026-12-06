import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

/** Скін профілю — той самий каталог і замки, що на сайті (GET/PUT /settings/profile-skin). */
export type ProfileSkin = {
    id: string;
    name: string;
    image: string | null;
    thumb: string | null;
    track: string | null;
    colors: string[];
    pattern: string;
    header: string | null;
    unlock: 'free' | 'level' | 'plus';
    level: number | null;
    locked: boolean;
};

type Catalog = { skins: ProfileSkin[]; selected: string | null; level: number; music: boolean; listen: boolean; autoplay: boolean };

/** Як відкрити закритий скін. */
export function skinLockHint(skin: Pick<ProfileSkin, 'unlock' | 'level'>): string {
    return skin.unlock === 'plus' ? 'У GameCon+' : `З ${skin.level ?? 0} рівня профілю`;
}

export function ProfileSkinPicker() {
    const [data, setData] = useState<Catalog | null>(null);
    useEffect(() => {
        api<Catalog>('GET', '/api/v1/site/settings/profile-skin')
            .then(setData)
            .catch(() => setData(null));
    }, []);
    if (!data) return null;
    const pick = (id: string | null): void => {
        const prev = data.selected;
        setData({ ...data, selected: id });
        api('PUT', '/api/v1/site/settings/profile-skin', { skin: id }).catch(() => setData((d) => (d ? { ...d, selected: prev } : d)));
    };
    const setMusic = (key: 'music' | 'listen' | 'autoplay', value: boolean): void => {
        setData({ ...data, [key]: value });
        api('PUT', '/api/v1/site/settings/profile-skin', { [key]: value }).catch(() => setData((d) => (d ? { ...d, [key]: !value } : d)));
    };
    const toggles = [
        ['music', 'Музика скіна на моїй сторінці', data.music],
        ['listen', 'Слухати музику скінів інших', data.listen],
        ...(data.listen ? [['autoplay', 'Автоплей музики скінів', data.autoplay] as const] : []),
    ] as const;
    return (
        <div>
            <p className="mb-2 text-xs text-white/40">Кольори сторінки, візерунок і живий банер. Ваш рівень: {data.level}</p>
            <div role="radiogroup" aria-label="Скін профілю" className="grid grid-cols-4 gap-1.5">
                <button
                    type="button"
                    role="radio"
                    aria-checked={data.selected === null}
                    onClick={() => pick(null)}
                    className={`h-20 rounded-xl px-2.5 py-2 text-left text-xs ring-1 ${data.selected === null ? 'bg-[#6b8afd]/20 ring-[#6b8afd]/40' : 'text-white/65 ring-white/5 hover:bg-white/5'}`}
                >
                    Без скіна
                </button>
                {data.skins.map((s) => (
                    <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={data.selected === s.id}
                        aria-disabled={s.locked}
                        title={s.locked ? skinLockHint(s) : undefined}
                        onClick={() => !s.locked && pick(s.id)}
                        style={{ backgroundImage: `linear-gradient(135deg, ${s.colors.join(', ')})` }}
                        className={`relative flex h-20 flex-col justify-end overflow-hidden rounded-xl px-2.5 py-2 text-left text-xs font-medium ring-1 ${data.selected === s.id ? 'ring-2 ring-white' : 'ring-white/5'} ${s.locked ? 'cursor-not-allowed' : ''}`}
                    >
                        {s.thumb && <img src={s.thumb} alt="" loading="lazy" draggable={false} className="absolute inset-0 h-full w-full object-cover" />}
                        <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                        {s.locked && <span className="absolute inset-0 bg-black/45" />}
                        <span className="relative drop-shadow">
                            {s.name}
                            {s.track !== null ? ' ♪' : ''}
                        </span>
                        {s.locked && <span className="relative text-[10px] text-white/80">{skinLockHint(s)}</span>}
                    </button>
                ))}
            </div>
            {data.skins.some((s) => s.track !== null) && (
                <div className="mt-3 space-y-1.5">
                    {toggles.map(([key, label, on]) => (
                        <label key={key} className="flex cursor-pointer items-center gap-2.5 text-sm">
                            <input type="checkbox" checked={on} onChange={(e) => setMusic(key, e.target.checked)} className="accent-[#22d3ee]" />
                            {label}
                        </label>
                    ))}
                </div>
            )}
        </div>
    );
}
