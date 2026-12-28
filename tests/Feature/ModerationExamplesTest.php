<?php

namespace Tests\Feature;

use App\Models\Movie;
use App\Models\Post;
use App\Models\User;
use App\Services\Antispam\LinkFilter;
use App\Services\Antispam\PhishingGuard;
use App\Services\Moderation\ContentFilter;
use App\Services\Moderation\ToxicComments;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Модерація на живих прикладах: не чіпає нормальне й не пропускає погане. */
class ModerationExamplesTest extends TestCase
{
    use RefreshDatabase;

    public function test_comment_examples(): void
    {
        $examples = require base_path('tests/Fixtures/moderation.php');
        $toxic = app(ToxicComments::class);
        $wrong = [];
        foreach (['ok' => [0, 24], 'ask' => [25, 69], 'hide' => [70, 100]] as $kind => [$min, $max]) {
            foreach ($examples[$kind] as $text) {
                $score = $toxic->score($text)['score'];
                if ($score < $min || $score > $max) {
                    $wrong[] = "{$kind} {$score}: {$text}";
                }
            }
        }
        $this->assertSame([], $wrong);
    }

    public function test_masking_examples(): void
    {
        foreach ((require base_path('tests/Fixtures/moderation.php'))['mask'] as $from => $to) {
            $this->assertSame($to, app(ContentFilter::class)->clean((string) $from));
        }
    }

    public function test_insult_is_seen_even_after_masking(): void
    {
        $post = Post::factory()->create(['visibility' => 'public']);
        $me = User::factory()->create();
        $this->actingAs($me)->postJson("/posts/{$post->id}/comments", ['body' => 'ти мудак'])->assertSuccessful();
        $comment = $post->comments()->sole();
        $this->assertSame('ти м****', $comment->body);
        $this->assertNotNull($comment->hidden_at);
    }

    public function test_muted_person_cannot_comment_movies_and_words_are_masked(): void
    {
        $movie = Movie::query()->create(['title' => 'Дюна', 'slug' => 'dune', 'type' => 'movie', 'is_published' => true]);
        $me = User::factory()->create();
        $this->actingAs($me)->postJson("/cinema/{$movie->slug}/comments", ['body' => 'Це пиздец'])->assertSuccessful();
        $this->assertSame('Це п*****', $movie->comments()->sole()->body);
        $me->forceFill(['muted_until' => now()->addHour()])->save();
        $this->postJson("/cinema/{$movie->slug}/comments", ['body' => 'Привіт'])->assertUnprocessable();
    }

    public function test_links_that_look_bad_but_are_fine(): void
    {
        $guard = app(PhishingGuard::class);
        foreach (['google.com.ua', 'google.pl', 'paypal.me', 's.team', 'store.steampowered.com', 'discord.new', 'steamdb.info'] as $host) {
            $this->assertNull($guard->imitates($host), $host);
        }
        foreach (['steamcommunnity.com', 'discord-nitro.xyz', 'gooogle.com', 'stеamcommunity.com', 'rob1ox.com'] as $host) {
            $this->assertNotNull($guard->imitates($host), $host);
        }
        $this->assertSame([], LinkFilter::hosts('граю в Roblox.Хто зі мною?'));
        $this->assertSame(['сайт.укр'], LinkFilter::hosts('сайт.укр'));
    }
}
