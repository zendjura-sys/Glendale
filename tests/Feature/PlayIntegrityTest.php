<?php

namespace Tests\Feature;

use App\Models\SpamBlock;
use App\Models\User;
use App\Services\Antispam\PlayIntegrity;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Play Integrity — лише сигнал: вхід і реєстрація працюють за будь-якої відповіді Google. */
class PlayIntegrityTest extends TestCase
{
    use RefreshDatabase;

    /** @var array<string, mixed>|null Вердикт Google; null — збій. */
    private ?array $verdict = null;

    private int $status = 200;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->user = User::factory()->create(['email' => 'player@example.com']);
        config(['services.google_play.integrity_url' => 'https://integrity.test', 'fortify.passkeys.android_fingerprints' => []]);
        openssl_pkey_export(openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]), $pem);
        app(SiteSettings::class)->putSecret('google_play_service_account', (string) json_encode([
            'type' => 'service_account', 'project_id' => 'gamecon-test', 'client_email' => 'play@gamecon-test.iam.gserviceaccount.com',
            'private_key' => $pem, 'token_uri' => 'https://oauth.test/token',
        ]));
        app(SiteSettings::class)->put(['play_integrity_project' => '123456789012']);
        app(Plugins::class)->set('play_integrity', true);
        Http::fake(fn (Request $request) => $request->url() === 'https://oauth.test/token'
            ? Http::response(['access_token' => 'ya29.integrity', 'expires_in' => 3600])
            : Http::response($this->verdict === null ? [] : ['tokenPayloadExternal' => $this->verdict], $this->status));
    }

    private function nonce(string $action = 'login'): string
    {
        return (string) $this->postJson('/api/v1/auth/integrity', ['action' => $action])->assertOk()
            ->assertJson(['enabled' => true, 'project' => '123456789012'])->json('nonce');
    }

    /** @param  array<string, mixed>|null  $proof */
    private function login(?array $proof): TestResponse
    {
        return $this->postJson('/api/v1/auth/login', ['email' => 'player@example.com', 'password' => 'password', 'integrity' => $proof])
            ->assertOk()->assertJsonStructure(['token']);
    }

    /**
     * @param  array<string, mixed>  $over
     * @return array<string, mixed>
     */
    private function good(string $nonce, string $action = 'login', string $subject = 'player@example.com', array $over = []): array
    {
        return array_replace([
            'requestDetails' => ['requestPackageName' => 'online.gamecon.app', 'requestHash' => PlayIntegrity::requestHash($action, $subject, $nonce), 'timestampMillis' => (string) now()->getTimestampMs()],
            'appIntegrity' => ['appRecognitionVerdict' => 'PLAY_RECOGNIZED', 'packageName' => 'online.gamecon.app'],
            'deviceIntegrity' => ['deviceRecognitionVerdict' => ['MEETS_DEVICE_INTEGRITY']],
            'accountDetails' => ['appLicensingVerdict' => 'LICENSED'],
        ], $over);
    }

    /** @return array{weight: int, reasons: list<string>} */
    private function flag(): array
    {
        return PlayIntegrity::flag($this->user->refresh());
    }

    private function decodes(): int
    {
        return Http::recorded(fn (Request $r) => str_starts_with($r->url(), 'https://integrity.test'))->count();
    }

    public function test_genuine_app_leaves_no_signal(): void
    {
        $nonce = $this->nonce();
        $this->verdict = $this->good($nonce);
        $this->login(['nonce' => $nonce, 'token' => 'google-token']);

        Http::assertSent(fn (Request $r) => $r->url() === 'https://integrity.test/v1/online.gamecon.app:decodeIntegrityToken'
            && $r->data() === ['integrityToken' => 'google-token'] && $r->hasHeader('Authorization', 'Bearer ya29.integrity'));
        $this->assertSame(['weight' => 0, 'reasons' => []], $this->flag());
        $this->assertSame(0, SpamBlock::query()->count());
    }

    public function test_untrusted_device_adds_weight_and_a_later_clean_check_removes_it(): void
    {
        $this->user->mergePref(['fraud_flags' => ['ban_evasion' => ['banned' => [5]]]]);
        foreach ([1, 2] as $ignored) {
            $nonce = $this->nonce();
            $this->verdict = $this->good($nonce, over: ['deviceIntegrity' => []]);
            $this->login(['nonce' => $nonce, 'token' => 't']);
        }
        $this->assertSame(2, $this->flag()['weight']);
        $this->assertSame(1, SpamBlock::query()->where('kind', 'integrity')->count());
        $this->assertSame([5], $this->user->pref('fraud_flags')['ban_evasion']['banned']);

        $nonce = $this->nonce();
        $this->verdict = $this->good($nonce);
        $this->login(['nonce' => $nonce, 'token' => 't']);
        $this->assertSame(0, $this->flag()['weight']);
        $this->assertArrayHasKey('ban_evasion', $this->user->pref('fraud_flags'));
    }

    public function test_token_of_another_request_or_an_old_one_is_a_signal(): void
    {
        $nonce = $this->nonce();
        $this->verdict = $this->good($nonce, subject: 'other@example.com');
        $this->login(['nonce' => $nonce, 'token' => 't']);
        $this->assertSame(4, $this->flag()['weight']);

        $service = app(PlayIntegrity::class);
        $hash = PlayIntegrity::requestHash('login', 'player@example.com', 'n');
        $payload = $this->good('n');
        $now = (int) now()->getTimestampMs();
        $this->assertSame([], $service->assess($payload, $hash, $now));
        $this->assertSame(['mismatch'], $service->assess($payload, $hash, $now + 301_000));
        $payload['requestDetails']['requestPackageName'] = 'evil.app';
        $this->assertSame(['mismatch'], $service->assess($payload, $hash, $now));
    }

    public function test_nonce_works_once_and_only_for_its_action(): void
    {
        $nonce = $this->nonce();
        $this->verdict = $this->good($nonce);
        $this->login(['nonce' => $nonce, 'token' => 't']);
        $this->login(['nonce' => $nonce, 'token' => 't']);
        $this->assertSame(1, $this->decodes());

        $this->login(['nonce' => $this->nonce('register'), 'token' => 't']);
        $expired = $this->nonce();
        $this->travel(PlayIntegrity::NONCE_SECONDS + 1)->seconds();
        $this->login(['nonce' => $expired, 'token' => 't']);
        $this->assertSame(1, $this->decodes());
        $this->assertSame(0, $this->flag()['weight']);
    }

    public function test_site_apk_is_not_punished_but_a_foreign_signature_is(): void
    {
        $service = app(PlayIntegrity::class);
        $hash = PlayIntegrity::requestHash('login', 'player@example.com', 'n');
        $ours = str_repeat('ab', 32);
        $payload = fn (string $hex) => $this->good('n', over: ['appIntegrity' => ['appRecognitionVerdict' => 'UNRECOGNIZED_VERSION', 'certificateSha256Digest' => [rtrim(strtr(base64_encode((string) hex2bin($hex)), '+/', '-_'), '=')]], 'accountDetails' => ['appLicensingVerdict' => 'UNLICENSED']]);
        $now = (int) now()->getTimestampMs();

        // Відбитки підпису не вказано — висновку немає.
        $this->assertSame([], $service->assess($payload(str_repeat('cd', 32)), $hash, $now));
        app(SiteSettings::class)->put(['app_link_fingerprints' => strtoupper(implode(':', str_split($ours, 2)))]);
        $this->assertSame([], $service->assess($payload($ours), $hash, $now));
        $this->assertSame(['modified'], $service->assess($payload(str_repeat('cd', 32)), $hash, $now));
    }

    public function test_missing_google_services_and_google_failures_change_nothing(): void
    {
        $this->login(null);
        $this->login(['nonce' => 'broken', 'token' => ['x']]);
        $this->assertSame(0, $this->decodes());

        $this->status = 500;
        $this->login(['nonce' => $this->nonce(), 'token' => 't']);
        $this->status = 429;
        $this->login(['nonce' => $this->nonce(), 'token' => 't']);
        $this->assertSame(['weight' => 0, 'reasons' => []], $this->flag());
        // Ліміт вичерпано — якийсь час нових перевірок не просимо.
        $this->postJson('/api/v1/auth/integrity', ['action' => 'login'])->assertExactJson(['enabled' => false]);
    }

    public function test_registration_succeeds_and_newcomer_gets_the_signal(): void
    {
        $nonce = $this->nonce('register');
        $this->verdict = $this->good($nonce, 'register', 'new@example.com', ['deviceIntegrity' => []]);
        $this->postJson('/api/v1/auth/register', [
            'username' => 'newplayer', 'first_name' => 'Нова', 'last_name' => 'Людина', 'email' => 'new@example.com',
            'birthday' => '2000-01-01', 'terms' => true, 'password' => 'Str0ng-Passw0rd!', 'password_confirmation' => 'Str0ng-Passw0rd!',
            'integrity' => ['nonce' => $nonce, 'token' => 't'],
        ])->assertSuccessful()->assertJsonStructure(['token']);
        $user = User::query()->where('email', 'new@example.com')->sole();
        $this->assertSame(['Пристрій не пройшов перевірку Google'], PlayIntegrity::flag($user)['reasons']);

        $this->actingAs(User::factory()->admin()->create());
        $response = $this->get('/admin/moderation?tab=newcomers')->assertOk();
        $this->assertStringContainsString('Пристрій не пройшов перевірку Google', (string) json_encode($response->viewData('page'), JSON_UNESCAPED_UNICODE));
    }

    public function test_plugin_off_or_no_project_works_as_before(): void
    {
        $nonce = $this->nonce();
        app(Plugins::class)->set('play_integrity', false);
        $this->postJson('/api/v1/auth/integrity', ['action' => 'login'])->assertExactJson(['enabled' => false]);
        $this->login(['nonce' => $nonce, 'token' => 't']);
        app(Plugins::class)->set('play_integrity', true);
        app(SiteSettings::class)->put(['play_integrity_project' => null]);
        $this->postJson('/api/v1/auth/integrity', ['action' => 'login'])->assertExactJson(['enabled' => false]);
        $this->assertSame(0, $this->decodes());
    }

    public function test_plugin_is_off_by_default(): void
    {
        $plugin = collect((array) config('plugins'))->flatten(1)->firstWhere('key', 'play_integrity')
            ?? collect((array) config('plugins'))->firstWhere('key', 'play_integrity');
        $this->assertFalse($plugin['default']);
    }
}
