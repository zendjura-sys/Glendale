<?php

namespace Tests\Feature;

use App\Models\DeveloperApp;
use App\Models\ProtectCertificate;
use App\Models\User;
use App\Services\Developer\OAuthServer;
use App\Services\Protect\GcIdProtect;
use App\Services\Protect\Jwe;
use App\Support\Net\PublicUrl;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use OpenSSLAsymmetricKey;
use Tests\TestCase;

/** GC ID Protect Certification: центр сертифікації, видача за CSR, рівні, стан, шифрування даних для розробників. */
class GcIdProtectTest extends TestCase
{
    use RefreshDatabase;

    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = sys_get_temp_dir().'/gcidp-'.Str::random(8);
        config(['gcid_protect.dir' => $this->dir, 'gcid_protect.root_bits' => 2048, 'gcid_protect.issuing_bits' => 2048, 'gcid_protect.service_bits' => 2048]);
        $this->app->instance(PublicUrl::class, new PublicUrl(fn (string $host) => $host === 'hooks.example.com' ? ['93.184.216.34'] : []));
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->dir);
        parent::tearDown();
    }

    private function devApp(User $owner): DeveloperApp
    {
        return DeveloperApp::query()->forceCreate([
            'user_id' => $owner->id, 'name' => 'Захищений', 'client_id' => Str::random(24), 'client_secret' => hash('sha256', 'x'),
            'public_key' => Str::random(32), 'confidential' => true, 'redirect_uris' => ['https://hooks.example.com/cb'], 'scopes' => ['profile', 'email'],
        ]);
    }

    /** @return array{0: OpenSSLAsymmetricKey, 1: string} */
    private function csr(string $cn, int $bits = 2048): array
    {
        $key = openssl_pkey_new(['private_key_bits' => $bits, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        $this->assertInstanceOf(OpenSSLAsymmetricKey::class, $key);
        $csr = openssl_csr_new(['commonName' => $cn], $key, ['digest_alg' => 'sha256']);
        $this->assertNotFalse($csr);
        openssl_csr_export($csr, $pem);

        return [$key, $pem];
    }

    public function test_ca_chain_is_valid_and_root_key_is_encrypted(): void
    {
        $ca = app(GcIdProtect::class);
        $this->assertFalse($ca->ready());
        $ca->init('дуже-надійний-пароль');
        $this->assertTrue($ca->ready());

        $root = openssl_pkey_get_public($ca->rootPem());
        $this->assertSame(1, openssl_x509_verify($ca->rootPem(), $root));
        $this->assertSame(1, openssl_x509_verify($ca->issuingPem(), $root));
        $service = $ca->serviceCertificate();
        $this->assertNotNull($service);
        $this->assertSame(1, openssl_x509_verify($service->certificate, openssl_pkey_get_public($ca->issuingPem())));
        $this->assertSame('GC ID Protect Root CA', openssl_x509_parse($ca->rootPem())['subject']['CN']);
        $this->assertStringContainsString('ENCRYPTED', (string) file_get_contents($this->dir.'/root.key'));
        $this->assertFalse(openssl_pkey_get_private((string) file_get_contents($this->dir.'/root.key'), 'не той'));

        $this->expectExceptionMessage('вже створено');
        $ca->init('дуже-надійний-пароль');
    }

    public function test_developer_gets_certificate_by_csr_with_level_rules(): void
    {
        app(GcIdProtect::class)->init('дуже-надійний-пароль');
        $owner = User::factory()->create();
        $app = $this->devApp($owner);
        [, $wrong] = $this->csr('evil.example');
        [$key, $good] = $this->csr($app->client_id);

        $this->actingAs($owner)->post("/developers/apps/{$app->id}/protect", ['level' => 'basic', 'csr' => 'не CSR'])->assertSessionHasErrors('csr');
        $this->actingAs($owner)->post("/developers/apps/{$app->id}/protect", ['level' => 'basic', 'csr' => $wrong])->assertSessionHasErrors('csr');
        // Посилений рівень — лише з 2FA; і ключ 2048 для нього замалий.
        $this->actingAs($owner)->post("/developers/apps/{$app->id}/protect", ['level' => 'advanced', 'csr' => $good])->assertSessionHasErrors('level');
        $owner->forceFill(['two_factor_confirmed_at' => now()])->save();
        $this->actingAs($owner)->post("/developers/apps/{$app->id}/protect", ['level' => 'advanced', 'csr' => $good])->assertSessionHasErrors('csr');
        // Чужий застосунок недоступний.
        $this->actingAs(User::factory()->create())->post("/developers/apps/{$app->id}/protect", ['level' => 'basic', 'csr' => $good])->assertNotFound();

        $this->actingAs($owner)->post("/developers/apps/{$app->id}/protect", ['level' => 'basic', 'csr' => $good])->assertSessionHasNoErrors();
        $cert = ProtectCertificate::query()->where('developer_app_id', $app->id)->sole();
        $this->assertSame('basic', $cert->level);
        $this->assertSame(1, openssl_x509_verify($cert->certificate, openssl_pkey_get_public(app(GcIdProtect::class)->issuingPem())));
        $info = openssl_x509_parse($cert->certificate);
        $this->assertSame('URI:gcid:app:'.$app->client_id, $info['extensions']['subjectAltName']);
        $this->assertStringContainsString(GcIdProtect::policy('basic'), $info['extensions']['certificatePolicies']);
        $this->assertTrue(openssl_x509_check_private_key($cert->certificate, $key));
        $this->assertEqualsWithDelta(365, now()->diffInDays($cert->not_after), 1);

        $this->actingAs($owner)->get("/developers/apps/{$app->id}/protect/{$cert->id}?chain=1")->assertOk()
            ->assertSee('BEGIN CERTIFICATE', false);
        $this->assertSame(3, substr_count($this->actingAs($owner)->get("/developers/apps/{$app->id}/protect/{$cert->id}?chain=1")->getContent(), 'BEGIN CERTIFICATE'));

        // Стан: підписаний службовим ключем GameCon; після відкликання — revoked.
        $status = $this->getJson("/gcid-protect/status/{$cert->serial}")->assertOk()->assertJsonPath('status', 'good');
        $service = app(GcIdProtect::class)->serviceCertificate();
        $signature = base64_decode(substr((string) $status->headers->get('X-GameCon-Protect-Signature'), strlen('rsa-sha256=')));
        $this->assertSame(1, openssl_verify($status->getContent(), $signature, openssl_pkey_get_public($service->certificate), OPENSSL_ALGO_SHA256));
        $this->actingAs($owner)->post("/developers/apps/{$app->id}/protect/{$cert->id}/revoke")->assertRedirect();
        $this->getJson("/gcid-protect/status/{$cert->serial}")->assertJsonPath('status', 'revoked');
        $this->getJson('/gcid-protect/status/ABC123')->assertJsonPath('status', 'unknown');

        $this->get('/gcid-protect/root.crt')->assertOk();
        $this->get('/gcid-protect')->assertOk()->assertInertia(fn ($page) => $page->component('developers/protect')->where('ready', true)->has('levels', 3));
    }

    public function test_user_data_is_sealed_for_the_app_and_webhooks_are_signed(): void
    {
        $ca = app(GcIdProtect::class);
        $ca->init('дуже-надійний-пароль');
        $owner = User::factory()->create();
        $app = $this->devApp($owner);
        $fan = User::factory()->create(['email' => 'fan@example.com']);
        $token = app(OAuthServer::class)->personalToken($app, $fan, ['profile', 'email'])['access_token'];

        // Без сертифіката запечатати нічим.
        $this->withToken($token)->withHeader('X-GameCon-Protect', 'seal')->getJson('/api/developer/v1/userinfo')->assertStatus(409);

        [$key, $csr] = $this->csr($app->client_id);
        $cert = $ca->issue($app, $owner, $csr, 'basic');
        openssl_pkey_export($key, $keyPem);
        $sealed = $this->withToken($token)->withHeader('X-GameCon-Protect', 'seal')->getJson('/api/developer/v1/userinfo')
            ->assertOk()->assertJsonPath('kid', $cert->serial)->json('sealed');
        $this->assertStringNotContainsString('fan@example.com', $sealed);
        $this->assertSame('fan@example.com', json_decode(Jwe::open($sealed, $keyPem), true)['email']);

        // Вебхук: дані зашифровано, підпис GameCon перевіряється службовим сертифікатом.
        Http::fake(['hooks.example.com/*' => Http::response('ok')]);
        $app->forceFill(['webhook_url' => 'https://hooks.example.com/gc', 'webhook_secret' => 'whsec_test'])->save();
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/protect/seal", ['on' => true])->assertSessionHasNoErrors();
        $this->actingAs($owner)->post("/developers/apps/{$app->id}/webhook/test")->assertSessionHas('success');
        $service = $ca->serviceCertificate();
        Http::assertSent(function (HttpRequest $request) use ($keyPem, $service) {
            $body = json_decode($request->body(), true);
            $signature = base64_decode(substr($request->header('X-GameCon-Protect-Signature')[0], strlen('rsa-sha256=')));
            $signed = $request->header('X-GameCon-Timestamp')[0].'.'.$request->body();

            return ! isset($body['data'])
                && json_decode(Jwe::open($body['sealed'], $keyPem), true)['message'] !== null
                && $request->header('X-GameCon-Protect-Certificate')[0] === $service->serial
                && openssl_verify($signed, $signature, openssl_pkey_get_public($service->certificate), OPENSSL_ALGO_SHA256) === 1;
        });
    }

    public function test_admin_revokes_certificate_and_ca_not_ready_blocks_issuing(): void
    {
        $owner = User::factory()->create();
        $app = $this->devApp($owner);
        [, $csr] = $this->csr($app->client_id);
        $this->actingAs($owner)->post("/developers/apps/{$app->id}/protect", ['level' => 'basic', 'csr' => $csr])->assertSessionHasErrors('csr');
        $this->get('/gcid-protect/root.crt')->assertNotFound();

        app(GcIdProtect::class)->init('дуже-надійний-пароль');
        $cert = app(GcIdProtect::class)->issue($app, $owner, $csr, 'basic');
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($owner)->get('/admin/gcid-protect')->assertForbidden();
        $this->actingAs($admin)->get('/admin/gcid-protect')->assertOk()->assertInertia(fn ($page) => $page->component('admin/gcid-protect')->where('active', 1));
        $this->actingAs($admin)->post("/admin/gcid-protect/{$cert->id}/revoke", ['reason' => 'Ключ скомпрометовано'])->assertRedirect();
        $this->assertSame('revoked', $cert->fresh()->status());
        $this->assertSame('Ключ скомпрометовано', $cert->fresh()->revoke_reason);
    }
}
