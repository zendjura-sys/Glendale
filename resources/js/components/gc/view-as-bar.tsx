import { router } from '@inertiajs/react';
import { Eye } from 'lucide-react';
import { useEffect, useState } from 'react';
import { tr } from '@/lib/i18n';

type ViewAs = { name: string; username: string | null } | null | undefined;

/** Адміністратор дивиться сайт чужими очима: смуга над будь-якою сторінкою, зокрема гостьовою. */
export function ViewAsBar({ initial }: { initial: ViewAs }) {
    const [viewAs, setViewAs] = useState(initial);
    useEffect(
        () =>
            router.on('navigate', (e) => setViewAs(e.detail.page.props.viewAs)),
        [],
    );

    // Місце під смугу для шапки й бічного меню — у shell.css.
    const on = Boolean(viewAs);
    useEffect(() => {
        document.documentElement.toggleAttribute('data-view-as', on);
    }, [on]);

    if (!viewAs) return null;

    return (
        <div
            role="status"
            className="fixed inset-x-0 top-0 z-[300] flex h-(--gc-view-as) items-center justify-center gap-x-4 bg-amber-300 px-4 text-sm font-medium text-black"
        >
            <span className="flex min-w-0 items-center gap-2">
                <Eye className="size-4 shrink-0" />
                <span className="truncate">
                    {viewAs.username
                        ? tr(
                              'Ви бачите сайт очима {name} (@{username}). Лише перегляд.',
                              { name: viewAs.name, username: viewAs.username },
                          )
                        : tr('Ви дивитесь як «{name}». Лише перегляд.', {
                              name: viewAs.name,
                          })}
                </span>
            </span>
            {/* Звичайні посилання: сторінка відкривається наново, без збережених копій чужого вигляду. */}
            {!viewAs.username && (
                <a href="/admin/view-as" className="py-3 underline">
                    {tr('Змінити')}
                </a>
            )}
            <a href="/view-as/stop" className="py-3 font-bold underline">
                {tr('Вийти')}
            </a>
        </div>
    );
}
