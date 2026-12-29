<?php

namespace Tests\Feature;

use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;
use ZipArchive;

/** T152: сторінка про моди й справжній приклад архіву. */
class DeveloperModsTest extends TestCase
{
    use RefreshDatabase;

    public function test_guests_read_page_and_sample_is_a_valid_mod(): void
    {
        $this->withoutVite();
        $page = $this->get('/developers/mods')->assertOk()->assertInertia(fn (Assert $page) => $page->component('developers/mods')->where('files', true));
        $path = public_path((string) $page->inertiaProps('sample'));
        $zip = new ZipArchive;
        $this->assertTrue($zip->open($path) === true);
        $card = json_decode((string) $zip->getFromName('mod.json'), true);
        $this->assertSame(['wrong-system', 1], [$card['game'], $card['format']]);
        $this->assertNotFalse($zip->locateName('story/01-lantern.txt'));
        $zip->close();

        app(Plugins::class)->set('developers', false);
        $this->get('/developers/mods')->assertNotFound();
    }
}
