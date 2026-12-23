<?php

namespace App\Http\Controllers\Api;

use App\Actions\Fortify\CreateNewUser;
use App\Models\AppLoginRequest;
use App\Models\User;
use App\Services\Antispam\LoginGuard;
use App\Services\Antispam\PlayIntegrity;
use App\Services\Auth\AccountSecurity;
use App\Services\Auth\ApiTokens;
use App\Services\Auth\AppLogin;
use App\Services\Auth\DiscordOAuth;
use App\Services\Auth\FirebaseAuth;
use App\Services\Auth\GcId;
use App\Services\Auth\RegistrationRequired;
use App\Services\Auth\SocialAuthException;
use App\Services\Auth\SocialLogin;
use Illuminate\Auth\Events\Registered;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;
use Laravel\Fortify\Features;
use Laravel\Fortify\Fortify;
use Laravel\Passkeys\Actions\GenerateVerificationOptions;
use Laravel\Passkeys\Actions\VerifyPasskey;
use Laravel\Passkeys\Http\Requests\PasskeyVerificationRequest;
use Laravel\Passkeys\Passkeys;
use Laravel\Passkeys\Support\WebAuthn;
use Webauthn\PublicKeyCredentialRequestOptions;

class AuthController extends ApiController
{
    public function __construct(
        private readonly ApiTokens $tokens,
        private readonly SocialLogin $social,
        private readonly FirebaseAuth $firebase,
        private readonly DiscordOAuth $discord,
    ) {}

    public function passkeyStatus(): JsonResponse
    {
        return response()->json(['enabled' => Features::canManagePasskeys() && ! empty(config('fortify.passkeys.android_fingerprints'))]);
    }

    private function requireAndroidPasskeys(): void
    {
        abort_unless(Features::canManagePasskeys() && config('fortify.passkeys.android_fingerprints'), 404);
    }

    public function passkeyOptions(GenerateVerificationOptions $generate): JsonResponse
    {
        $this->requireAndroidPasskeys();
        $options = $generate();
        $id = Str::random(48);
        Cache::put('android-passkey:'.$id, WebAuthn::toJson($options), 90);

        return response()->json(['ticket' => $id, 'options' => WebAuthn::toBrowserArray($options)])->header('Cache-Control', 'no-store');
    }

    public function passkeyVerify(PasskeyVerificationRequest $request, VerifyPasskey $verify): JsonResponse
    {
        $this->requireAndroidPasskeys();
        $id = $request->validate(['ticket' => ['required', 'string', 'alpha_num:ascii', 'size:48']])['ticket'];
        $key = 'android-passkey:'.$id;
        $serialized = Cache::lock($key.':lock', 10)->get(fn () => Cache::pull($key));
        if (! is_string($serialized)) {
            throw ValidationException::withMessages(['ticket' => 'Повторіть вхід із ключем доступу.']);
        }
        $options = WebAuthn::fromJson($serialized, PublicKeyCredentialRequestOptions::class);
        $passkey = $verify($request->credential(), $options);
        $user = $passkey->user;
        abort_unless($user instanceof User && Passkeys::allowsLogin($request, $passkey), 403);

        return $this->issue($request, $user);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $guard = app(LoginGuard::class);
        $guard->ensureAllowed($request->ip());
        $user = User::query()->where('email', mb_strtolower($data['email']))->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            $guard->failed($data['email'], $request->ip());
            if ($user) {
                app(AccountSecurity::class)->logLogin($user, 'app', false, $request);
            }
            throw ValidationException::withMessages([
                'email' => 'Неправильна пошта або пароль.',
            ]);
        }

        app(PlayIntegrity::class)->review($user, 'login', $data['email'], $request->input('integrity'));

