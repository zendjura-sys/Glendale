import { Link } from '@inertiajs/react';
import { compactNumber } from '@/lib/format';
import { tr } from '@/lib/i18n';

/** Bento-лічильники: 4 рівні комірки (Аудіо завжди з цифрою, навіть 0). */
export function ProfileBentoStats({
    stats,
    audio,
    isSelf,
    photosHref,
}: {
    stats: { friends: number; posts: number; photos: number; thanks?: number };
    audio?: { tracks: number; href: string } | null;
    isSelf: boolean;
    photosHref?: string | null;
}) {
    const cells: {
        key: string;
        label: string;
        value: number;
        href?: string;
    }[] = [
        {
            key: 'posts',
            label: tr('Записи'),
            value: stats?.posts ?? 0,
            href: '#wall',
        },
        {
            key: 'friends',
            label: tr('Друзі'),
            value: stats?.friends ?? 0,
            href: isSelf ? '/friends' : undefined,
        },
        {
            key: 'photos',
            label: tr('Фото'),
            value: stats?.photos ?? 0,
            href: photosHref ?? undefined,
        },
        {
            key: 'audio',
            label: tr('Аудіо'),
            value: audio?.tracks ?? 0,
            href: audio?.href,
        },
    ];

    return (
        <nav aria-label={tr('Розділи профілю')} className="gc-ph-stats">
            {cells.map((t) => {
                const body = (
                    <>
                        <strong>{compactNumber(t.value)}</strong>
                        <span>{t.label}</span>
                    </>
                );

                if (!t.href) return <span key={t.key}>{body}</span>;

                return t.href.startsWith('#') ? (
                    <a key={t.key} href={t.href}>
                        {body}
                    </a>
                ) : (
                    <Link key={t.key} href={t.href}>
                        {body}
                    </Link>
                );
            })}
            {(stats?.thanks ?? 0) > 0 && (
                <span>
                    <strong>{compactNumber(stats.thanks ?? 0)}</strong>
                    <span>{tr('Подяки')}</span>
                </span>
            )}
        </nav>
    );
}
