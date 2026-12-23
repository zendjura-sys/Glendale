<?php

namespace App\Services\Auth;

use App\Models\User;
use Illuminate\Contracts\Encryption\DecryptException;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;
use Laravel\Fortify\Fortify;

/** Перевірка коду із застосунку двоетапного входу (один код — один раз). */
class TwoFactorCode
{
    public function valid(User $user, string $code): bool
    {
        if ($code === '' || $user->two_factor_secret === null || $user->two_factor_confirmed_at === null) {
            return false;
        }

        try {
            return app(TwoFactorAuthenticationProvider::class)->verify(Fortify::currentEncrypter()->decrypt($user->two_factor_secret), $code);
        } catch (DecryptException) {
            return false;
        }
    }
}
