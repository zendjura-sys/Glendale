import { usePage } from '@inertiajs/react';
import { tr } from '@/lib/i18n';

/** Для яких систем застосунок справді викладено: файл чи посилання з адмінки. Рахує сервер. */
export function useAppPlatforms(): string[] {
    return usePage().props.site.app_platforms ?? [];
}

/** Підпис кнопки: «Застосунок для Android, Windows». Поки нічого не викладено — просто назва. */
export function useAppLabel(): string {
    const platforms = useAppPlatforms();

    return platforms.length > 0
        ? tr('Застосунок для {platforms}', {
              platforms: platforms.join(', '),
          })
        : tr('Застосунок GameCon');
}
