<?php

namespace Tests\Feature;

use App\Services\Edge\EdgeNode;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Edge-вузол лежить: збірка й фото — з основного сервера, навіть якщо MEDIA_URL веде на вузол. */
class EdgeCdnFallbackTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        app(SiteSettings::class)->put(['edge_host' => 'https://edge.gamecon.test', 'edge_cdn' => EdgeNode::EDGE]);
        config(['app.url' => 'https://gamecon.test', 'filesystems.disks.public.url' => 'https://edge.gamecon.test/storage']);
    }

    public function test_dead_edge_is_detected_at_once_by_edge_check(): void
    {
        Http::fake(['edge.gamecon.test/*' => Http::response('', 502)]);

        $this->assertSame(0, Artisan::call('edge:check'));

        $edge = app(EdgeNode::class);
        $this->assertFalse($edge->cdn());
        $edge->apply();
        $this->assertSame('https://gamecon.test/storage/a.jpg', Storage::disk('public')->url('a.jpg'));
    }

    public function test_live_edge_serves_files(): void
    {
        Http::fake(['edge.gamecon.test/*' => Http::response('ok')]);

        $this->assertSame(0, Artisan::call('edge:check'));

        $edge = app(EdgeNode::class);
        $this->assertTrue($edge->cdn());
        $edge->apply();
        $this->assertSame('https://edge.gamecon.test/storage/a.jpg', Storage::disk('public')->url('a.jpg'));
    }
}
