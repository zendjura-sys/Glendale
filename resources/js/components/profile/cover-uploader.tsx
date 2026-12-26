import { router } from '@inertiajs/react';
import { useRef } from 'react';
import { tr } from '@/lib/i18n';

export function Uploader({
    field,
    url,
    children,
    className,
}: {
    field: 'avatar' | 'cover';
    url: string;
    children: React.ReactNode;
    className?: string;
}) {
    const input = useRef<HTMLInputElement>(null);

    return (
        <>
            <input
                ref={input}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file)
                        router.post(
                            url,
                            { [field]: file },
                            { forceFormData: true, preserveScroll: true },
                        );
                }}
            />
            <button
                type="button"
                onClick={() => input.current?.click()}
                aria-label={
                    field === 'avatar'
                        ? tr('Змінити фото профілю')
                        : tr('Змінити обкладинку')
                }
                className={className}
            >
                {children}
            </button>
        </>
    );
}
