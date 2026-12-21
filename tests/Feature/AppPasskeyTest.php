<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Laravel\Passkeys\Actions\VerifyPasskey;
use Laravel\Passkeys\Passkey;
use ParagonIE\ConstantTime\Base64UrlSafe;
use Tests\TestCase;

class AppPasskeyTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/auth/passkey/';

    public function test_disabled_without_release_certificates(): void
    {
        config(['fortify.passkeys.android_fingerprints' => []]);
        $this->getJson(self::URL.'status')->assertJsonPath('enabled', false);
        $this->postJson(self::URL.'options')->assertNotFound();
    }

    private function startPasskey(): string
    {
        $fingerprint = implode(':', array_fill(0, 32, 'AB'));
        config(['fortify.passkeys.android_fingerprints' => [$fingerprint]]);
        $this->getJson('/.well-known/assetlinks.json')->assertJsonFragment(['relation' => ['delegate_permission/common.get_login_creds'], 'sha256_cert_fingerprints' => [$fingerprint]]);
        $this->getJson(self::URL.'status')->assertJsonPath('enabled', true);

        return $this->postJson(self::URL.'options')->assertOk()->assertJsonStructure(['ticket', 'options' => ['challenge', 'rpId']])->assertJsonPath('options.userVerification', 'required')->json('ticket');
    }

    public function test_invalid_response_cannot_create_a_session(): void
    {
        $ticket = $this->startPasskey();
        $this->postJson(self::URL.'verify', ['ticket' => $ticket, 'credential' => []])->assertUnprocessable();
        $this->travel(91)->seconds();
        $this->assertFalse(Cache::has('android-passkey:'.$ticket));
        $this->assertDatabaseCount('api_tokens', 0);
    }

    public function test_verified_credential_uses_existing_login_and_consumes_ticket(): void
    {
        $ticket = $this->startPasskey();
        $passkey = new Passkey;
        $passkey->setRelation('user', User::factory()->create());
        $this->mock(VerifyPasskey::class)->shouldReceive('__invoke')->once()->andReturn($passkey);
        $body = ['ticket' => $ticket, 'credential' => [
            'id' => 'YQ', 'rawId' => 'YQ', 'type' => 'public-key',
            'response' => [
                'clientDataJSON' => Base64UrlSafe::encodeUnpadded(json_encode(['type' => 'webauthn.get', 'challenge' => 'YQ', 'origin' => 'https://example.org'])),
                'authenticatorData' => Base64UrlSafe::encodeUnpadded(str_repeat("\0", 37)),
                'signature' => 'YQ',
            ],
        ]];
        $this->postJson(self::URL.'verify', $body)->assertOk()->assertJsonStructure(['token', 'user']);
        $this->postJson(self::URL.'verify', $body)->assertUnprocessable()->assertJsonValidationErrors('ticket');
        $this->assertDatabaseCount('api_tokens', 1);
    }
}
