import { router } from '@inertiajs/react';

/** Назад; якщо сторінку відкрили за прямим посиланням і повертатися нікуди — на запасну. */
export function goBack(fallback = '/'): void {
    if (window.history.length > 1) {
        window.history.back();
    } else {
        router.visit(fallback);
    }
}
