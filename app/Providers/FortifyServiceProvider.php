<?php

namespace App\Providers;

use App\Actions\Fortify\CreateNewUser;
use App\Actions\Fortify\ResetUserPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Laravel\Fortify\Events\TwoFactorAuthenticationConfirmed;
use Laravel\Fortify\Fortify;

class FortifyServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureActions();
        $this->configureViews();
        $this->configureRateLimiting();
        $this->recoveryCodesByChoice();
    }

    /**
     * Fortify створює коди відновлення разом із секретом. У GameCon вони лише за бажанням: щойно 2FA підтверджено
     * вперше, ніким не бачені коди зникають. Коди, які людина вже отримала, лишаються чинними.
     */
    private function recoveryCodesByChoice(): void
    {
        Event::listen(function (TwoFactorAuthenticationConfirmed $event): void {
            $before = $event->user->getPrevious();
            if (array_key_exists('two_factor_confirmed_at', $before) && $before['two_factor_confirmed_at'] === null) {
                $event->user->forceFill(['two_factor_recovery_codes' => null])->save();
            }
        });
    }

    /**
     * Configure Fortify actions.
     */
    private function configureActions(): void
    {
        Fortify::resetUserPasswordsUsing(ResetUserPassword::class);
        Fortify::createUsersUsing(CreateNewUser::class);
    }

    /**
     * Configure Fortify views.
     */
    private function configureViews(): void
    {
        Fortify::loginView(fn (Request $request) => Inertia::render('auth/login', [
            'status' => $request->session()->get('status'),
        ]));

        Fortify::resetPasswordView(fn (Request $request) => Inertia::render('auth/reset-password', [
            'email' => $request->email,
            'token' => $request->route('token'),
            'passwordRules' => Password::defaults()->toPasswordRulesString(),
        ]));

        Fortify::requestPasswordResetLinkView(fn (Request $request) => Inertia::render('auth/forgot-password', [
            'status' => $request->session()->get('status'),
        ]));

        Fortify::verifyEmailView(fn (Request $request) => Inertia::render('auth/verify-email', [
            'status' => $request->session()->get('status'),
        ]));

        Fortify::registerView(fn () => Inertia::render('auth/register', [
            'passwordRules' => Password::defaults()->toPasswordRulesString(),
        ]));

        Fortify::twoFactorChallengeView(fn () => Inertia::render('auth/two-factor-challenge'));

        Fortify::confirmPasswordView(fn () => Inertia::render('auth/confirm-password'));
    }

    /**
     * Configure rate limiting.
     */
    private function configureRateLimiting(): void
    {
        RateLimiter::for('two-factor', function (Request $request) {
            return Limit::perMinute(5)->by($request->session()->get('login.id'));
        });

        RateLimiter::for('login', function (Request $request) {
            $throttleKey = Str::transliterate(Str::lower($request->input(Fortify::username())).'|'.$request->ip());

            return Limit::perMinute(5)->by($throttleKey);
        });

        // Реєстрація, відновлення й новий пароль: 20 спроб за хвилину з адреси. Перегляд сторінок не рахуємо.
        RateLimiter::for('auth-forms', fn (Request $request) => $request->isMethodSafe()
            ? Limit::none() : Limit::perMinute(20)->by('auth-forms|'.($request->user()?->getAuthIdentifier() ?: $request->ip())));

        // «Увійти через застосунок»: нові запити — 6 за хвилину з IP, опитування стану кожні 2 с.
        RateLimiter::for('app-login', fn (Request $request) => Limit::perMinute(6)->by($request->ip()));
        RateLimiter::for('app-login-poll', fn (Request $request) => Limit::perMinute(90)->by($request->ip()));
        RateLimiter::for('app-login-app', fn (Request $request) => Limit::perMinute(30)->by($request->user()?->getAuthIdentifier() ?: $request->ip()));

        RateLimiter::for('passkeys', function (Request $request) {
            return Limit::perMinute(10)->by(
                ($request->input('credential.id') ?: $request->session()->getId()).'|'.$request->ip(),
            );
        });
    }
}
