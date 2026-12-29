<?php

namespace App\Services\Auth;

use App\Concerns\PasswordValidationRules;
use App\Concerns\ProfileValidationRules;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;

/**
 * GC ID — єдиний обліковий запис GameCon на сайті, у застосунку, на годиннику й у ПК-програмі.
 * Вхід через Google чи Discord для нової людини — це початок реєстрації, а не готовий акаунт:
 * профіль із соцмережі чекає (30 хв), поки людина обере нік, підтвердить ім’я, вкаже дату
 * народження й прийме правила. Лише тоді створюється акаунт.
 */
class GcId
{
    use PasswordValidationRules, ProfileValidationRules;

    /** GameCon — з 13 років (молодшим — лише з батьківським контролем, який вмикає дорослий). */
    public const MIN_AGE = 13;

    private const TTL_MINUTES = 30;

    public function __construct(private readonly SocialLogin $social) {}

    /** Відкладає реєстрацію через соцмережу й повертає одноразовий ключ. */
    public function hold(SocialProfile $profile): string
    {
        $token = Str::random(48);
        Cache::put($this->key($token), [
            'provider' => $profile->provider, 'id' => $profile->id, 'email' => $profile->email,
            'verified' => $profile->emailVerified, 'name' => $profile->name, 'handle' => $profile->handle, 'avatar' => $profile->avatarUrl,
        ], now()->addMinutes(self::TTL_MINUTES));

        return $token;
    }

    public function profile(string $token): ?SocialProfile
    {
        $raw = preg_match('/^[A-Za-z0-9]{48}$/', $token) === 1 ? Cache::get($this->key($token)) : null;
        if (! is_array($raw)) {
            return null;
        }

        return new SocialProfile((string) $raw['provider'], (string) $raw['id'], $raw['email'], (bool) $raw['verified'], (string) $raw['name'], $raw['handle'], $raw['avatar']);
    }

    /**
     * Що показати на кроці «Завершіть реєстрацію»: звідки людина, ім’я, пошта, аватар, запропонований нік.
     *
     * @return array{provider: string, label: string, first_name: string, last_name: string, email: string|null, avatar: string|null, username: string, min_age: int}|null
     */
    public function preview(string $token): ?array
    {
        $profile = $this->profile($token);
        if ($profile === null) {
            return null;
        }
        [$first, $last] = $this->social->splitName($profile);

        return [
            'provider' => $profile->provider,
            'label' => $profile->label(),
            'first_name' => $first,
            'last_name' => $last,
            'email' => $profile->email,
            'avatar' => $profile->avatarUrl,
            'username' => $this->social->uniqueUsername($profile->handle ?: Str::before((string) $profile->email, '@'), $first, $last),
            'min_age' => self::MIN_AGE,
        ];
    }

    /**
     * Завершує реєстрацію: перевіряє вибір людини й створює акаунт GC ID, пов’язаний із соцмережею.
     *
     * @param  array<string, mixed>  $input
     */
    public function complete(string $token, array $input): User
    {
        $profile = $this->profile($token);
        if ($profile === null) {
            throw new SocialAuthException('Час на реєстрацію минув. Увійдіть через Google чи Discord ще раз.');
        }
        $data = Validator::make($input, $this->rules(), $this->messages())->validate();
        $user = $this->social->register($profile, [
            'username' => (string) $data['username'],
            'first_name' => (string) $data['first_name'],
            'last_name' => (string) ($data['last_name'] ?? ''),
            'birthday' => (string) $data['birthday'],
            'password' => filled($data['password'] ?? null) ? (string) $data['password'] : null,
        ]);
        Cache::forget($this->key($token));

        return $user;
    }

    /**
     * Спільні правила реєстрації GC ID (пошта й соцмережі): нік, ім’я, дата народження, згода з правилами.
     *
     * @return array<string, mixed>
     */
    public function rules(bool $passwordRequired = false): array
    {
        return [
            'username' => $this->usernameRules(),
            'first_name' => $this->nameRules(),
            'last_name' => ['nullable', 'string', 'max:64'],
            'birthday' => ['required', 'date', 'after:1900-01-01', 'before_or_equal:'.CarbonImmutable::today()->subYears(self::MIN_AGE)->toDateString()],
            'terms' => ['accepted'],
            'password' => $passwordRequired ? $this->passwordRules() : ['nullable', 'string', Password::default(), 'confirmed'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'birthday.before_or_equal' => 'GameCon — з '.self::MIN_AGE.' років.',
            'terms.accepted' => 'Прийміть правила GameCon, щоб створити GC ID.',
        ];
    }

    private function key(string $token): string
    {
        return 'gcid:pending:'.$token;
    }

    /**
     * Картка GC ID у налаштуваннях акаунта (сайт, застосунок, годинник, ПК): номер, нік, пошта, способи входу.
     *
     * @return array{id: string, username: string, email: string, email_verified: bool, since: string|null, two_factor: bool, methods: list<array{provider: string, label: string, connected: bool, account: string|null}>, apps: list<string>}
     */
    public function summary(User $user): array
    {
        $methods = [['provider' => 'email', 'label' => 'Пошта й пароль', 'connected' => true, 'account' => $user->email]];
        foreach ($this->social->connections($user, ['discord' => true, 'google' => true]) as $c) {
            $methods[] = ['provider' => $c['provider'], 'label' => $c['label'], 'connected' => $c['connected'], 'account' => $c['account']];
        }

        return [
            'id' => self::number($user),
            'username' => (string) $user->username,
            'email' => (string) $user->email,
            'email_verified' => $user->email_verified_at !== null,
            'since' => $user->created_at?->toDateString(),
            'two_factor' => $user->two_factor_confirmed_at !== null,
            'methods' => $methods,
            'apps' => ['Сайт', 'Android', 'Годинник', 'ПК-програма'],
        ];
    }

    /** Номер GC ID, що не розкриває порядок реєстрації напряму: GC-XXXX-XXXX. */
    public static function number(User $user): string
    {
        $code = strtoupper(base_convert(substr(hash('sha256', 'gcid:'.$user->id.':'.$user->created_at?->timestamp), 0, 12), 16, 36));
        $code = str_pad(substr($code, 0, 8), 8, '0', STR_PAD_LEFT);

        return 'GC-'.substr($code, 0, 4).'-'.substr($code, 4, 4);
    }
}
