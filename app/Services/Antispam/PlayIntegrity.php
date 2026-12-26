<?php

namespace App\Services\Antispam;

use App\Jobs\VerifyPlayIntegrity;
use App\Models\SpamBlock;
use App\Models\User;
use App\Services\Billing\GooglePlay;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Play Integrity: чи надіслав запит справжній застосунок GameCon на справжньому пристрої.
 *
 * Це лише сигнал. Вхід і реєстрація від нього не залежать: перевірка йде в черзі вже після відповіді,
 * а результат додає вагу в черзі новачків (NewcomerReview) і запис у журнал антиспаму. Рішення — за людиною.
 *
 * Порядок: застосунок бере одноразовий ключ (challenge), рахує requestHash = base64url(SHA-256("дія\nхто\nключ")),
 * просить у Google токен і надсилає його разом із запитом. Сервер забирає ключ (повторно він не діє), розшифровує
 * токен у Google (v1/{package}:decodeIntegrityToken) і звіряє пакет, requestHash та час.
 *
 * Немає токена (немає сервісів Google, старий застосунок, збій мережі, вичерпано ліміт) — ваги немає.
 */
class PlayIntegrity
{
    public const PLUGIN = 'play_integrity';

    /** Дії, для яких видаємо ключ: вхід поштою, реєстрація, завершення реєстрації через Google чи Discord. */
    public const ACTIONS = ['login', 'register', 'social'];

    /** Скільки секунд діє одноразовий ключ. */
    public const NONCE_SECONDS = 300;

    /** Google відмовив через ліміт чи доступ — стільки хвилин не просимо нових перевірок. */
    private const PAUSE_MINUTES = 15;

    private const PAUSE = 'play_integrity.pause';

    /** Причина → вага в черзі новачків. Найважче — підміна запиту чи збірки, найлегше — сумнівний пристрій. */
    private const WEIGHTS = ['mismatch' => 4, 'modified' => 4, 'device' => 2];

    private const REASONS = [
        'mismatch' => 'Токен перевірки Google від іншого запиту',
        'modified' => 'Змінена збірка застосунку',
        'device' => 'Пристрій не пройшов перевірку Google',
    ];

    public function __construct(private readonly GooglePlay $play, private readonly SiteSettings $settings) {}

    public function project(): ?string
    {
        $value = trim((string) $this->settings->get('play_integrity_project', ''));

        return preg_match('/^[1-9][0-9]{5,18}$/', $value) === 1 ? $value : null;
    }

    public function enabled(): bool
    {
        return app(Plugins::class)->on(self::PLUGIN) && $this->project() !== null && $this->play->credentials() !== null;
    }

    /** @return array{enabled: bool, nonce?: string, project?: string} */
    public function challenge(string $action): array
    {
        if (! $this->enabled() || Cache::has(self::PAUSE)) {
            return ['enabled' => false];
        }
        $nonce = Str::random(48);
        Cache::put(self::key($nonce), $action, self::NONCE_SECONDS);

        return ['enabled' => true, 'nonce' => $nonce, 'project' => (string) $this->project()];
    }

    public static function requestHash(string $action, string $subject, string $nonce): string
    {
        return rtrim(strtr(base64_encode(hash('sha256', $action."\n".$subject."\n".$nonce, true)), '+/', '-_'), '=');
    }

    /**
     * Поставити перевірку в чергу після вдалого входу чи реєстрації. $proof — {nonce, token} від застосунку;
     * будь-яка вада тут означає «без сигналу» і ніколи не заважає людині увійти.
     */
    public function review(User $user, string $action, string $subject, mixed $proof): void
    {
        rescue(function () use ($user, $action, $subject, $proof) {
            if (! is_array($proof) || ! $this->enabled()) {
                return;
            }
            $nonce = $proof['nonce'] ?? null;
            $token = $proof['token'] ?? null;
            if (! is_string($nonce) || preg_match('/^[A-Za-z0-9]{48}$/', $nonce) !== 1 || ! is_string($token) || $token === '' || strlen($token) > 16384) {
                return;
            }
            // Ключ діє один раз: другий запит із ним (навіть одночасний) його вже не знайде.
            $issued = Cache::lock(self::key($nonce).':lock', 10)->get(fn () => Cache::pull(self::key($nonce)));
            if ($issued !== $action) {
                return;
            }
            VerifyPlayIntegrity::dispatch($user->id, $token, self::requestHash($action, $subject, $nonce), (int) now()->getTimestampMs());
        });
    }

    /** Розшифрувати токен у Google і записати сигнал (викликає черга). */
    public function verify(User $user, string $token, string $requestHash, int $receivedAt): void
    {
        if (! $this->enabled() || Cache::has(self::PAUSE)) {
            return;
        }
        $payload = $this->decode($token);
        if ($payload === null) {
            return;
        }
        $this->store($user, $this->assess($payload, $requestHash, $receivedAt));
    }

