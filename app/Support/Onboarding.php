<?php

namespace App\Support;

use App\Models\User;
use App\Services\Phones\PhoneNumbers;
use App\Support\Modules\ModuleManager;

/**
 * Перші кроки новачка (сайт і застосунок однаково): режим соцмережі → ігри й сервери.
 * Номер телефону — не обов'язковий крок: його пропонує лобі, коли людина вже освоїлася.
 * step() каже, який крок зараз, або null — онбординг пройдено.
 */
class Onboarding
{
    /** За скільки годин після реєстрації лобі вперше пропонує номер. */
    public const PHONE_AFTER_HOURS = 24;

    public function __construct(private readonly PhoneNumbers $phones, private readonly NetworkModes $modes) {}

    /** 'mode' | 'interests' | null */
    public function step(User $user): ?string
    {
        if ($user->pref('onboarded') !== false) {
            return null;
        }
        if ($user->pref('network_mode') === null) {
            return 'mode';
        }
        $visible = $this->modes->modulesFor($user);

        return in_array('games', $visible, true) || in_array('servers', $visible, true) ? 'interests' : null;
    }

    /** Чи пропонувати номер у лобі: не в перший день, лише тому, хто його не має й не відмовився. */
    public function phoneOffer(User $user): bool
    {
        return $user->pref('onboarded') !== false && $user->pref('phone_prompt') !== false
            && $user->created_at?->lt(now()->subHours(self::PHONE_AFTER_HOURS)) === true
            && app(ModuleManager::class)->enabled('phone') && $this->phones->current($user) === null;
    }
}
