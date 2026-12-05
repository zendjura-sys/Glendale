<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Services\Antispam\FraudGuard;
use App\Services\CommunityService;
use App\Services\ImageStorage;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Throwable;

class SocialLogin
{
    public const PROVIDERS = ['discord' => 'Discord', 'google' => 'Google'];

    /** Колонки користувача: [ідентифікатор, підпис для налаштувань]. */
    private const COLUMNS = [
        'discord' => ['discord_id', 'discord_username'],
        'google' => ['google_id', 'google_email'],
    ];

    public function __construct(
        private readonly SiteSettings $settings,
        private readonly ImageStorage $images,
    ) {}

    /**
     * Знаходить акаунт за соцмережею або підтвердженою поштою, інакше реєструє новий.
     */
    public function resolve(SocialProfile $profile): User
    {
        [$idColumn] = self::COLUMNS[$profile->provider];

        $user = User::query()->where($idColumn, $profile->id)->first();
        if ($user) {
            return $user;
        }

        $byEmail = $profile->email ? User::query()->where('email', $profile->email)->first() : null;
        if ($byEmail) {
            if (! $profile->emailVerified) {
                throw new SocialAuthException("Акаунт із поштою {$profile->email} уже існує. Увійдіть паролем і під’єднайте {$profile->label()} у налаштуваннях профілю.");
            }
            $this->link($byEmail, $profile);

            return $byEmail;
        }

        if (! $profile->email || ! $profile->emailVerified) {
            throw new SocialAuthException("Підтвердьте електронну пошту в {$profile->label()}, щоб зареєструватися через нього.");
        }

        if (! $this->settings->get('registration_open')) {
            throw new SocialAuthException('Реєстрацію тимчасово закрито.');
        }

        // GC ID: нова людина не отримує акаунт мовчки — спершу «Завершіть реєстрацію».
        throw new RegistrationRequired(app(GcId::class)->hold($profile));
    }

    public function link(User $user, SocialProfile $profile): void
    {
        [$idColumn, $labelColumn] = self::COLUMNS[$profile->provider];

        $taken = User::query()->where($idColumn, $profile->id)->whereKeyNot($user->id)->exists();
        if ($taken) {
            throw new SocialAuthException("Цей акаунт {$profile->label()} уже під’єднано до іншого профілю GameCon.");
        }

        $user->forceFill([
            $idColumn => $profile->id,
            $labelColumn => $profile->provider === 'google' ? $profile->email : $profile->handle,
        ])->save();
    }

    public function unlink(User $user, string $provider): void
    {
        $user->forceFill(array_fill_keys(self::COLUMNS[$provider], null))->save();
    }

    /**
     * @param  array<string, bool>  $available
     * @return list<array{provider: string, label: string, connected: bool, account: string|null, available: bool}>
     */
    public function connections(User $user, array $available): array
    {
        return array_values(collect(self::PROVIDERS)->map(function (string $label, string $provider) use ($user, $available) {
            [$idColumn, $labelColumn] = self::COLUMNS[$provider];

            return [
                'provider' => $provider,
                'label' => $label,
                'connected' => filled($user->{$idColumn}),
                'account' => $user->{$labelColumn},
                'available' => (bool) ($available[$provider] ?? false),
            ];
        })->all());
    }

    /**
     * Створює акаунт GC ID із соцмережі за вибором людини (нік, ім’я, дата народження, пароль за бажанням).
     *
     * @param  array{username: string, first_name: string, last_name: string, birthday: string, password: string|null}  $chosen
     */
    public function register(SocialProfile $profile, array $chosen): User
    {
        if (! $this->settings->get('registration_open')) {
            throw new SocialAuthException('Реєстрацію тимчасово закрито.');
        }

        $user = DB::transaction(function () use ($profile, $chosen) {
            $isFirstUser = ! User::query()->exists();

            $user = User::create([
                'username' => $chosen['username'],
                'first_name' => $chosen['first_name'],
                'last_name' => $chosen['last_name'],
                'email' => $profile->email,
                'password' => $chosen['password'] ?? Str::password(40),
            ]);
            $user->forceFill([
                'birthday' => $chosen['birthday'],
                'email_verified_at' => now(),
                'role' => $isFirstUser ? User::ROLE_ADMIN : User::ROLE_USER,
            ])->save();
            $this->link($user, $profile);
            // Як і при реєстрації поштою: спершу вибір режиму й знайомство з сайтом.
            $user->mergePref(['onboarded' => false]);
            app(CommunityService::class)->autoJoin($user);

            return $user;
        });

        $this->importAvatar($user, $profile->avatarUrl);
        // Антифрод (№229): позначка, якщо з цієї адреси нещодавно входив заблокований.
        app(FraudGuard::class)->flagEvasion($user, request()->ip());

        return $user;
    }

    /**
     * @return array{0: string, 1: string}
     */
    public function splitName(SocialProfile $profile): array
    {
        $name = trim(preg_replace('/\s+/u', ' ', $profile->name) ?? '');
        if ($name === '') {
            $name = $profile->handle ?: Str::before((string) $profile->email, '@');
        }

        $parts = explode(' ', Str::limit($name, 128, ''), 2);

        return [Str::limit($parts[0], 64, ''), Str::limit($parts[1] ?? '', 64, '')];
    }

    public function uniqueUsername(string $preferred, string $first, string $last): string
    {
        $clean = fn (string $value) => Str::of(Str::transliterate($value))
            ->lower()
            ->replaceMatches('/[^a-z0-9_.]+/', '')
            ->replaceMatches('/^[^a-z]+/', '')
            ->limit(24, '')
            ->replaceMatches('/[^a-z0-9]+$/', '')
            ->toString();

        $base = collect([$clean($preferred), $clean($first.'.'.$last)])
            ->first(fn (string $c) => strlen($c) >= 3 && ! in_array($c, config('reserved.usernames'), true)) ?? 'user';

        $candidate = $base;
        while (User::query()->where('username', $candidate)->exists()) {
            $candidate = $base.random_int(10, 99999);
        }

        return $candidate;
    }

    private function importAvatar(User $user, ?string $url): void
    {
        if (! $url) {
            return;
        }

        $tmp = tempnam(sys_get_temp_dir(), 'avatar');

        try {
            $response = Http::timeout(8)->get($url);
            if (! $response->successful() || ! str_starts_with((string) $response->header('Content-Type'), 'image/') || strlen($response->body()) > 5 * 1024 * 1024) {
                return;
            }
            file_put_contents($tmp, $response->body());
            $stored = $this->images->store(new UploadedFile($tmp, 'avatar', null, null, true), 'avatars', cover: [512, 512]);
            $user->forceFill(['avatar_path' => $stored['path']])->save();
        } catch (Throwable $e) {
            report($e);
        } finally {
            @unlink($tmp);
        }
    }
}