    /**
     * Причини для ваги за вердиктом Google. Порожньо — усе гаразд або бракує даних для висновку.
     *
     * $receivedAt — коли сервер отримав токен (мс): вік рахуємо від цього часу, щоб затримка черги не стала підозрою.
     *
     * @param  array<string, mixed>  $payload
     * @return list<string>
     */
    public function assess(array $payload, string $requestHash, int $receivedAt): array
    {
        $details = (array) ($payload['requestDetails'] ?? []);
        $age = $receivedAt - (int) ($details['timestampMillis'] ?? 0);
        if (($details['requestPackageName'] ?? null) !== $this->play->package()
            || ! is_string($details['requestHash'] ?? null) || ! hash_equals($requestHash, $details['requestHash'])
            || $age > self::NONCE_SECONDS * 1000) {
            return ['mismatch'];
        }

        $reasons = [];
        $app = (array) ($payload['appIntegrity'] ?? []);
        if (($app['appRecognitionVerdict'] ?? null) === 'UNRECOGNIZED_VERSION' && $this->foreignBuild($app)) {
            $reasons[] = 'modified';
        }
        if ((array) (((array) ($payload['deviceIntegrity'] ?? []))['deviceRecognitionVerdict'] ?? []) === []) {
            $reasons[] = 'device';
        }

        return $reasons;
    }

    /**
     * Сигнал людини для черги новачків.
     *
     * @return array{weight: int, reasons: list<string>}
     */
    public static function flag(User $user): array
    {
        $keys = (array) (((array) $user->pref('fraud_flags', []))['integrity']['reasons'] ?? []);
        $keys = array_values(array_filter($keys, fn ($key) => is_string($key) && isset(self::WEIGHTS[$key])));

        return ['weight' => array_sum(array_map(fn (string $key) => self::WEIGHTS[$key], $keys)), 'reasons' => array_map(fn (string $key) => self::REASONS[$key], $keys)];
    }

    /** @param  list<string>  $reasons */
    private function store(User $user, array $reasons): void
    {
        $flags = (array) $user->pref('fraud_flags', []);
        if ($reasons === []) {
            // Нова чиста перевірка знімає старий сигнал.
            if (isset($flags['integrity'])) {
                unset($flags['integrity']);
                $user->mergePref(['fraud_flags' => $flags]);
            }

            return;
        }
        $same = ($flags['integrity']['reasons'] ?? null) === $reasons;
        $user->mergePref(['fraud_flags' => [...$flags, 'integrity' => ['reasons' => $reasons, 'at' => now()->toIso8601String()]]]);
        if ($same) {
            return; // Те саме вже в журналі: кожен вхід не дублюємо.
        }
        SpamBlock::query()->create([
            'kind' => 'integrity',
            'user_id' => $user->id,
            'detail' => mb_substr(implode('; ', array_map(fn (string $key) => self::REASONS[$key], $reasons)), 0, 190),
            'created_at' => now(),
        ]);
    }

    /**
     * Google не впізнав збірку. APK із сайту GameCon теж не з Google Play, тож карати за це не можна:
     * сигнал є лише тоді, коли відбитки наших підписів відомі й підпис застосунку серед них відсутній.
     *
     * @param  array<string, mixed>  $app
     */
    private function foreignBuild(array $app): bool
    {
        $known = $this->fingerprints();
        $actual = array_filter((array) ($app['certificateSha256Digest'] ?? []), 'is_string');
        if ($known === [] || $actual === []) {
            return false;
        }
        $actual = array_map(fn (string $digest) => bin2hex((string) base64_decode(strtr($digest, '-_', '+/'))), $actual);

        return array_intersect($actual, $known) === [];
    }

    /** @return list<string> SHA-256 підписів застосунку, малими літерами без двокрапок */
    private function fingerprints(): array
    {
        $saved = preg_split('/[\s,]+/', (string) $this->settings->get('app_link_fingerprints', '')) ?: [];
        $all = array_map(fn ($value) => strtolower(str_replace(':', '', trim((string) $value))), [...$saved, ...(array) config('fortify.passkeys.android_fingerprints', [])]);

        return array_values(array_unique(array_filter($all, fn (string $value) => preg_match('/^[0-9a-f]{64}$/', $value) === 1)));
    }

    /** @return array<string, mixed>|null */
    private function decode(string $token): ?array
    {
        $access = $this->play->accessToken(GooglePlay::SCOPE_INTEGRITY);
        if ($access === null) {
            return null;
        }
        $url = rtrim((string) config('services.google_play.integrity_url'), '/').'/v1/'.$this->play->package().':decodeIntegrityToken';
        $response = Http::timeout(10)->withToken($access)->acceptJson()->post($url, ['integrityToken' => $token]);
        if (in_array($response->status(), [403, 429], true)) {
            Cache::put(self::PAUSE, true, now()->addMinutes(self::PAUSE_MINUTES));
        }
        $payload = $response->successful() ? $response->json('tokenPayloadExternal') : null;

        return is_array($payload) ? $payload : null;
    }

    private static function key(string $nonce): string
    {
        return 'play_integrity.nonce.'.hash('sha256', $nonce);
    }
}
