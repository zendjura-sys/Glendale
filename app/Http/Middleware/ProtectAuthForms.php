<?php

namespace App\Http\Middleware;

use App\Services\Antispam\HumanCheck;
use App\Services\Antispam\LoginGuard;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Форми гостя: реєстрація й лист для пароля — завжди з перевіркою, вхід — лише після кількох помилок. */
class ProtectAuthForms
{
    public function __construct(private readonly HumanCheck $human, private readonly LoginGuard $logins) {}

    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->isMethod('POST')) {
            return $next($request);
        }
        if ($request->is('login')) {
            $this->logins->ensureAllowed($request->ip());
            $email = $request->input('email');
            if ($this->logins->suspicious(is_string($email) ? $email : null, $request->ip())) {
                $this->human->ensure($request);
            }
        } elseif ($request->is('register', 'forgot-password', 'account-recovery', 'account-recovery/support')) {
            $this->human->ensure($request);
        }

        return $next($request);
    }
}
