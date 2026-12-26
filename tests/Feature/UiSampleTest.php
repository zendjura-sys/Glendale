<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class UiSampleTest extends TestCase
{
    use RefreshDatabase;

    public function test_sample_is_for_admins_and_the_address_decides_the_theme(): void
    {
        $this->get('/admin/ui')->assertRedirect('/login');
        $this->actingAs(User::factory()->create())->get('/admin/ui/dark')->assertForbidden();

        $this->actingAs(User::factory()->admin()->create());
        $this->get('/admin/ui')->assertOk()->assertInertia(fn ($page) => $page->component('admin/ui'));
        foreach (['light', 'dark'] as $theme) {
            $this->get("/admin/ui/{$theme}")->assertOk()->assertSee('data-theme="'.$theme.'"', false)->assertSee('data-theme-pref="'.$theme.'"', false);
        }
        $this->get('/admin/ui/pink')->assertNotFound();
    }
}
