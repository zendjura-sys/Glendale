<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Перелік розділів налаштувань (T65): відкривається, а кожна адреса з нього справжня. */
class SettingsHomeTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_list_opens_and_every_section_has_a_page(): void
    {
        $this->get('/settings')->assertRedirect('/login');
        $this->actingAs(User::factory()->create())->get('/settings')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('settings/index'));

        preg_match_all("#href: '(/settings/[a-z-]+)'#", (string) file_get_contents(resource_path('js/components/settings/sections.ts')), $found);
        $this->assertGreaterThanOrEqual(16, count($found[1]));
        foreach ($found[1] as $href) {
            // «Безпека» спершу просить пароль — це теж справжня сторінка.
            $this->assertContains($this->get($href)->status(), [200, 302], $href);
        }
    }
}
