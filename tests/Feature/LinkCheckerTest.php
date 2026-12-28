<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Services\Quality\LinkChecker;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class LinkCheckerTest extends TestCase
{
    use RefreshDatabase;

    /** Каталог більший за порцію: усі адреси записано, повторний запуск не дублює. */
    public function test_collects_catalog_in_batches(): void
    {
        $links = array_map(fn (int $i) => ['store' => 's'.$i, 'url' => 'https://store.example.com/'.$i], range(1, 1201));
        Game::query()->create(['slug' => 'big', 'name' => 'Big', 'letter' => 'B', 'category' => 'pc', 'is_published' => true, 'links' => $links]);

        $this->assertSame(1201, app(LinkChecker::class)->collect());
        app(LinkChecker::class)->collect();
        $this->assertSame(1201, DB::table('link_checks')->where('source', 'game')->count());
    }
}
