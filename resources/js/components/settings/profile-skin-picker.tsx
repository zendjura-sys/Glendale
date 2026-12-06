import { Link } from '@inertiajs/react';
import { Check, Crown, Lock, Palette } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Skin = {
    id: string;
    name: string;
    image: string | null;
    thumb: string | null;
    colors: string[];
    pattern: string;
    header: string | null;
    unlock: 'free' | 'level' | 'plus';
    level: number | null;
    locked: boolean;
};

type Catalog = { skins: Skin[]; selected: string | null; level: number };

/** Як відкрити закритий скін. */
export function skinLockHint(skin: Skin): string {
    return skin.unlock === 'plus'
        ? tr('У GameCon+')
        : tr('З {n} рівня профілю', { n: skin.level ?? 0 });
}

/**
 * «Скін профілю»: кольори сторінки, візерунок і анімований банер.
 * Частина — усім, частина — за рівень профілю (досягнення), частина — у GameCon+.
 */
export function ProfileSkinPicker() {
    const [data, setData] = useState<Catalog | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        api<Catalog>('GET', '/settings/profile-skin')
            .then(setData)
            .catch(() => setData(null));
    }, []);

    if (!data) return null;
    const pick = (id: string | null) => {
        setError(null);
        const prev = data.selected;
        setData({ ...data, selected: id });
        api('PUT', '/settings/profile-skin', { skin: id }).catch((e) => {
            setData((d) => (d ? { ...d, selected: prev } : d));
            setError(
                e instanceof Error ? e.message : tr('Не вдалося змінити скін.'),
            );
        });
    };

    return (
        <div className="gc-row py-3" data-profile-skins>
            <div className="flex items-center gap-4">
                <span className="flex shrink-0 text-white/50 [&_svg]:size-[18px]">
                    <Palette />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[15px] text-white">
                        {tr('Скін профілю')}
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-white/50">
                        {tr(
                            'Кольори сторінки, візерунок і анімований банер. Ваш рівень: {n}',
                            { n: data.level },
                        )}
                    </span>
                </span>
            </div>
            <div
                role="radiogroup"
                aria-label={tr('Скін профілю')}
                className="mt-3 grid grid-cols-2 gap-2 pl-[34px] sm:grid-cols-4"
            >
                <button
                    type="button"
                    role="radio"
                    aria-checked={data.selected === null}
                    onClick={() => pick(null)}
                    className={cn(
                        'flex h-24 flex-col justify-end rounded-xl bg-white/[0.05] p-2.5 text-left text-xs text-white/75 ring-1',
                        data.selected === null
                            ? 'ring-primary'
                            : 'ring-white/[0.06] hover:ring-white/20',
                    )}
                >
                    {tr('Без скіна')}
                </button>
                {data.skins.map((skin) => {
                    const on = data.selected === skin.id;

                    return (
                        <button
                            key={skin.id}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            aria-disabled={skin.locked}
                            title={skin.locked ? skinLockHint(skin) : undefined}
                            onClick={() => !skin.locked && pick(skin.id)}
                            className={cn(
                                'relative flex h-24 flex-col justify-end overflow-hidden rounded-xl p-2.5 text-left text-xs font-medium text-white ring-1',
                                on
                                    ? 'ring-2 ring-primary'
                                    : 'ring-white/[0.06] hover:ring-white/20',
                                skin.locked && 'cursor-not-allowed',
                            )}
                            style={{
                                backgroundImage: `linear-gradient(135deg, ${skin.colors.join(', ')})`,
                            }}
                        >
                            {/* Частина картинки скіна — щоб було видно, яким стане профіль. */}
                            {skin.thumb && (
                                <img
                                    src={skin.thumb}
                                    alt=""
                                    loading="lazy"
                                    className="absolute inset-0 size-full object-cover"
                                />
                            )}
                            <span
                                aria-hidden
                                className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent"
                            />
                            {skin.locked && (
                                <span className="absolute inset-0 bg-black/45" />
                            )}
                            <span className="relative flex items-center gap-1 drop-shadow">
                                {on && <Check className="size-3.5" />}
                                {skin.name}
                            </span>
                            {skin.locked ? (
                                <span className="relative mt-0.5 flex items-center gap-1 text-[11px] text-white/80">
                                    {skin.unlock === 'plus' ? (
                                        <Crown className="size-3" />
                                    ) : (
                                        <Lock className="size-3" />
                                    )}
                                    {skinLockHint(skin)}
                                </span>
                            ) : (
                                skin.header && (
                                    <span className="relative mt-0.5 text-[11px] text-white/80">
                                        {tr('Живий банер')}
                                    </span>
                                )
                            )}
                        </button>
                    );
                })}
            </div>
            {error && (
                <p
                    role="alert"
                    className="mt-2 pl-[34px] text-sm text-rose-300"
                >
                    {error}{' '}
                    {error.includes('GameCon+') && (
                        <Link href="/plus" className="text-primary underline">
                            {tr('Що таке GameCon+')}
                        </Link>
                    )}
                </p>
            )}
        </div>
    );
}
