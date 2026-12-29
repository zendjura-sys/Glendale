<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Форми реєстрації й відновлення пароля не можна перебирати без міри. */
class AuthFormsThrottleTest extends TestCase
{
    use RefreshDatabase;

    public function test_forms_are_limited_and_pages_are_not(): void
    {
        $this->withoutVite();
        for ($i = 0; $i < 20; $i++) {
            $this->postJson('/forgot-password', ['email' => "nobody{$i}@example.com"])->assertUnprocessable();
        }
        $this->postJson('/forgot-password', ['email' => 'nobody@example.com'])->assertTooManyRequests();
        $this->postJson('/register', [])->assertTooManyRequests();
        $this->get('/forgot-password')->assertOk();
        // З іншої адреси форма працює.
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.7'])->postJson('/register', [])->assertUnprocessable();
    }
}
