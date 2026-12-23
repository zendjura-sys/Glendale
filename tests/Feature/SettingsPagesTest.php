<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\NotifyPrefs;
use App\Support\ProfileBlocks;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Налаштування зібрано за темами: кожна сторінка відповідає за своє, а картка зберігає лише себе. */
class SettingsPagesTest extends TestCase
{
    use RefreshDatabase;

    public function test_each_topic_has_its_own_page(): void
    {
        $this->actingAs(User::factory()->create());

        $this->get('/settings/appearance')->assertInertia(fn (Assert $page) => $page->has('palettes')->missing('quiet')->missing('muteWords')->missing('modes'));
        $this->get('/settings/notifications')->assertInertia(fn (Assert $page) => $page->component('settings/notifications')->has('quiet')->has('notify')->has('keywords.list')->where('news', false));
        $this->get('/settings/feed')->assertInertia(fn (Assert $page) => $page->component('settings/feed')->has('muteWords')->where('hideProfanity', false));
        $this->get('/settings/navigation')->assertInertia(fn (Assert $page) => $page->has('modes')->has('sectionsChoice'));
        $this->get('/settings/privacy-check')->assertInertia(fn (Assert $page) => $page->has('groups')->has('closeFriends'));
        $this->get('/settings/social')->assertInertia(fn (Assert $page) => $page->has('seen')->has('profileBlocks')->where('profileHidden', []));
        $this->get('/settings/account')->assertInertia(fn (Assert $page) => $page->has('linked'));
        // Старі адреси ведуть туди, куди переїхав блок.
        $this->get('/settings/keyword-alerts')->assertRedirect('/settings/notifications');
        $this->get('/settings/appearance?import=abc')->assertRedirect('/settings/navigation?import=abc');
    }

    public function test_one_switch_changes_only_itself(): void
    {
        $user = User::factory()->create(['is_private' => true]);
        $user->mergePref(['palette' => 'ocean', 'languages' => ['uk'], 'looking_for_group' => true, 'quiet_enabled' => true, 'quiet_from' => '22:00', 'quiet_to' => '07:00']);

        $this->actingAs($user)->from('/settings/feed')->put('/settings/appearance', ['hide_spoilers' => true])->assertRedirect('/settings/feed');
        $this->patch('/settings/profile', ['first_name' => 'Іра', 'last_name' => 'К', 'username' => $user->username, 'email' => $user->email])->assertSessionHasNoErrors();

        $user->refresh();
        $this->assertTrue($user->pref('hide_spoilers'));
        $this->assertTrue($user->is_private);
        $this->assertSame(['ocean', ['uk'], true, true, '22:00'], [$user->pref('palette'), $user->pref('languages'), $user->pref('looking_for_group'), $user->pref('quiet_enabled'), $user->pref('quiet_from')]);
    }

    public function test_email_switch_and_the_unsubscribe_link_agree(): void
    {
        $user = User::factory()->create(['email_social' => true]);
        $this->actingAs($user)->put('/settings/appearance', ['notify' => ['email' => false]])->assertSessionHasNoErrors();
        $this->assertFalse($user->refresh()->email_social);

        $this->put('/settings/appearance', ['notify' => ['email' => true]]);
        $this->assertTrue($user->refresh()->email_social);
        // Відписка з листа вимикає й перемикач.
        $user->forceFill(['email_social' => false])->save();
        $this->assertFalse(NotifyPrefs::for($user)['email']);
    }

    public function test_owner_hides_profile_blocks(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->put('/settings/appearance', ['profile_hidden' => ['friends', 'friends']])->assertSessionHasNoErrors();
        $this->put('/settings/appearance', ['profile_hidden' => ['nope']])->assertSessionHasErrors('profile_hidden.0');

        $user->refresh();
        $this->assertNotContains('friends', ProfileBlocks::shown($user));
        $this->assertContains('friends', ProfileBlocks::visible($user->pref('profile_blocks')));
        $this->get('/'.$user->username)->assertInertia(fn (Assert $page) => $page->where('blockOrder', fn ($order) => ! collect($order)->contains('friends')));
    }
}
