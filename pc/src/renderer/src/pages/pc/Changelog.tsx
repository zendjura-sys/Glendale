import { useState } from 'react';
import { Button, Loading, PageHeader, useSite } from '@/components/kit';

const SITE = 'https://gamecon.online';
type Release = {
    id: string;
    date: string;
    title: string;
    cards: { title: string; text: string; image: string | null; on: string[] }[];
    more: { text: string; on: string[] }[];
};

/** «Що нового»: та сама історія, що на сайті й в Android, — лише те, що є в програмі або скрізь. */
export function ChangelogPage() {
    const { data, error } = useSite<{ entries: Release[] }>('/api/v1/changelog?on=pc');
    return (
        <div className="flex h-full flex-col">
            <PageHeader title="Що нового" subtitle="Зміни в програмі для ПК, від нових до старих" />
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <div className="mx-auto max-w-3xl space-y-9">
                    {!data && <Loading error={error} id="pc.Changelog" like="posts" />}
                    {data?.entries.map((r) => <ReleaseNotes key={r.id} release={r} />)}
                    <Button onClick={() => window.open(`${SITE}/changelog`)}>Уся історія на сайті</Button>
                </div>
            </div>
        </div>
    );
}

function ReleaseNotes({ release }: { release: Release }) {
    const [broken, setBroken] = useState<string[]>([]);
    return (
        <section aria-labelledby={`r-${release.id}`}>
            <p className="text-xs text-white/70">{new Date(`${release.date}T12:00:00Z`).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
            <h2 id={`r-${release.id}`} className="text-lg font-semibold">
                {release.title || 'Оновлення'}
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {release.cards.map((c) => (
                    <div key={c.title} className="pc-card overflow-hidden">
                        {c.image && !broken.includes(c.image) && (
                            <img src={`${SITE}${c.image}`} alt="" loading="lazy" onError={() => setBroken((b) => [...b, c.image!])} className="aspect-video w-full object-cover" />
                        )}
                        <div className="p-3.5">
                            <h3 className="font-semibold">{c.title}</h3>
                            <p className="mt-1 text-sm leading-relaxed text-white/80">{c.text}</p>
                        </div>
                    </div>
                ))}
            </div>
            {release.more.length > 0 && (
                <ul className="pc-card mt-3 divide-y divide-white/10 px-4">
                    {release.more.map((m) => (
                        <li key={m.text} className="py-3 text-sm leading-relaxed text-white/85">
                            {m.text}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
