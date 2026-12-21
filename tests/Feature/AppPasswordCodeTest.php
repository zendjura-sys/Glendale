<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\AppPasswordCode;
use App\Services\Auth\ApiTokens;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class AppPasswordCodeTest extends TestCase
{
    use RefreshDatabase;

    private function requestCode(User $user): array
    {
        Notification::fake();
        $data = ['email' => $user->email];
        $this->postJson('/api/v1/auth/password/code', $data)->assertOk()->assertExactJson(['ok' => true]);
        $this->postJson('/api/v1/auth/password/code', $data)->assertOk();
        Notification::assertSentToTimes($user, AppPasswordCode::class, 1);
        $password = 'Example$Password123!';

        return $data + ['code' => Notification::sent($user, AppPasswordCode::class)->first()->code, 'password' => $password, 'password_confirmation' => $password];
    }

    public function test_code_only_works_once_and_revokes_app_tokens(): void
    {
        $user = User::factory()->create();
        app(ApiTokens::class)->issue($user);
        $data = $this->requestCode($user);
        $this->postJson('/api/v1/auth/password/reset', array_replace($data, ['password_confirmation' => 'wrong']))->assertUnprocessable();
        $this->postJson('/api/v1/auth/password/reset', $data)->assertOk();
        $this->assertTrue(Hash::check($data['password'], $user->refresh()->password));
        $this->assertDatabaseMissing('api_tokens', ['user_id' => $user->id]);
        $this->postJson('/api/v1/auth/password/reset', $data)->assertUnprocessable();
    }

    public function test_expiry_and_attempt_limit(): void
    {
        $data = $this->requestCode(User::factory()->create());
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/password/reset', array_replace($data, ['code' => '000000']))->assertUnprocessable();
        }
        $this->postJson('/api/v1/auth/password/reset', $data)->assertUnprocessable();
        $data = $this->requestCode(User::factory()->create());
        $this->travel(11)->minutes();
        $this->postJson('/api/v1/auth/password/reset', $data)->assertUnprocessable();
    }

    public function test_unknown_email_gets_same_response(): void
    {
        Notification::fake();
        $this->postJson('/api/v1/auth/password/code', ['email' => 'unknown@example.org'])->assertOk()->assertExactJson(['ok' => true]);
        Notification::assertNothingSent();
    }
}
