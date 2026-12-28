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

        $source = (string) file_get_contents(resource_path('js/components/settings/sections.ts'));
        preg_match_all("#(?:href: |found\(\s*)'(/settings/[a-z-]+)'#", $source, $found);
        // У кожного центру — свій знак: на сайті й у застосунку.
        preg_match_all("#^        key: '([a-z]+)'#m", $source, $centers);
        $this->assertCount(7, $centers[1]);
        foreach ($centers[1] as $center) {
            $this->assertFileExists(public_path("images/gcid/centers/{$center}.svg"));
            $this->assertFileExists(base_path("mobile/assets/gcid/centers/{$center}.png"));
        }
        $this->assertGreaterThanOrEqual(16, count($found[1]));
        foreach ($found[1] as $href) {
            // «Безпека» спершу просить пароль — це теж справжня сторінка.
            $this->assertContains($this->get($href)->status(), [200, 302], $href);
        }
    }
}
