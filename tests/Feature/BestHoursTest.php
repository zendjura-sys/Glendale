<?php

namespace Tests\Feature;

use App\Models\Like;
use App\Models\Post;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Profile\BestHours;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/** T122: коли на записи автора реагують найчастіше. */
class BestHoursTest extends TestCase
{
    use RefreshDatabase;

    /** @param array<string, int> $times година UTC → скільки вподобань */
    private function likes(User $author, array $times): void
    {
        $post = Post::factory()->create(['author_id' => $author->id]);
        foreach ($times as $time => $count) {
            foreach (User::factory()->count($count)->create() as $fan) {
                Like::query()->forceCreate(['user_id' => $fan->id, 'likeable_type' => $post->getMorphClass(), 'likeable_id' => $post->id, 'created_at' => $time]);
            }
        }
    }

    public function test_best_hours_follow_the_authors_clock(): void
    {
        $this->travelTo(Carbon::parse('2026-12-26 18:30:00', 'UTC'));
        $author = User::factory()->create(['timezone' => 'Europe/Kyiv']);
        $this->likes($author, ['2026-12-25 17:10:00' => 25, '2026-12-24 18:59:00' => 15, '2026-12-23 08:00:00' => 8, '2026-12-22 03:00:00' => 4]);

        $response = $this->actingAs($author)->getJson('/me/best-hours')->assertOk()->assertJsonPath('enough', true);
        // 17:10 UTC узимку — це 19:10 у Києві. 20:00 уже минула (зараз 20:30), тож пропонуємо завтра.
        $this->assertSame(['19:00', '20:00', '10:00'], array_column($response->json('hours'), 'hour'));
        $this->assertTrue(Carbon::parse($response->json('hours.1.at'))->equalTo('2026-12-27 18:00:00'));

        $author->forceFill(['timezone' => 'America/New_York'])->save();
        $this->assertSame('12:00', app(BestHours::class)->for($author->fresh())['hours'][0]['hour']);
    }

    public function test_new_author_gets_no_guess_and_own_or_old_reactions_do_not_count(): void
    {
        $author = User::factory()->create();
        $this->likes($author, [now()->subDays(2)->toDateTimeString() => 30, now()->subDays(40)->toDateTimeString() => 30]);

        $token = app(ApiTokens::class)->issue($author, 'x');
        $this->withToken($token)->getJson('/api/v1/site/me/best-hours')->assertOk()->assertExactJson(['hours' => [], 'enough' => false]);
    }
}
