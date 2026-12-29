import { WifiOff } from 'lucide-react';
import { useOnline } from '@/hooks/use-online';
import { tr } from '@/lib/i18n';

/** Немає мережі: сайт показує збережені сторінки (public/sw.js), і людина має це знати. */
export function OfflineBar() {
    const online = useOnline();

    return (
        <div role="status" aria-live="polite">
            {!online && (
                <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[95] flex justify-center px-4 lg:bottom-6">
                    <span className="flex items-center gap-2 rounded-full bg-[#ffd36b] px-4 py-2 text-sm font-semibold text-[#131313]">
                        <WifiOff aria-hidden className="size-4 shrink-0" />
                        {tr('Немає мережі. Показуємо збережене.')}
                    </span>
                </div>
            )}
        </div>
    );
}
