import type { Step, StepKey, Verdict } from '@/lib/connection-check';
import { tr } from '@/lib/i18n';

export const stepLabel = (key: StepKey): string =>
    ({
        internet: tr('Інтернет'),
        site: tr('Відповідь сайту'),
        socket: tr('Постійне з’єднання'),
        voice: tr('Голосовий сервер'),
        mic: tr('Мікрофон'),
    })[key];

/** Стан кроку словами: «Добре · 40 мс». */
export function stepText(key: StepKey, step: Step): string {
    const time = step.ms === undefined ? '' : ` · ${step.ms} ${tr('мс')}`;

    return (
        {
            ok: tr('Добре'),
            slow: tr('Повільно'),
            fail: key === 'mic' ? tr('Недоступний') : tr('Немає зв’язку'),
            ours: tr('Не працює в нас'),
            ask: tr('Ще не дозволено'),
            skip: tr('Не перевіряли'),
        }[step.state] + time
    );
}

/** Висновок одним реченням і що робити. */
export function verdictText(
    verdict: Verdict,
    incident: string | null,
): { title: string; text: string } {
    switch (verdict) {
        case 'ok':
            return {
                title: tr('Зв’язок добрий'),
                text: tr(
                    'Якщо щось усе одно не працює, напишіть у підтримку — розберемося.',
                ),
            };
        case 'offline':
            return {
                title: tr('Немає інтернету'),
                text: tr(
                    'Перевірте Wi-Fi чи мобільний інтернет і спробуйте ще раз.',
                ),
            };
        case 'site_down':
            return {
                title: tr('Проблема в нас: сайт не відповідає'),
                text: tr('Інтернет у вас працює. Спробуйте за кілька хвилин.'),
            };
        case 'known':
            return {
                title: tr('Проблема в нас, уже знаємо'),
                text: incident ?? tr('Лагодимо. Вам нічого робити не треба.'),
            };
        case 'server_slow':
            return {
                title: tr('Проблема в нас: сайт відповідає повільно'),
                text: tr(
                    'Ваш інтернет ні до чого. Надішліть перевірку в підтримку — так знайдемо швидше.',
                ),
            };
        case 'voice_ours':
            return {
                title: tr('Проблема в нас: голосовий сервер не працює'),
                text: tr(
                    'Дзвінки й голосові кімнати зараз недоступні, решта працює.',
                ),
            };
        case 'socket_ours':
            return {
                title: tr('Проблема в нас: немає живих оновлень'),
                text: tr(
                    'Нові повідомлення з’являються із затримкою. Оновлюйте сторінку.',
                ),
            };
        case 'network_slow':
            return {
                title: tr('Проблема у вашому інтернеті'),
                text: tr(
                    'Відповіді йдуть повільно або губляться. Підійдіть ближче до роутера чи перемкніться на іншу мережу.',
                ),
            };
        case 'voice_blocked':
            return {
                title: tr('Ваша мережа не пускає до голосового сервера'),
                text: tr(
                    'Так буває в мережах школи чи роботи та з VPN. Вимкніть VPN або спробуйте іншу мережу.',
                ),
            };
        case 'socket_blocked':
            return {
                title: tr('Ваша мережа обриває постійне з’єднання'),
                text: tr(
                    'Повідомлення приходитимуть із затримкою. Вимкніть VPN або спробуйте іншу мережу.',
                ),
            };
        case 'mic':
            return {
                title: tr('Зв’язок добрий, але мікрофон недоступний'),
                text: tr(
                    'Дозвольте мікрофон у налаштуваннях або перевірте, чи його не зайняла інша програма.',
                ),
            };
    }
}
