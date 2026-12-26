import { usePage } from '@inertiajs/react';

export type PreviewKind = 'guest' | 'member' | 'friend' | 'close';

/** «Як мене бачать»: чиїми очима відкрито мою сторінку; null — звичайний перегляд. */
export function useProfilePreview(): PreviewKind | null {
    return usePage().props.profilePreview ?? null;
}

/** Блоки сторінки, що питають сервер самі, мають питати очима того ж глядача. */
export function asViewer(url: string, kind: PreviewKind | null): string {
    return kind ? `${url}?as=${kind}` : url;
}
