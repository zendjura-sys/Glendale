<?php

namespace Tests\Feature;

use App\Jobs\CutRecordingClip;
use App\Models\BroadcastRecording;
use App\Models\Livecast;
use App\Models\LiveShow;
use App\Models\Moment;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Записи ефірів (VOD): LiveKit Egress → S3, вебхук egress_ended, мітки, «Вирізати момент», видалення власником. */
class BroadcastRecordingsTest extends TestCase
{
    use RefreshDatabase;

    private const SECRET = 'test-livekit-secret-0123456789';

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Http::fake([
            'voice.gamecon.test/twirp/livekit.Egress/StartRoomCompositeEgress' => Http::sequence()
                ->push(['egressId' => 'EG_cast', 'status' => 'EGRESS_STARTING'])
                ->push(['egressId' => 'EG_show', 'status' => 'EGRESS_STARTING']),
            'voice.gamecon.test/twirp/*' => Http::response([], 200),
            's3.gamecon.test/*' => Http::response('', 204),
        ]);
        $settings = app(SiteSettings::class);
        $settings->put([
            'livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon',
            'backup_s3_endpoint' => 'https://s3.gamecon.test', 'backup_s3_bucket' => 'vod', 'backup_s3_key' => 'AKIATEST', 'backup_s3_region' => 'auto',
        ]);
        $settings->putSecret('livekit_api_secret', self::SECRET);
        $settings->putSecret('backup_s3_secret', 's3-test-secret');
    }

    private function signedWebhook(array $event): TestResponse
    {
        $body = (string) json_encode($event);
        $b64 = fn (string $v) => rtrim(strtr(base64_encode($v), '+/', '-_'), '=');
        $head = $b64((string) json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
        $claims = $b64((string) json_encode(['iss' => 'APIgamecon', 'exp' => time() + 60, 'sha256' => base64_encode(hash('sha256', $body, true))]));
        $jwt = $head.'.'.$claims.'.'.$b64(hash_hmac('sha256', $head.'.'.$claims, self::SECRET, true));

        return $this->call('POST', '/api/livekit/webhook', [], [], [], ['HTTP_AUTHORIZATION' => $jwt, 'CONTENT_TYPE' => 'application/webhook+json'], $body);
    }

    public function test_livecast_recording_runs_through_egress_webhook_marks_cut_and_owner_delete(): void
    {
        Queue::fake();
        $host = User::factory()->create();
        $viewer = User::factory()->create();
        $token = app(ApiTokens::class)->issue($host, 'android');

        $this->withToken($token)->postJson('/api/v1/site/livecast', ['title' => 'Рейд', 'record' => true])
            ->assertCreated()->assertJsonPath('broadcast.recording', true);
        $stream = Livecast::query()->sole();
        $recording = BroadcastRecording::query()->sole();
        $this->assertSame(BroadcastRecording::PENDING, $recording->status);

        // Ведучий заходить із правом публікації — стартує Egress (відео MP4 у кошик сховища).
        $this->withToken($token)->postJson("/api/v1/site/livecast/{$stream->id}/join")->assertOk();
        Http::assertSent(function (Request $r) use ($stream) {
            if (! str_ends_with($r->url(), 'livekit.Egress/StartRoomCompositeEgress')) {
                return false;
            }
            $claims = json_decode((string) base64_decode(strtr(explode('.', substr((string) $r->header('Authorization')[0], 7))[1], '-_', '+/')), true);

            return $r['roomName'] === 'livecast-'.$stream->id
                && $r['fileOutputs'][0]['fileType'] === 'MP4' && $r['fileOutputs'][0]['s3']['bucket'] === 'vod'
                && ($claims['video']['roomRecord'] ?? false) === true;
        });
        $recording->refresh();
        $this->assertSame('EG_cast', $recording->egress_id);
        $this->assertSame(BroadcastRecording::RECORDING, $recording->status);

        // Кінець ефіру зупиняє запис.
        $this->withToken($token)->postJson("/api/v1/site/livecast/{$stream->id}/end")->assertOk();
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), 'livekit.Egress/StopEgress') && $r['egressId'] === 'EG_cast');

        // Поки файл не готовий — інші його не бачать.
        $this->actingAs($viewer)->getJson('/recordings?kind=livecast')->assertOk()->assertJsonCount(0, 'recordings');
        $this->actingAs($viewer)->getJson("/recordings/{$recording->id}")->assertNotFound();

        // Чужий вебхук не проходить, справжній — позначає запис готовим.
        $this->call('POST', '/api/livekit/webhook', [], [], [], ['HTTP_AUTHORIZATION' => 'x', 'CONTENT_TYPE' => 'application/webhook+json'], '{}')->assertUnauthorized();
        $this->signedWebhook(['event' => 'egress_ended', 'egressInfo' => [
            'egressId' => 'EG_cast', 'roomName' => 'livecast-'.$stream->id, 'status' => 'EGRESS_COMPLETE',
            'fileResults' => [['filename' => $recording->file_key, 'duration' => '125000000000', 'size' => '1048576']],
        ]])->assertOk();
        $recording->refresh();
        $this->assertSame(BroadcastRecording::READY, $recording->status);
        $this->assertSame(125, $recording->duration);

        $this->actingAs($viewer)->getJson('/recordings?kind=livecast')->assertOk()->assertJsonPath('recordings.0.id', $recording->id);
        $this->actingAs($viewer)->getJson("/recordings?user={$host->id}")->assertJsonCount(1, 'recordings');
        $page = $this->actingAs($viewer)->getJson("/recordings/{$recording->id}")->assertOk()->assertJsonPath('can_cut', true);
        $this->assertStringStartsWith('https://s3.gamecon.test/vod/', (string) $page->json('media'));
        $this->assertStringContainsString('X-Amz-Signature=', (string) $page->json('media'));

        // Глядач ставить мітку; поза межами запису — ні.
        $this->actingAs($viewer)->postJson("/recordings/{$recording->id}/marks", ['at' => 60, 'label' => 'Бос'])->assertCreated()->assertJsonPath('marks.0.label', 'Бос');
        $this->actingAs($viewer)->postJson("/recordings/{$recording->id}/marks", ['at' => 500, 'label' => 'Поза'])->assertStatus(422);

        // «Вирізати момент» — до 90 с, новий Момент у черзі обрізки.
        $this->actingAs($viewer)->postJson("/recordings/{$recording->id}/cut", ['start' => 10, 'end' => 120, 'title' => 'Задовго'])->assertStatus(422);
        $this->actingAs($viewer)->postJson("/recordings/{$recording->id}/cut", ['start' => 55, 'end' => 80, 'title' => 'Перемога над босом'])
            ->assertCreated()->assertJsonPath('link', "/recordings/{$recording->id}?t=55");
        $moment = Moment::query()->sole();
        $this->assertSame('processing', $moment->status);
        $this->assertSame($viewer->id, $moment->user_id);
        Queue::assertPushed(CutRecordingClip::class, fn (CutRecordingClip $job) => $job->recordingId === $recording->id && $job->start === 55.0);

        // Видалити може лише власник; файл прибирається зі сховища.
        $this->actingAs($viewer)->deleteJson("/recordings/{$recording->id}")->assertForbidden();
        $this->actingAs($host)->deleteJson("/recordings/{$recording->id}")->assertOk();
        $this->assertSame(0, BroadcastRecording::query()->count());
        Http::assertSent(fn (Request $r) => $r->method() === 'DELETE' && str_contains($r->url(), 's3.gamecon.test/vod/'));
    }

    public function test_gamecast_records_audio_only_and_cut_gives_timecode_link(): void
    {
        $host = User::factory()->create();
        $this->actingAs($host)->post('/shows', ['title' => 'Розбір патча', 'format' => 'duo', 'record' => true])->assertRedirect();
        $show = LiveShow::query()->sole();
        $this->actingAs($host)->postJson("/shows/{$show->id}/join")->assertOk();
        Http::assertSent(fn (Request $r) => str_ends_with($r->url(), 'StartRoomCompositeEgress')
            && $r['roomName'] === 'show-'.$show->id && $r['audioOnly'] === true && $r['fileOutputs'][0]['fileType'] === 'OGG');

        $this->actingAs($host)->postJson("/shows/{$show->id}/end")->assertOk();
        $recording = BroadcastRecording::query()->sole();
        $this->signedWebhook(['event' => 'egress_ended', 'egressInfo' => ['egressId' => $recording->egress_id, 'status' => 'EGRESS_COMPLETE', 'fileResults' => [['duration' => '600000000000']]]])->assertOk();

        $this->actingAs($host)->getJson('/recordings?kind=show')->assertJsonPath('recordings.0.audio_only', true);
        $this->actingAs($host)->getJson("/recordings/{$recording->id}")->assertJsonPath('can_cut', false);
        $this->actingAs($host)->postJson("/recordings/{$recording->id}/cut", ['start' => 30, 'end' => 60, 'title' => 'Цитата'])
            ->assertCreated()->assertJsonPath('moment', null)->assertJsonPath('link', "/recordings/{$recording->id}?t=30");
        $this->assertSame(0, Moment::query()->count());
    }

    public function test_failed_egress_and_no_storage_keep_stream_working(): void
    {
        $host = User::factory()->create();
        $this->actingAs($host)->post('/shows', ['title' => 'Без запису', 'format' => 'duo', 'record' => true])->assertRedirect();
        $show = LiveShow::query()->sole();
        // Ведучий не зайшов — запис не почався, ефір завершився: «не вдалося», але нічого не видалено.
        $this->actingAs($host)->postJson("/shows/{$show->id}/end")->assertOk();
        $this->assertSame(BroadcastRecording::FAILED, BroadcastRecording::query()->sole()->status);

        // Без сховища запис просто не запитується.
        app(SiteSettings::class)->put(['backup_s3_endpoint' => '']);
        $this->actingAs($host)->post('/shows', ['title' => 'Друге шоу', 'format' => 'duo', 'record' => true])->assertRedirect();
        $this->assertSame(1, BroadcastRecording::query()->count());
        $this->actingAs($host)->getJson('/recordings')->assertJsonPath('available', false);
    }

    public function test_plugin_off_hides_recordings(): void
    {
        $host = User::factory()->create();
        BroadcastRecording::query()->create(['user_id' => $host->id, 'kind' => BroadcastRecording::SHOW, 'source_id' => 1, 'title' => 'Вечірнє шоу', 'status' => BroadcastRecording::READY]);
        $this->actingAs($host)->getJson('/recordings?user='.$host->id)->assertJsonCount(1, 'recordings');
        // Вимкнено сам розділ — у профілі немає посилання на запис, який не відкриється.
        app(Plugins::class)->set('live_shows', false);
        $this->actingAs($host)->getJson('/recordings?user='.$host->id)->assertJsonCount(0, 'recordings');

        app(Plugins::class)->set('broadcast_recordings', false);
        $this->actingAs(User::factory()->create())->getJson('/recordings')->assertNotFound();
    }
}
