import { Head } from '@inertiajs/react';

import { Discussions } from '@/components/discussions/discussions';
import { tr } from '@/lib/i18n';

/** «Обговорення»: загальний розділ — кіно, серіали, аніме, ігри, музика, техніка й усе інше. */
export default function DiscussionsPage({
    familyForum = false,
}: {
    familyForum?: boolean;
}) {
    const title = familyForum ? 'GameCon Family' : tr('Обговорення');
    return (
        <>
            <Head title={title} />
            <div className="mx-auto max-w-4xl space-y-3.5">
                <section className="gc-page-head px-1 pt-2">
                    <h1 className="gc-page-title">{title}</h1>
                    <p className="mt-1 text-sm text-white/60">
                        {familyForum
                            ? tr(
                                  'Відкритий форум сімей. Пишіть від свого імені, додавайте картки сімей і домовляйтеся про спільні справи.',
                              )
                            : tr(
                                  'Фільми, серіали, аніме, ігри, сервери, музика — питайте, сперечайтесь, радьте.',
                              )}
                    </p>
                </section>
                <Discussions key={title} familyForum={familyForum} />
            </div>
        </>
    );
}
