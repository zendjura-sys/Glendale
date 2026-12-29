<?php

namespace Tests\Feature;

use App\Jobs\CutRecordingClip;
use App\Jobs\MakeVerticalMoment;
use App\Models\BroadcastRecording;
use App\Models\BroadcastRecordingMark;
use App\Models\Game;
use App\Models\Livecast;
use App\Models\LivecastMessage;
use App\Models\Moment;
use App\Models\User;
use App\Notifications\ClipOfWeekNotice;
use App\Services\Achievements;
use App\Services\Ai\SpeechToText;
use App\Services\Auth\ApiTokens;
use App\Services\Moments\ClipOfWeek;
use App\Support\Settings\SiteSettings;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Група 8B: ШІ-таймкоди, ШІ-обкладинки, медіакит, «Кліп тижня» в іграх і вертикальні «Моменти». */
class StreamerMediaTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Http::fake(['voice.gamecon.test/twirp/*' => Http::response([], 200)]);
        $settings = app(SiteSettings::class);
        $settings->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon']);
        $settings->putSecret('livekit_api_secret', 'test-livekit-secret-0123456789');
    }

    private function token(User $user): string
    {
        return app(ApiTokens::class)->issue($user, 'android');
    }

    private function game(string $slug = 'cs2', string $name = 'CS2'): Game
    {
        return Game::query()->create(['slug' => $slug, 'name' => $name, 'letter' => mb_substr($name, 0, 1), 'category' => 'pc', 'is_published' => true]);
    }

    private function moment(User $author, ?Game $game, string $title, string $provider = 'youtube'): Moment
    {
        return Moment::query()->create([
            'user_id' => $author->id, 'game_id' => $game?->id, 'provider' => $provider, 'external_id' => md5($title.$author->id),
            'url' => 'https://youtu.be/'.md5($title), 'embed_url' => null, 'title' => $title, 'thumbnail' => null, 'status' => 'ready',
        ]);
    }

    public function test_highlights_are_found_after_stream_and_cut_into_moments(): void
    {
        Bus::fake([CutRecordingClip::class]);
        $host = User::factory()->create();
        $token = $this->token($host);
        $id = $this->withToken($token)->postJson('/api/v1/site/livecast', ['title' => 'Клатч-вечір'])->assertCreated()->json('broadcast.id');
        $stream = Livecast::query()->findOrFail($id);
        $start = now()->subMinutes(20);
        $stream->update(['started_at' => $start]);
        $recording = BroadcastRecording::query()->create([
            'user_id' => $host->id, 'kind' => BroadcastRecording::LIVECAST, 'source_id' => $stream->id, 'title' => 'Клатч-вечір',
            'audio_only' => false, 'status' => BroadcastRecording::READY, 'duration' => 1200, 'started_at' => $start,
        ]);
        // Тиша, а на 5-й хвилині — вибух чату й подарунки.
        $fan = User::factory()->create();
        foreach (range(1, 12) as $i) {
            LivecastMessage::query()->forceCreate(['livecast_id' => $stream->id, 'user_id' => $fan->id, 'kind' => $i % 4 === 0 ? LivecastMessage::GIFT : LivecastMessage::CHAT,
                'body' => $i === 3 ? 'ЩО ЦЕ БУЛО?! 1 проти 4!!!' : 'вау', 'created_at' => $start->copy()->addSeconds(300 + $i), 'updated_at' => now()]);
        }
        LivecastMessage::query()->forceCreate(['livecast_id' => $stream->id, 'user_id' => $fan->id, 'kind' => LivecastMessage::CHAT,
            'body' => 'привіт', 'created_at' => $start->copy()->addSeconds(30), 'updated_at' => now()]);

        $this->withToken($token)->postJson("/api/v1/site/livecast/{$id}/highlights")->assertUnprocessable();
        $this->withToken($token)->postJson("/api/v1/site/livecast/{$id}/end")->assertSuccessful();

        $highlights = $this->withToken($token)->getJson("/api/v1/site/livecast/{$id}/highlights")->assertOk()->json('highlights');
        $this->assertCount(1, $highlights);
        $this->assertSame(300, $highlights[0]['at']);
        $this->assertStringContainsString('1 проти 4', $highlights[0]['label']);
        $this->assertTrue($highlights[0]['can_cut']);
        // Таймкод ліг і міткою в запис.
        $this->assertTrue(BroadcastRecordingMark::query()->where('broadcast_recording_id', $recording->id)->where('auto', true)->where('at', 300)->exists());
        $this->withToken($token)->getJson("/api/v1/site/livecast/{$id}/summary")->assertOk()->assertJsonPath('summary.highlights.0.at', 300);

        $this->withToken($this->token($fan))->getJson("/api/v1/site/livecast/{$id}/highlights")->assertForbidden();
        $cut = $this->withToken($token)->postJson("/api/v1/site/livecast/{$id}/highlights/0/cut")->assertOk()->json();
        $this->assertNotNull($cut['moment']);
        Bus::assertDispatched(CutRecordingClip::class, fn (CutRecordingClip $job) => $job->start === 290.0 && $job->end === 335.0);
        $this->withToken($token)->postJson("/api/v1/site/livecast/{$id}/highlights/5/cut")->assertNotFound();
    }

    public function test_ai_covers_for_post_stream_and_moment(): void
    {
        Storage::fake('public');
        $host = User::factory()->create();
        $other = User::factory()->create();
        $token = $this->token($host);
        $game = $this->game();

        $url = $this->withToken($token)->postJson('/api/v1/site/covers', ['target' => 'post', 'title' => 'Ранкові катки', 'game' => 'cs2'])
            ->assertOk()->assertJsonPath('caption', 'CS2')->json('url');
        $files = Storage::disk('public')->allFiles('covers/posts/'.$host->id);
        $this->assertCount(1, $files);
        $this->assertStringEndsWith($files[0], $url);
        [$w, $h] = getimagesizefromstring((string) Storage::disk('public')->get($files[0])) ?: [0, 0];
        $this->assertSame([1280, 720], [$w, $h]);
        $this->withToken($token)->postJson('/api/v1/site/covers', ['target' => 'post'])->assertUnprocessable();

        $id = $this->withToken($token)->postJson('/api/v1/site/livecast', ['title' => 'Ефір з обкладинкою', 'category' => 'CS2'])->assertCreated()->json('broadcast.id');
        $this->withToken($this->token($other))->postJson('/api/v1/site/covers', ['target' => 'livecast', 'id' => $id])->assertForbidden();
        $this->withToken($token)->postJson('/api/v1/site/covers', ['target' => 'livecast', 'id' => $id, 'caption' => 'Тільки хедшоти'])
            ->assertOk()->assertJsonPath('caption', 'Тільки хедшоти');
        $this->assertNotNull(Livecast::query()->findOrFail($id)->cover_path);

        $moment = $this->moment($host, $game, 'Ейс на Міражі');
        $this->withToken($token)->postJson('/api/v1/site/covers', ['target' => 'moment', 'id' => $moment->id])->assertOk();
        $this->assertStringContainsString('covers/moments/', (string) $moment->fresh()?->thumbnail);
    }

    public function test_media_kit_is_private_until_shared(): void
    {
        $host = User::factory()->create(['username' => 'streamer_one']);
        $token = $this->token($host);
        $id = $this->withToken($token)->postJson('/api/v1/site/livecast', ['title' => 'Перший', 'category' => 'Dota 2'])->assertCreated()->json('broadcast.id');
        Livecast::query()->whereKey($id)->update(['peak_viewers' => 42, 'started_at' => now()->subHour()]);
        $this->withToken($token)->postJson("/api/v1/site/livecast/{$id}/end")->assertSuccessful();

        $this->withToken($token)->getJson('/api/v1/site/media-kit')->assertOk()
            ->assertJsonPath('kit.public', false)->assertJsonPath('kit.audience.peak_viewers', 42)
            ->assertJsonPath('kit.streams.total', 1)->assertJsonPath('kit.streams.categories.0.name', 'Dota 2');
        $this->app['auth']->forgetGuards();
        $this->withoutToken()->get('/media-kit/streamer_one')->assertNotFound();

        $this->withToken($token)->patchJson('/api/v1/site/media-kit', ['public' => true])->assertOk()->assertJsonPath('kit.public', true);
        $this->app['auth']->forgetGuards();
        $this->withoutToken()->get('/media-kit/streamer_one?print=1')->assertOk()->assertInertia(fn (Assert $page) => $page->component('media-kit/show')
            ->where('kit.user.username', 'streamer_one')->where('print', true)->where('mine', false));
    }

    public function test_clip_of_week_in_each_game_by_votes(): void
    {
        Notification::fake();
        Cache::flush();
        $cs = $this->game();
        $dota = $this->game('dota-2', 'Dota 2');
        $alice = User::factory()->create();
        $bob = User::factory()->create();
        $a = $this->moment($alice, $cs, 'Ейс');
        $b = $this->moment($bob, $cs, 'Клатч');
        $d = $this->moment($bob, $dota, 'Рампага');
        $noGame = $this->moment($bob, null, 'Без гри');

        $this->withToken($this->token($alice))->postJson("/api/v1/site/moments/{$a->id}/vote")->assertUnprocessable();
        $this->withToken($this->token($alice))->postJson("/api/v1/site/moments/{$noGame->id}/vote")->assertUnprocessable();
        $voters = User::factory()->count(3)->create();
        foreach ($voters as $voter) {
            $this->withToken($this->token($voter))->postJson("/api/v1/site/moments/{$a->id}/vote")->assertOk();
        }
        // Передумав — голос переходить, а не додається.
        $this->withToken($this->token($voters[0]))->postJson("/api/v1/site/moments/{$b->id}/vote")->assertOk()
            ->assertJsonPath('mine', $b->id)->assertJsonPath('candidates.0.id', $a->id)->assertJsonPath('candidates.0.votes', 2);
        $this->withToken($this->token($alice))->postJson("/api/v1/site/moments/{$d->id}/vote")->assertOk();
        $this->withToken($this->token($voters[1]))->deleteJson("/api/v1/site/moments/votes/{$cs->id}")->assertOk()->assertJsonPath('mine', null);
        $this->withToken($this->token($alice))->getJson('/api/v1/site/moments/votes')->assertOk()->assertJsonCount(2, 'games');

        $this->assertSame(2, app(ClipOfWeek::class)->crownGames(CarbonImmutable::now()->addWeek()));
        $this->assertSame(0, app(ClipOfWeek::class)->crownGames(CarbonImmutable::now()->addWeek()));
        Notification::assertSentTo($alice, ClipOfWeekNotice::class, fn (ClipOfWeekNotice $n) => $n->game === 'CS2');
        Notification::assertSentTo($bob, ClipOfWeekNotice::class, fn (ClipOfWeekNotice $n) => $n->game === 'Dota 2');
        $this->assertSame(1, app(ClipOfWeek::class)->wins($alice));
        Cache::forget("achievements.{$alice->id}");
        $this->assertContains('clip_of_week', array_column(array_filter(app(Achievements::class)->for($alice)['badges'], fn (array $x) => (bool) ($x['earned'] ?? false)), 'key'));

        // Місце в лобі в усіх: і в застосунку, і на сайті.
        $pulse = $this->withToken($this->token($voters[2]))->getJson('/api/v1/me/pulse-widget')->assertOk()->json('clip_games');
        $this->assertEqualsCanonicalizing([$a->id, $d->id], array_column($pulse, 'id'));
    }

    public function test_vertical_moment_is_queued_for_own_uploaded_clip(): void
    {
        Bus::fake([MakeVerticalMoment::class]);
        $author = User::factory()->create();
        $upload = $this->moment($author, null, 'Мій кліп', 'upload');
        $upload->update(['video_path' => 'moments/x.mp4']);
        $link = $this->moment($author, null, 'З YouTube');

        $this->withToken($this->token(User::factory()->create()))->postJson("/api/v1/site/moments/{$upload->id}/vertical")->assertForbidden();
        $this->withToken($this->token($author))->postJson("/api/v1/site/moments/{$link->id}/vertical")->assertUnprocessable();
        $this->withToken($this->token($author))->postJson("/api/v1/site/moments/{$upload->id}/vertical", ['mode' => 'fit', 'subtitles' => false])
            ->assertOk()->assertJsonPath('vertical_status', 'processing');
        Bus::assertDispatched(MakeVerticalMoment::class, fn (MakeVerticalMoment $job) => $job->mode === 'fit' && ! $job->subtitles);
        $this->withToken($this->token($author))->postJson("/api/v1/site/moments/{$upload->id}/vertical")->assertUnprocessable();
    }

    public function test_vertical_job_renders_9_16_with_ffmpeg(): void
    {
        if (trim((string) shell_exec('command -v ffmpeg')) === '') {
            $this->markTestSkipped('ffmpeg не встановлено.');
        }
        Storage::fake('public');
        $disk = Storage::disk('public');
        $disk->makeDirectory('moments');
        exec(implode(' ', array_map('escapeshellarg', ['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=15', '-t', '1', '-pix_fmt', 'yuv420p', $disk->path('moments/src.mp4')])));
        $author = User::factory()->create(['username' => 'clipper']);
        $moment = $this->moment($author, null, 'Тест: 100% хедшот', 'upload');
        $moment->update(['video_path' => 'moments/src.mp4', 'vertical_status' => 'processing']);

        (new MakeVerticalMoment($moment->id, 'crop', true))->handle(app(SpeechToText::class));

        $moment->refresh();
        $this->assertSame('ready', $moment->vertical_status);
        $this->assertNotNull($moment->vertical_path);
        $probe = (string) shell_exec('ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 '.escapeshellarg($disk->path((string) $moment->vertical_path)));
        $this->assertSame('1080,1920', trim($probe));
    }
}