        return $this->issue($request, $user);
    }

    /**
     * Play Integrity: одноразовий ключ для перевірки застосунку. Вимкнено чи не налаштовано — enabled: false,
     * і застосунок входить так само, як без перевірки.
     */
    public function integrity(Request $request, PlayIntegrity $integrity): JsonResponse
    {
        $data = $request->validate(['action' => ['required', Rule::in(PlayIntegrity::ACTIONS)]]);

        return response()->json($integrity->challenge($data['action']))->header('Cache-Control', 'no-store');
    }

    public function register(Request $request, CreateNewUser $users): JsonResponse
    {
        $user = $users->create($request->all());
        // Як на сайті: лист «Підтвердіть пошту» (без нього з увімкненим підтвердженням людина застрягала).
        event(new Registered($user));
        app(PlayIntegrity::class)->review($user, 'register', (string) $request->input('email'), $request->input('integrity'));

        return $this->issue($request, $user, created: true);
    }

    public function google(Request $request): JsonResponse
    {
        $data = $request->validate([
            'id_token' => ['required_without:google_token', 'nullable', 'string', 'max:8192'],
            'google_token' => ['nullable', 'string', 'max:8192'],
        ]);

        if (! $this->firebase->configured()) {
            throw ValidationException::withMessages(['google' => 'Вхід через Google ще не налаштовано.']);
        }

        try {
            $profile = filled($data['google_token'] ?? null)
                ? $this->firebase->verifyGoogleToken((string) $data['google_token'])
                : $this->firebase->verify((string) ($data['id_token'] ?? ''));
            $user = $this->social->resolve($profile);
        } catch (RegistrationRequired $pending) {
            // GC ID: нова людина — застосунок показує «Завершіть реєстрацію».
            return response()->json(['registration_required' => true, 'token' => $pending->token, 'profile' => app(GcId::class)->preview($pending->token)]);
        } catch (SocialAuthException $e) {
            throw ValidationException::withMessages(['google' => $e->getMessage()]);
        }

        return $this->issue($request, $user);
    }

    /** GC ID: що показати на кроці «Завершіть реєстрацію» (застосунок, ПК, годинник). */
    public function pending(string $token, GcId $gcid): JsonResponse
    {
        $preview = $gcid->preview($token);
        abort_if($preview === null, 404, 'Час на реєстрацію минув. Увійдіть через Google чи Discord ще раз.');

        return response()->json(['profile' => $preview]);
    }

    public function completeSocial(Request $request, GcId $gcid): JsonResponse
    {
        $request->validate(['token' => ['required', 'string', 'max:64']]);
        try {
            $user = $gcid->complete((string) $request->input('token'), $request->except(['token', 'integrity']));
        } catch (SocialAuthException $e) {
            throw ValidationException::withMessages(['token' => $e->getMessage()]);
        }
        app(PlayIntegrity::class)->review($user, 'social', (string) $request->input('token'), $request->input('integrity'));

        return $this->issue($request, $user, created: true);
    }

    public function discordStart(): JsonResponse
    {
        if (! $this->discord->configured()) {
            throw ValidationException::withMessages(['discord' => 'Вхід через Discord ще не налаштовано.']);
        }

        $state = Str::random(40);
        Cache::put('discord.oauth.'.$state, ['state' => $state, 'client' => 'android'], now()->addMinutes(10));

        return response()->json(['url' => $this->discord->authorizeUrl($state)]);
    }

    public function exchange(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string', 'max:80']]);
        $user = $this->tokens->takeHandoff($data['code']);

        if (! $user) {
            throw ValidationException::withMessages(['code' => 'Код входу недійсний або вже використаний.']);
        }

        return $this->issue($request, $user, challenge: false);
    }

    public function twoFactor(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ticket' => ['required', 'string', 'max:80'],
            'code' => ['required_without:recovery_code', 'nullable', 'string', 'max:20'],
            'recovery_code' => ['nullable', 'string', 'max:40'],
        ]);

        $user = $this->tokens->userFromTicket($data['ticket']);

        if (! $user || $user->two_factor_confirmed_at === null) {
            throw ValidationException::withMessages(['ticket' => 'Підтвердження більше не дійсне. Увійдіть знову.']);
        }

        $valid = filled($data['recovery_code'] ?? null)
            ? $this->consumeRecoveryCode($user, (string) $data['recovery_code'])
            : $this->verifyCode($user, (string) ($data['code'] ?? ''));

        if (! $valid) {
            throw ValidationException::withMessages(['code' => 'Неправильний код.']);
        }

        $this->tokens->forgetTicket($data['ticket']);

        return $this->issue($request, $user, challenge: false);
    }

    public function logout(Request $request): JsonResponse
    {
        $plain = $request->bearerToken();
        if (is_string($plain) && $plain !== '') {
            $this->tokens->revoke($this->user($request), $plain);
        }

        return response()->json(['ok' => true]);
    }

    /**
     * Вхід у програму для ПК через смартфон: той самий запит, що «Увійти через застосунок» на сайті
     * (QR + код із двох цифр, підтвердження в застосунку, де людина вже увійшла). Секрет — лише програмі.
     */
    public function phoneStart(Request $request, AppLogin $logins): JsonResponse
    {
        $data = $request->validate(['login' => ['nullable', 'string', 'max:255']]);
        [$entry, $secret] = $logins->create($request, $data['login'] ?? null);

        return response()->json([
            'id' => $entry->id,
            'secret' => $secret,
            'code' => $entry->code,
            'qr' => rtrim((string) config('app.url'), '/').'/app-login/'.$entry->id,
            'expires_at' => $entry->expires_at->toIso8601String(),
        ], 201);
    }

    /** Опитування з ПК: підтверджено в застосунку — один раз видаємо токен (2FA вже пройдено на телефоні). */
    public function phoneStatus(Request $request, string $id, AppLogin $logins): JsonResponse
    {
        $entry = AppLoginRequest::query()->with('user')->find($id);
        abort_unless($entry instanceof AppLoginRequest && $logins->owns($entry, (string) $request->query('secret', '')), 404);
        $status = $logins->status($entry);
        if ($status !== 'approved') {
            return response()->json(['status' => $status]);
        }
        $user = $logins->claim($request, $entry);
        if ($user === null) {
            return response()->json(['status' => $logins->status($entry->refresh())]);
        }

        return $this->issue($request, $user, challenge: false);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['user' => AccountPresenter::make($this->user($request))]);
    }

    /** Ще раз надіслати лист «Підтвердіть пошту» (екран підтвердження в застосунку). */
    public function resendVerification(Request $request): JsonResponse
    {
        $user = $this->user($request);
        if ($user->hasVerifiedEmail()) {
            return response()->json(['verified' => true]);
        }
        $user->sendEmailVerificationNotification();

        return response()->json(['verified' => false, 'sent' => true]);
    }

    private function issue(Request $request, User $user, bool $created = false, bool $challenge = true): JsonResponse
    {
        if ($user->isBanned()) {
            throw ValidationException::withMessages([
                'email' => 'Обліковий запис заблоковано'.($user->ban_reason ? ': '.$user->ban_reason : '.'),
            ]);
        }

        if ($challenge && $user->two_factor_confirmed_at !== null) {
            return response()->json([
                'two_factor' => true,
                'ticket' => $this->tokens->ticket($user),
            ]);
        }

        $name = Str::limit((string) $request->input('device', 'android'), 40, '');
        app(AccountSecurity::class)->logLogin($user, 'app', true, $request);

        return response()->json([
            'token' => $this->tokens->issue($user, $name !== '' ? $name : 'android'),
            'token_type' => 'Bearer',
            'user' => AccountPresenter::make($user),
        ], $created ? 201 : 200);
    }

    private function verifyCode(User $user, string $code): bool
    {
        if ($code === '' || $user->two_factor_secret === null) {
            return false;
        }

        try {
            return app(TwoFactorAuthenticationProvider::class)->verify(
                Fortify::currentEncrypter()->decrypt($user->two_factor_secret),
                $code,
            );
        } catch (DecryptException) {
            return false;
        }
    }

    private function consumeRecoveryCode(User $user, string $code): bool
    {
        if ($user->two_factor_recovery_codes === null) {
            return false;
        }

        try {
            $decoded = json_decode(Fortify::currentEncrypter()->decrypt($user->two_factor_recovery_codes), true);
        } catch (DecryptException) {
            return false;
        }

        if (! is_array($decoded) || ! in_array($code, $decoded, true)) {
            return false;
        }

        $user->replaceRecoveryCode($code);

        return true;
    }
}
