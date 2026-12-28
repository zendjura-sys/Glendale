import { Head, Link } from '@inertiajs/react';
import { ChevronRight } from 'lucide-react';
import { CenterMark } from '@/components/settings/center-mark';
import { useSettingsGroups } from '@/components/settings/sections';
import { tr } from '@/lib/i18n';

/** Усі розділи налаштувань одним екраном: на телефоні — список, на ширшому — дві колонки. */
export default function SettingsHome() {
    return (
        <>
            <Head title={tr('Налаштування')} />
            <div className="gap-6 space-y-7 md:columns-2 md:space-y-0">
                {useSettingsGroups().map((group) => (
                    <section
                        key={group.title}
                        className="break-inside-avoid md:pb-7"
                    >
                        <h2 className="mb-2.5 flex items-center gap-3 px-1">
                            <CenterMark center={group.key} />
                            <span className="min-w-0">
                                <span className="block text-base leading-tight font-semibold text-white">
                                    {group.title}
                                </span>
                                <span className="block text-[13px] text-white/50">
                                    {group.brand}
                                </span>
                            </span>
                        </h2>
                        <div className="gc-group overflow-hidden p-1.5">
                            {group.items.map(
                                ({ title, description, href, icon: Icon }) => (
                                    <Link
                                        key={href}
                                        href={href}
                                        className="flex min-h-14 items-center gap-3.5 rounded-lg px-3 py-2 transition-colors hover:bg-white/[0.045]"
                                    >
                                        <Icon className="size-5 shrink-0 text-white/60" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[15px] font-medium text-white">
                                                {title}
                                            </span>
                                            <span className="block text-[13px] leading-snug text-white/50">
                                                {description}
                                            </span>
                                        </span>
                                        <ChevronRight className="size-4 shrink-0 text-white/35" />
                                    </Link>
                                ),
                            )}
                        </div>
                    </section>
                ))}
            </div>
        </>
    );
}
