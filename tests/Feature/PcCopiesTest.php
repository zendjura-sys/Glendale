<?php

namespace Tests\Feature;

use App\Models\PcCopy;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Pc\PcCopies;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class PcCopiesTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/site/pc/copies';

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken(app(ApiTokens::class)->issue($user, 'pc'));
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function body(string $device, array $data = ['look' => ['theme' => 'light']]): array
    {
        return ['device' => $device, 'platform' => 'windows', 'format' => 1, 'data' => json_encode($data, JSON_UNESCAPED_UNICODE)];
    }

    public function test_two_computers_keep_their_own_copies_and_only_the_owner_sees_them(): void
    {
        $user = User::factory()->create();
        [$home, $work] = [(string) Str::uuid(), (string) Str::uuid()];
        $this->as($user)->putJson(self::URL, $this->body($home))->assertOk();
        $this->travel(1)->minutes();
        $this->putJson(self::URL, $this->body($work, ['hotkeys' => ['shot' => 'F9']]))->assertOk();
        $this->putJson(self::URL, $this->body($work, ['hotkeys' => ['shot' => 'F10']]))->assertOk();
        $this->getJson(self::URL)->assertOk()->assertJsonCount(2, 'copies')
            ->assertJsonPath('copies.0.device', $work)->assertJsonPath('copies.0.data.hotkeys.shot', 'F10')->assertJsonPath('copies.1.data.look.theme', 'light');

        $this->as(User::factory()->create())->getJson(self::URL)->assertJsonCount(0, 'copies');
        $this->deleteJson(self::URL.'/'.$home)->assertOk();
        $this->assertSame(2, PcCopy::query()->count());
        $this->as($user)->deleteJson(self::URL.'/'.$home)->assertOk();
        $this->assertSame(1, PcCopy::query()->count());
    }

    public function test_keys_and_passwords_never_reach_the_database(): void
    {
        $studio = ['rtmp' => ['url' => 'rtmp://x', 'key' => 'live_secret'], 'collections' => [['name' => 'Гра', 'scenes' => [['sources' => [['kind' => 'browser', 'props' => ['url' => 'https://x/live_secret', 'text' => 'Привіт']]]]]]], 'recording' => ['folder' => 'C:/Users/live_secret', 'format' => 'mkv']];
        $this->as(User::factory()->create())->putJson(self::URL, $this->body((string) Str::uuid(), ['studio' => $studio]))->assertOk();
        $raw = (string) PcCopy::query()->toBase()->value('data');
        $this->assertStringNotContainsString('live_secret', $raw);
        $this->assertSame('Привіт', json_decode(PcCopy::query()->sole()->data, true)['studio']['collections'][0]['scenes'][0]['sources'][0]['props']['text']);
    }

    public function test_empty_objects_and_strings_come_back_as_they_were(): void
    {
        $this->as(User::factory()->create())->putJson(self::URL, [...$this->body((string) Str::uuid()), 'data' => '{"look":{"profiles":{},"modules":[],"name":" "}}'])->assertOk();
        $this->assertStringContainsString('"look":{"profiles":{},"modules":[],"name":" "}', (string) $this->getJson(self::URL)->getContent());
    }

    public function test_size_format_and_number_of_computers_are_limited(): void
    {
        $user = User::factory()->create();
        $this->as($user)->putJson(self::URL, $this->body((string) Str::uuid(), ['look' => ['theme' => str_repeat('а', PcCopies::MAX_BYTES)]]))->assertStatus(422);
        $this->putJson(self::URL, $this->body((string) Str::uuid(), ['session' => ['x' => 1]]))->assertStatus(422);
        $this->putJson(self::URL, $this->body('не-uuid'))->assertStatus(422);
        $first = (string) Str::uuid();
        $this->putJson(self::URL, $this->body($first))->assertOk();
        for ($i = 0; $i < PcCopies::MAX; $i++) {
            $this->travel(1)->minutes();
            $this->putJson(self::URL, $this->body((string) Str::uuid()))->assertOk();
        }
        $this->assertSame(PcCopies::MAX, PcCopy::query()->count());
        $this->assertFalse(PcCopy::query()->where('device', $first)->exists());
    }

    public function test_plugin_off_closes_copies(): void
    {
        app(Plugins::class)->set(PcCopies::PLUGIN, false);
        $this->as(User::factory()->create())->getJson(self::URL)->assertStatus(404);
    }
}
