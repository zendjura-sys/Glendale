<?php

namespace Tests\Feature;

use App\Models\AccessRecovery;
use App\Models\LoginEvent;
use App\Models\SupportTicket;
use App\Models\User;
use App\Notifications\AccessRecoveryNotice;
use App\Services\Antispam\HumanCheck;
use App\Services\Antispam\LoginGuard;
use App\Services\Auth\AccessRecoveries;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Непомітна перевірка браузера, підбір паролів і повернення доступу через підтримку. */
class HumanCheckTest extends TestCase
{
    use RefreshDatabase;

    private function solve(): string
    {
        $issued = $this->getJson('/human-check')->assertOk()->json();
        for ($n = 0; ; $n++) {
            if (HumanCheck::solved($issued['task'].'.'.$n, $issued['bits'])) {
                return $issued['task'].'.'.$n;
            }
        }
    }

    public function test_answer_works_once_and_cannot_be_forged(): void
    {
        $check = app(HumanCheck::class);
        $answer = $this->solve();
        $this->assertFalse($check->passes(null));
        $this->assertFalse($check->passes(preg_replace('/\.1[3-9]\./', '.1.', $answer)));
        $this->assertTrue($check->passes($answer));
        $this->assertFalse($check->passes($answer));

        $late = $this->solve();
        $this->travel(HumanCheck::MINUTES + 1)->minutes();
        $this->assertFalse($check->passes($late));
    }

    public function test_tasks_get_harder_for_one_address(): void
    {
        $check = app(HumanCheck::class);
        $first = $check->issue('203.0.113.5')['bits'];
        for ($i = 0; $i < 50; $i++) {
            $last = $check->issue('203.0.113.5')['bits'];
        }
        $this->assertSame(HumanCheck::BASE_BITS, $first);
        $this->assertGreaterThan($first, $last);
        $this->assertSame(HumanCheck::BASE_BITS, $check->issue('203.0.113.9')['bits']);
    }

    public function test_registration_needs_a_solved_task(): void
    {
        config(['antifraud.human_check' => true]);
        $form = [
            'first_name' => 'Нова', 'last_name' => 'Людина', 'username' => 'novaliudyna', 'email' => 'nova@example.com',
            'password' => 'Sup3r-Secret-9', 'password_confirmation' => 'Sup3r-Secret-9', 'birthday' => '2000-01-01', 'terms' => '1',
        ];
        $this->post('/register', $form)->assertSessionHasErrors('email');
        $this->assertDatabaseMissing('users', ['email' => 'nova@example.com']);
        $this->post('/register', [...$form, 'human' => $this->solve()])->assertSessionHasNoErrors();
        $this->assertDatabaseHas('users', ['email' => 'nova@example.com']);
    }

    public function test_login_asks_only_after_mistakes_and_stops_guessing(): void
    {
        config(['antifraud.human_check' => true]);
        $user = User::factory()->create();
        for ($i = 0; $i < 3; $i++) {
            $this->post('/login', ['email' => $user->email, 'password' => 'wrong'])->assertSessionHasErrors('email');
        }
        $this->post('/login', ['email' => $user->email, 'password' => 'password'])->assertSessionHasErrors('email');
        $this->assertGuest();
        $this->post('/login', ['email' => $user->email, 'password' => 'password', 'human' => $this->solve()])->assertSessionHasNoErrors();
        $this->assertAuthenticatedAs($user);

        for ($i = 0; $i < LoginGuard::MAX_PER_IP; $i++) {
            app(LoginGuard::class)->failed("u{$i}@example.com", '127.0.0.1');
        }
        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'password'])->assertStatus(422);
    }

    public function test_support_returns_access_after_waiting(): void
    {
        Notification::fake();
        $user = User::factory()->create(['username' => 'lostmail', 'last_seen_at' => null]);
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $ask = ['login' => 'lostmail', 'contact_email' => 'new@example.com', 'story' => 'Це мій акаунт, створив його торік у травні.'];
        $known = $this->postJson('/account-recovery/support', $ask)->assertOk()->json();
        $this->assertSame($known, $this->postJson('/account-recovery/support', [...$ask, 'login' => 'nobody'])->assertOk()->json());
        $this->assertSame(1, AccessRecovery::query()->count());
        Notification::assertSentTo($user, AccessRecoveryNotice::class);

        $ticket = SupportTicket::query()->firstOrFail();
        $moderator = User::factory()->create(['role' => User::ROLE_MODERATOR]);
        $this->actingAs($moderator)->post("/admin/support/{$ticket->id}/access", ['approve' => true])->assertForbidden();
        $this->actingAs($admin)->post("/admin/support/{$ticket->id}/access", ['approve' => true])->assertSessionHasNoErrors();
        auth()->logout();

        $this->assertSame(0, app(AccessRecoveries::class)->release());
        $this->travel(AccessRecoveries::WAIT_HOURS + 1)->hours();
        $this->assertSame(1, app(AccessRecoveries::class)->release());
        $link = null;
        Notification::assertSentOnDemand(AccessRecoveryNotice::class, function (AccessRecoveryNotice $n) use (&$link) {
            $link = $n->step === 'link' ? $n->url : $link;

            return true;
        });
        $this->assertStringContainsString('/reset-password/', (string) $this->get((string) $link)->assertRedirect()->headers->get('Location'));
        $this->get('/account-recovery/support/'.AccessRecovery::query()->value('id').'/open')->assertForbidden();
    }

    public function test_owner_stops_a_stranger(): void
    {
        Notification::fake();
        $user = User::factory()->create(['username' => 'owner1', 'last_seen_at' => null]);
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $service = app(AccessRecoveries::class);
        $service->ask('owner1', 'thief@example.com', 'Дуже прошу повернути акаунт.');
        $cancel = null;
        Notification::assertSentTo($user, AccessRecoveryNotice::class, function (AccessRecoveryNotice $n) use (&$cancel) {
            $cancel = $n->url;

            return true;
        });
        $this->get((string) $cancel)->assertOk();
        $this->assertSame(AccessRecovery::PENDING, AccessRecovery::query()->value('status'));
        $this->post((string) $cancel)->assertRedirect('/login');
        $this->assertSame(AccessRecovery::CANCELLED, AccessRecovery::query()->value('status'));

        // Власник увійшов, поки тривало очікування, — посилання не піде нікому.
        $this->travel(2)->days();
        $service->ask('owner1', 'thief@example.com', 'Дуже прошу повернути акаунт.');
        $service->approve(AccessRecovery::query()->latest('id')->firstOrFail(), $admin);
        $this->travel(1)->hours();
        LoginEvent::query()->create(['user_id' => $user->id, 'method' => 'password', 'success' => true, 'ip' => '1.1.1.1', 'user_agent' => 'x', 'created_at' => now()]);
        $this->travel(AccessRecoveries::WAIT_HOURS)->hours();
        $this->assertSame(0, $service->release());
        // Акаунти персоналу так не повертаємо.
        $service->ask((string) $admin->username, 'thief@example.com', 'Я адміністратор, повірте.');
        $this->assertSame(2, AccessRecovery::query()->count());
    }
}
