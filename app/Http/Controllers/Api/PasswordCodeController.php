<?php

namespace App\Http\Controllers\Api;

use App\Actions\Fortify\ResetUserPassword;
use App\Models\ApiToken;
use App\Models\User;
use App\Notifications\AppPasswordCode;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Features;

final class PasswordCodeController extends ApiController
{
    private function key(string $email): string
    {
        return 'password-code:'.hash('sha256', $email);
    }

    public function send(Request $request): JsonResponse
    {
        abort_unless(Features::enabled(Features::resetPasswords()), 404);
        $email = mb_strtolower($request->validate(['email' => ['required', 'email', 'max:255']])['email']);
        $key = $this->key($email);
        if (Cache::add($key.':cooldown', true, 60)) {
            Cache::lock($key.':lock', 30)->get(function () use ($key, $email) {
                Password::sendResetLink(['email' => $email], function (User $user, string $token) use ($key) {
                    $code = (string) random_int(100000, 999999);
                    Cache::put($key, [
                        'proof' => hash_hmac('sha256', $key.$code, config('app.key')),
                        'token' => Crypt::encryptString($token),
                        'remaining' => 5,
                        'expires' => now()->addMinutes(10)->getTimestamp(),
                    ], 600);
                    $user->notify(new AppPasswordCode($code));
                });
            });
        }

        return response()->json(['ok' => true]);
    }

    public function reset(Request $request, ResetUserPassword $reset): JsonResponse
    {
        abort_unless(Features::enabled(Features::resetPasswords()), 404);
        $data = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'code' => ['required', 'string', 'digits:6'],
            'password' => ['required', 'string', 'confirmed', 'max:255'],
        ]);
        $email = mb_strtolower($data['email']);
        $key = $this->key($email);
        $ok = Cache::lock($key.':lock', 30)->get(function () use ($data, $email, $key, $reset) {
            $state = Cache::get($key);
            if (! $state || $state['expires'] <= now()->getTimestamp()) {
                return false;
            }
            if (! hash_equals($state['proof'], hash_hmac('sha256', $key.$data['code'], config('app.key')))) {
                if (--$state['remaining'] > 0) {
                    Cache::put($key, $state, $state['expires'] - now()->getTimestamp());
                } else {
                    Cache::forget($key);
                }

                return false;
            }
            $status = DB::transaction(fn () => Password::reset([
                'email' => $email, 'password' => $data['password'], 'token' => Crypt::decryptString($state['token']),
            ], function (User $user) use ($data, $reset) {
                $user->setRememberToken(Str::random(60));
                $reset->reset($user, $data + ['password_confirmation' => $data['password']]);
                ApiToken::where('user_id', $user->id)->delete();
                event(new PasswordReset($user));
            }));
            Cache::forget($key);

            return $status === Password::PASSWORD_RESET;
        });
        if (! $ok) {
            throw ValidationException::withMessages(['code' => 'Код недійсний або термін його дії минув.']);
        }

        return response()->json(['ok' => true]);
    }
}
