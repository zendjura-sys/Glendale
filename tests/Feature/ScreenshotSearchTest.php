<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\User;
use App\Services\Ai\AiAssistant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class ScreenshotSearchTest extends TestCase
{
    use RefreshDatabase;

    public function test_screenshot_opens_recognised_game(): void
    {
        Game::query()->create(['name' => 'Celeste', 'slug' => 'celeste', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $this->mock(AiAssistant::class, fn ($m) => $m->shouldReceive('recognizeScreenshot')->andReturn(['kind' => 'game', 'name' => 'Celeste']));

        $this->actingAs(User::factory()->create())
            ->post('/search/screenshot', ['image' => UploadedFile::fake()->image('shot.png')], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('found', true)->assertJsonPath('kind', 'game')->assertJsonPath('href', '/games/celeste');
    }

    public function test_unrecognised_screenshot_explains(): void
    {
        $this->mock(AiAssistant::class, fn ($m) => $m->shouldReceive('recognizeScreenshot')->andReturn(null));

        $this->actingAs(User::factory()->create())
            ->post('/search/screenshot', ['image' => UploadedFile::fake()->image('shot.png')], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('found', false);
    }
}
