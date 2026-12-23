<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Community;
use App\Models\Game;
use App\Models\Message;
use App\Models\Post;
use App\Models\User;
use App\Notifications\AccountDeletionNotice;
use App\Services\Account\AccountDeletion;
use App\Services\Auth\AccountSecurity;
use App\Services\CommunityService;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Видалення акаунта: 14 днів на роздуми, спадок спільнот і кланів, файли, облік оплат. */
class AccountDeletionTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_within_two_weeks_cancels_deletion(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->delete('/settings/profile', ['password' => 'password'])->assertRedirect('/login');
        app(AccountDeletion::class)->purgeDue();
        $this->assertNotNull($user->fresh());

        app(AccountSecurity::class)->logLogin($user->fresh(), 'password', true);
        $this->assertNull($user->fresh()->delete_at);
        $this->travel(15)->days();
        $this->assertSame(0, app(AccountDeletion::class)->purgeDue());
    }

    public function test_code_from_email_works_instead_of_password(): void
    {
        Notification::fake();
        $user = User::factory()->create();
        $this->actingAs($user)->postJson('/settings/profile/delete-code')->assertOk();
        $code = '';
        Notification::assertSentTo($user, AccountDeletionNotice::class, function (AccountDeletionNotice $n) use (&$code) {
            $code = $n->value;

            return $n->step === 'code';
        });
        $this->actingAs($user)->deleteJson('/settings/profile', ['code' => $code === '111111' ? '222222' : '111111'])->assertStatus(422)->assertJsonValidationErrors('code');
        $this->actingAs($user)->deleteJson('/settings/profile', [])->assertStatus(422);
        $this->actingAs($user)->delete('/settings/profile', ['code' => $code])->assertRedirect('/login');
        $this->assertNotNull($user->fresh()->delete_at);
    }

    public function test_purge_hands_over_groups_and_erases_files_but_keeps_payments(): void
    {
        Storage::fake('public');
        [$user, $heir, $friend] = User::factory()->count(3)->create();
        Storage::disk('public')->put('avatars/a.webp', 'x');
        $user->forceFill(['avatar_path' => 'avatars/a.webp'])->save();

        $community = app(CommunityService::class)->create($user, ['name' => 'Спільна', 'privacy' => 'open', 'category' => 'games']);
        $alone = app(CommunityService::class)->create($user, ['name' => 'Порожня', 'privacy' => 'open', 'category' => 'games']);
        app(CommunityService::class)->join($community, $heir);
        $clan = Clan::query()->create(['name' => 'Вовки', 'slug' => 'vovky', 'tag' => 'VVK', 'owner_id' => $user->id, 'type' => 'clan', 'game_id' => Game::query()->create(['name' => 'Гра', 'slug' => 'gra', 'letter' => 'Г', 'category' => 'shooter'])->id, 'features' => []]);
        ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $user->id, 'rank' => Clan::LEADER_RANK, 'status' => 'active']);
        ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $heir->id, 'rank' => 1, 'status' => 'active']);

        $post = Post::factory()->create(['author_id' => $user->id]);
        Storage::disk('public')->put('posts/p.webp', 'x');
        $post->attachments()->create(['type' => 'image', 'path' => 'posts/p.webp', 'position' => 0]);
        $messenger = app(Messenger::class);
        $chat = $messenger->direct($user, $friend);
        $mine = $messenger->send($chat, $user, 'Привіт');
        DB::table('payment_orders')->insert(['code' => 'A1', 'user_id' => $user->id, 'target_type' => 'user', 'target_id' => $user->id, 'kind' => 'product', 'product' => 'plus_month', 'price' => 99, 'amount' => 99, 'status' => 'paid', 'paid_at' => now(), 'expires_at' => now(), 'created_at' => now(), 'updated_at' => now()]);

        app(AccountDeletion::class)->request($user, false);
        $this->travel(15)->days();
        $this->assertSame(1, app(AccountDeletion::class)->purgeDue());

        $this->assertNull(User::query()->find($user->id));
        $this->assertSame($heir->id, $community->fresh()->owner_id);
        $this->assertSame('owner', $community->fresh()->membershipFor($heir)->role);
        $this->assertNull(Community::query()->find($alone->id));
        $this->assertSame($heir->id, $clan->fresh()->owner_id);
        $this->assertNull($post->fresh());
        Storage::disk('public')->assertMissing(['avatars/a.webp', 'posts/p.webp']);
        $this->assertSame('Привіт', $mine->fresh()->body);
        $this->assertNull($mine->fresh()->user_id);
        $this->assertDatabaseHas('payment_archive', ['former_user_id' => $user->id, 'product' => 'plus_month', 'amount' => 99]);
    }

    public function test_messages_are_erased_when_asked(): void
    {
        [$user, $friend] = User::factory()->count(2)->create();
        $messenger = app(Messenger::class);
        $chat = $messenger->direct($user, $friend);
        $mine = $messenger->send($chat, $user, 'Секрет');
        $theirs = $messenger->send($chat, $friend, 'Відповідь');
        app(AccountDeletion::class)->request($user, true);
        app(AccountDeletion::class)->purge($user->fresh());
        $this->assertNull(Message::withTrashed()->find($mine->id));
        $this->assertNotNull($theirs->fresh());
    }

    public function test_only_admin_cannot_leave_the_site_without_a_successor(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $this->actingAs($admin)->deleteJson('/settings/profile', ['password' => 'password'])->assertStatus(422);
        $this->assertNull($admin->fresh()->delete_at);
        auth()->logout();
        $this->get('/account-deletion')->assertOk()->assertSee('14 днів');
    }
}
