<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\Game;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Profile\DayCard;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Картка дня: лише те, що людина сама показує в профілі всім. */
class DayCardTest extends TestCase
{
    use RefreshDatabase;

    private Game $game;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        Carbon::setTestNow('2026-12-26 12:00:00');
        $this->game = Game::query()->create(['slug' => 'cs2', 'name' => 'Counter-Strike 2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
    }

    private function player(string $day = '2026-12-26', ?User $friendOf = null): User
    {
        $user = User::factory()->create(['is_private' => false]);
        DB::table('play_days')->insert(['user_id' => $user->id, 'kind' => 'game', 'subject_id' => $this->game->id, 'day' => $day]);
        if ($friendOf !== null) {
            Friendship::query()->create(['requester_id' => $friendOf->id, 'addressee_id' => $user->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        }

        return $user;
    }

    /** @return array<string, mixed> */
    private function card(User $user): array
    {
        return app(DayCard::class)->for(User::query()->findOrFail($user->id));
    }

    public function test_card_collects_the_day(): void
    {
        $user = $this->player();
        $friend = $this->player(friendOf: $user);
        DB::table('play_minutes')->insert(['user_id' => $user->id, 'day' => '2026-12-26', 'label' => 'Counter-Strike 2', 'minutes' => 95]);
        foreach (['A', 'B', 'B'] as $title) {
            DB::table('music_plays')->insert(['user_id' => $user->id, 'title' => $title, 'artist' => 'Artist', 'played_at' => now()->subHour()]);
        }
        $card = $this->card($user);
        $this->assertSame([['name' => 'Counter-Strike 2', 'minutes' => 95]], $card['games']);
        $this->assertSame([$friend->first_name ?: $friend->name], $card['mates']);
        $this->assertSame('B', $card['track']['title'] ?? null);

        // Прибраний із профілю блок ігор забирає з картки й гру, і друзів.
        $user->mergePref(['profile_hidden' => ['games']]);
        $this->assertSame([[], [], 0], [$this->card($user)['games'], $this->card($user)['mates'], $this->card($user)['minutes']]);
        $user->mergePref(['show_listening' => false]);
        $this->assertNull($this->card($user)['track']);
    }

    public function test_private_and_invisible_people_never_leak(): void
    {
        $user = $this->player();
        $this->player(friendOf: $user)->forceFill(['is_private' => true])->save();
        $this->player(friendOf: $user)->mergePref(['presence' => 'invisible']);
        $this->player(friendOf: $user)->mergePref(['together_off' => true]);
        $this->assertSame([], $this->card($user)['mates']);

        $user->mergePref(['presence' => 'invisible']);
        $this->assertSame([true, []], [$this->card($user)['closed'], $this->card($user)['games']]);
        $user->mergePref(['presence' => 'online']);
        $user->forceFill(['is_private' => true])->save();
        $this->assertTrue($this->card($user)['closed']);
    }

    public function test_yesterday_stays_until_today_has_something(): void
    {
        $user = $this->player('2026-12-25');
        $this->assertSame('2026-12-25', $this->card($user)['date']);
        $this->assertSame([], $this->card($this->player('2026-12-20'))['games']);
    }

    public function test_image_is_a_story_in_every_style(): void
    {
        $user = $this->player();
        $this->get('/day-card')->assertRedirect();
        foreach (DayCard::STYLES as $style) {
            $jpeg = (string) $this->actingAs($user)->get("/day-card/{$style}.jpg")->assertOk()->assertHeader('Content-Type', 'image/jpeg')->getContent();
            $this->assertSame([1080, 1920], array_slice(getimagesizefromstring($jpeg) ?: [], 0, 2));
        }
        $this->actingAs($user)->get('/day-card/neon.jpg')->assertNotFound();
        auth()->logout();
        $this->withToken(app(ApiTokens::class)->issue($user, 'android'))->getJson('/api/v1/site/day-card')->assertOk()
            ->assertJsonPath('empty', false)->assertJsonPath('parts', ['games']);
    }
}
