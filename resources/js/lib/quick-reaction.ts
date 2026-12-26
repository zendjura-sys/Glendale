import { usePage } from '@inertiajs/react';

/** Ті самі, що MessageReaction::EMOJI на сервері. */
export const REACTIONS = ['👍', '❤️', '🔥', '😂', '😮', '😢', '🎉', '👎'];

/** Реакція на подвійний дотик; порожній рядок — вимкнено. */
export function useQuickReaction(): string {
    return usePage().props.auth.user?.quick_reaction ?? '❤️';
}
