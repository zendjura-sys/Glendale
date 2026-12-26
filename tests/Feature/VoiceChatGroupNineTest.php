<?php

namespace Tests\Feature;

use App\Models\BroadcastRecording;
use App\Models\ChatStreak;
use App\Models\Conversation;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\Friendship;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\Message;
use App\Models\Podcast;
use App\Models\PodcastEpisode;
use App\Models\QuestClaim;
use App\Models\Sticker;
use App\Models\StickerPack;
use App\Models\User;
use App\Models\VoiceCaption;
use App\Models\VoiceRoom;
use App\Notifications\ChatStreakNotice;
use App\Services\Auth\ApiTokens;
use App\Services\Broadcasts\Recordings;
use App\Services\Chat\ChatStreaks;
use App\Services\Families\FamilyService;
use App\Services\Messenger;
use App\Services\Voice\VoiceRooms;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Група 9 «Голос і чати»: субтитри, звуки, налаштування, ігри, серії, стікери груп, пошук. */
class VoiceChatGroupNineTest extends TestCase
{
    use RefreshDatabase;

    private Family $family;

    private User $leader;

    private User $member;

    private VoiceRoom $room;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Storage::fake('public');
        $server = GtaServer::query()->create([
            'slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $this->leader = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->leader, [
            'server_id' => $server->id, 'name' => 'Scaletta Family', 'tag' => 'SCL', 'rp_nickname' => 'Marco_Scaletta', 'static_id' => '10001',
        ]);
        $this->member = User::factory()->create();
        $this->family->members()->create([
            'user_id' => $this->member->id, 'rp_nickname' => 'Tony_Moretti', 'static_id' => '20002', 'rank' => 1,
            'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now(),
        ]);
        $this->room = app(VoiceRooms::class)->create($this->family, $this->leader, 'Загальна');
    }

    public function test_live_room_captions_sounds_and_quiet_mode(): void
    {
        $key = 'room-'.$this->room->id;
        $stranger = User::factory()->create();
        $this->actingAs($stranger)->getJson("/voice/live/{$key}")->assertForbidden();

        $this->actingAs($this->member)->postJson("/voice/live/{$key}/captions", ['on' => true])->assertOk();
        VoiceCaption::query()->create(['room_key' => $key, 'user_id' => $this->leader->id, 'text' => 'Збір о восьмій', 'created_at' => now()]);
        $this->actingAs($this->member)->getJson("/voice/live/{$key}")->assertOk()
            ->assertJsonPath('captions_on', true)
            ->assertJsonPath('captions.0.text', 'Збір о восьмій')
            ->assertJsonPath('events.0.kind', 'captions');

        $this->actingAs($this->member)->getJson('/voice/sounds?key='.$key)->assertOk()
            ->assertJsonPath('builtin.0.id', 'airhorn')->assertJsonPath('group_name', 'Scaletta Family')->assertJsonPath('can_upload_group', false);
        $this->actingAs($this->member)->postJson("/voice/live/{$key}/sound", ['sound' => 'applause'])->assertOk()->assertJsonPath('sound.name', 'Оплески');
        $this->actingAs($this->member)->postJson("/voice/live/{$key}/sound", ['sound' => 'ding'])->assertStatus(429);
        $this->actingAs($this->member)->postJson("/voice/live/{$key}/sound", ['sound' => 'nope'])->assertNotFound();

        $this->actingAs($this->leader)->postJson('/voice/sounds', [
            'file' => UploadedFile::fake()->create('gg.mp3', 20, 'audio/mpeg'), 'name' => 'GG', 'emoji' => '🎉', 'key' => $key,
        ])->assertCreated()->assertJsonPath('sound.name', 'GG');
        $this->actingAs($this->member)->getJson('/voice/sounds?key='.$key)->assertJsonCount(1, 'group');

        $this->actingAs($this->member)->patchJson("/voice/rooms/{$this->room->id}", ['quiet' => true])->assertForbidden();
        $this->actingAs($this->leader)->patchJson("/voice/rooms/{$this->room->id}", ['quiet' => true])->assertOk();
        $this->assertTrue($this->room->refresh()->is_quiet);
        $this->actingAs($this->member)->getJson("/voice/live/{$key}")->assertJsonPath('quiet', true);
    }

    public function test_caption_needs_speech_key_and_recording_needs_storage(): void
    {
        $key = 'room-'.$this->room->id;
        $this->actingAs($this->member)->postJson("/voice/live/{$key}/captions", ['on' => true])->assertOk();
        $this->actingAs($this->member)->postJson("/voice/live/{$key}/caption", ['audio' => UploadedFile::fake()->create('a.webm', 10, 'audio/webm')])
            ->assertStatus(422)->assertJsonFragment(['message' => 'Субтитри ще не підключено: адміністрація не додала ключ розпізнавання.']);
        $this->actingAs($this->member)->postJson("/voice/rooms/{$this->room->id}/record", ['on' => true])->assertForbidden();
        $this->actingAs($this->leader)->postJson("/voice/rooms/{$this->room->id}/record", ['on' => true])->assertStatus(422);
    }

    public function test_voice_settings_remember_per_person_volume(): void
    {
        $this->actingAs($this->member)->getJson('/voice/settings')->assertOk()->assertJsonPath('ptt', false)->assertJsonPath('noise', true);
        $this->actingAs($this->member)->putJson('/voice/settings', ['ptt' => true, 'ptt_key' => 'KeyV', 'volumes' => [$this->leader->id => 40]])
            ->assertOk()->assertJsonPath('ptt', true)->assertJsonPath('ptt_key', 'KeyV')->assertJsonPath('volumes.'.$this->leader->id, 40);
        $this->actingAs($this->member)->putJson('/voice/settings', ['volumes' => [$this->leader->id => 100], 'smart_replies' => false])
            ->assertOk()->assertJsonPath('smart_replies', false)->assertJsonMissingPath('volumes.'.$this->leader->id);
        // Три рівні шумодава; «deep» без завантаженої моделі — deep_url порожній, клієнт падає на RNNoise.
        $this->actingAs($this->member)->putJson('/voice/settings', ['noise_level' => 'deep'])
            ->assertOk()->assertJsonPath('noise_level', 'deep')->assertJsonPath('deep_url', null);
        $this->actingAs($this->member)->putJson('/voice/settings', ['noise_level' => 'loud'])->assertUnprocessable();
    }

    public function test_karaoke_without_music_is_empty(): void
    {
        $this->actingAs($this->member)->getJson("/voice/rooms/{$this->room->id}/karaoke")->assertOk()->assertJsonPath('track', null)->assertJsonPath('line', -1);
    }

    public function test_tic_tac_toe_win_gives_season_xp(): void
    {
        [$a, $b, $chat] = $this->friends();
        $id = $this->actingAs($a)->postJson("/messages/{$chat->id}/games", ['kind' => 'tictac'])->assertCreated()
            ->assertJsonPath('message.game.kind', 'tictac')->json('message.id');
        $move = fn (User $u, int $cell) => $this->actingAs($u)->postJson("/messages/{$chat->id}/messages/{$id}/game", ['cell' => $cell]);
        $move($a, 0)->assertOk();
        $move($a, 1)->assertStatus(422);
        $move($b, 3)->assertOk();
        $move($a, 1)->assertOk();
        $move($b, 4)->assertOk();
        $move($a, 2)->assertOk()->assertJsonPath('won', true)->assertJsonPath('xp', 10)->assertJsonPath('game.winner', 'x');
        $this->assertSame(10, (int) QuestClaim::query()->where('user_id', $a->id)->sum('xp'));
        $move($b, 5)->assertStatus(422);
    }

    public function test_trivia_hides_answer_until_done(): void
    {
        foreach (['Half-Life', 'Portal', 'Doom', 'Quake', 'Halo'] as $i => $name) {
            Game::query()->create(['slug' => 'g'.$i, 'name' => $name, 'letter' => $name[0], 'category' => 'pc', 'is_published' => true,
                'released' => '20'.(10 + $i).'-01-01', 'genres' => ['Шутер', 'Пригоди', 'Гонки', 'Стратегія', 'RPG'][$i] === 'Шутер' ? ['Шутер'] : [['Шутер', 'Пригоди', 'Гонки', 'Стратегія', 'RPG'][$i]]]);
        }
        [$a, $b, $chat] = $this->friends();
        $res = $this->actingAs($a)->postJson("/messages/{$chat->id}/games", ['kind' => 'trivia'])->assertCreated();
        $this->assertArrayNotHasKey('answer', $res->json('message.game'));
        $message = Message::query()->findOrFail($res->json('message.id'));
        $right = $message->meta['game']['answer'];
        $this->actingAs($b)->postJson("/messages/{$chat->id}/messages/{$message->id}/game", ['option' => $right])
            ->assertOk()->assertJsonPath('won', true)->assertJsonPath('game.done', true)->assertJsonPath('game.answer', $right);
    }

    public function test_streak_counts_days_when_both_write_and_reminds(): void
    {
        Notification::fake();
        [$a, $b, $chat] = $this->friends();
        Carbon::setTestNow('2026-12-08 12:00:00');
        foreach ([8, 9, 10] as $day) {
            Carbon::setTestNow("2026-12-{$day} 12:00:00");
            app(Messenger::class)->send($chat, $a, 'привіт');
            app(Messenger::class)->send($chat, $b, 'хай');
        }
        $this->actingAs($a)->getJson("/messages/{$chat->id}/streak")->assertOk()->assertJsonPath('streak.count', 3)->assertJsonPath('streak.today', true);
        Carbon::setTestNow('2026-12-11 19:00:00');
        $this->actingAs($a)->getJson("/messages/{$chat->id}/streak")->assertJsonPath('streak.at_risk', true);
        $this->assertSame(2, app(ChatStreaks::class)->remind());
        Notification::assertSentTo($a, ChatStreakNotice::class);
        $this->assertSame(0, app(ChatStreaks::class)->remind());
        Carbon::setTestNow('2026-12-13 12:00:00');
        $this->actingAs($a)->getJson("/messages/{$chat->id}/streak")->assertJsonPath('streak.count', 0);
        $this->assertSame(3, ChatStreak::query()->value('best'));
        Carbon::setTestNow();
    }

    public function test_family_stickers_and_emoji_for_members_only(): void
    {
        $this->actingAs($this->member)->postJson("/stickers/group/family/{$this->family->id}", ['stickers' => [UploadedFile::fake()->image('a.png', 128, 128)]])->assertForbidden();
        $this->actingAs($this->leader)->postJson("/stickers/group/family/{$this->family->id}", [
            'stickers' => [UploadedFile::fake()->image('a.png', 128, 128)], 'shortcodes' => ['scl'],
        ])->assertOk();
        $sticker = Sticker::query()->firstOrFail();
        $this->assertSame('family', StickerPack::query()->value('owner_type'));

        $outsider = User::factory()->create();
        Friendship::query()->create(['requester_id' => $this->member->id, 'addressee_id' => $outsider->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        $chat = app(Messenger::class)->direct($this->member, $outsider);
        $this->actingAs($this->member)->getJson('/messages/stickers')->assertOk()->assertJsonPath('packs.0.group.name', 'Scaletta Family');
        $this->actingAs($this->member)->postJson("/messages/{$chat->id}", ['sticker_id' => $sticker->id])->assertSuccessful();
        $sent = Message::query()->where('type', Message::TYPE_STICKER)->firstOrFail();
        $this->assertSame('Scaletta Family', $sent->meta['sticker']['group']['name']);
        $this->actingAs($outsider)->postJson("/messages/{$chat->id}", ['sticker_id' => $sticker->id])->assertStatus(422);

        app(Messenger::class)->send($chat, $this->member, 'Гуд :scl: гра');
        $this->assertArrayHasKey('scl', Message::query()->where('body', 'Гуд :scl: гра')->firstOrFail()->meta['emoji']);
        app(Messenger::class)->send($chat, $outsider, 'а я :scl:');
        $this->assertNull(Message::query()->where('body', 'а я :scl:')->firstOrFail()->meta);
    }

    public function test_search_finds_text_and_voice_transcripts(): void
    {
        [$a, $b, $chat] = $this->friends();
        app(Messenger::class)->send($chat, $a, 'Збираємось на рейд');
        $voice = app(Messenger::class)->sendVoice($chat, $b, UploadedFile::fake()->create('v.webm', 5, 'audio/webm'), 3, [10, 20]);
        $att = $voice->attachments()->firstOrFail();
        $att->update(['meta' => [...($att->meta ?? []), 'transcript' => 'Я буду на рейді о дев’ятій']]);
        $this->actingAs($a)->getJson("/messages/{$chat->id}/search?q=рейд")->assertOk()->assertJsonCount(2, 'messages');
        $this->actingAs(User::factory()->create())->getJson("/messages/{$chat->id}/search?q=рейд")->assertNotFound();
    }

    public function test_attachment_search_filters_names_and_visibility(): void
    {
        [$a, $b, $chat] = $this->friends();
        $url = "/messages/{$chat->id}/search";
        $add = function ($message, string $type, string $name) {
            $message->attachments()->create(['type' => $type, 'disk' => 'local', 'name' => $name, 'path' => $name, 'position' => $message->attachments()->count()]);
        };
        $photo = app(Messenger::class)->send($chat, $b, 'Фото');
        $photo->update(['body' => null]);
        $add($photo, 'image', 'map_1.jpg');
        $photo->attachments()->firstOrFail()->update(['meta' => ['view_once' => true]]);
        $mixed = app(Messenger::class)->send($chat, $b, 'Розклад');
        $add($mixed, 'file', 'report.pdf');
        $add($mixed, 'image', 'map21.jpg');
        foreach (['publish_at', 'expires_at', 'deleted_at'] as $field) {
            $hidden = app(Messenger::class)->send($chat, $a, 'Приховано');
            $add($hidden, 'file', 'report.pdf');
            $hidden->forceFill([$field => $field === 'publish_at' ? now()->addDay() : now()->subDay()])->save();
        }

        $token = app(ApiTokens::class)->issue($a, 'android');
        $this->withToken($token)->getJson("/api/v1/site$url?type=file")->assertOk()->assertJsonCount(1, 'messages')->assertJsonPath('messages.0.id', $mixed->id);
        $this->actingAs($a)->getJson("$url?type=image")->assertOk()->assertJsonCount(2, 'messages');
        $this->getJson("$url?q=map_1")->assertOk()->assertJsonCount(1, 'messages')->assertJsonPath('messages.0.id', $photo->id)->assertJsonPath('messages.0.attachments.0.url', null);
        $this->getJson("$url?q=report")->assertOk()->assertJsonCount(1, 'messages');
        $this->getJson("$url?type=image&q=report")->assertOk()->assertJsonCount(0, 'messages');
        $this->getJson("$url?type=file&q=Розклад")->assertOk()->assertJsonCount(1, 'messages');
        $this->getJson("$url?type=other")->assertUnprocessable();
        $this->getJson("$url?type=all&q=x")->assertUnprocessable();
        $this->actingAs(User::factory()->create())->getJson("$url?type=image")->assertNotFound();
    }

    public function test_smart_replies_off_without_ai(): void
    {
        [$a, $b, $chat] = $this->friends();
        app(Messenger::class)->send($chat, $b, 'Граєш сьогодні?');
        $this->actingAs($a)->getJson("/messages/{$chat->id}/replies")->assertOk()->assertJsonPath('replies', []);
    }

    public function test_room_recording_ready_imports_into_podcasts(): void
    {
        $rec = BroadcastRecording::query()->create([
            'user_id' => $this->leader->id, 'kind' => BroadcastRecording::VOICE, 'source_id' => $this->room->id, 'title' => 'Подкаст: Загальна',
            'audio_only' => true, 'egress_id' => 'EG_1', 'status' => BroadcastRecording::RECORDING, 'file_key' => 'rec/voice-1.ogg', 'started_at' => now(),
        ]);
        app(SiteSettings::class)->put(['backup_s3_endpoint' => 'https://s3.gamecon.test', 'backup_s3_bucket' => 'rec', 'backup_s3_region' => 'auto', 'backup_s3_key' => 'k']);
        app(SiteSettings::class)->putSecret('backup_s3_secret', 's');
        Http::fake(['s3.gamecon.test/*' => Http::response('OggS-audio', 200)]);
        app(Recordings::class)->webhook(['event' => 'egress_ended', 'egressInfo' => [
            'egressId' => 'EG_1', 'status' => 'EGRESS_COMPLETE', 'fileResults' => [['filename' => 'rec/voice-1.ogg', 'duration' => '65000000000']],
        ]]);
        $rec->refresh();
        $this->assertNotNull($rec->podcast_episode_id);
        $this->assertSame(65, PodcastEpisode::query()->value('duration'));
        $this->assertSame('Записи кімнат', Podcast::query()->value('title'));
    }

    public function test_app_reaches_group_nine(): void
    {
        [$a, $b, $chat] = $this->friends();
        $token = app(ApiTokens::class)->issue($a, 'android');
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/games", ['kind' => 'tictac'])->assertCreated();
        $this->withToken($token)->getJson("/api/v1/site/messages/{$chat->id}/streak")->assertOk();
        $this->withToken($token)->getJson("/api/v1/site/messages/{$chat->id}/replies")->assertOk();
        $this->withToken($token)->getJson("/api/v1/site/messages/{$chat->id}/search?q=hi")->assertOk();
        $this->withToken($token)->getJson('/api/v1/voice/settings')->assertOk();
        $this->withToken($token)->getJson('/api/v1/voice/sounds')->assertOk();
        $this->withToken($token)->getJson('/api/v1/voice/for-game')->assertOk()->assertJsonPath('suggestion', null);
        $lead = app(ApiTokens::class)->issue($this->leader, 'android');
        $this->withToken($lead)->getJson("/api/v1/site/stickers/group/family/{$this->family->id}")->assertOk()->assertJsonPath('can_manage', true);
        $this->withToken($lead)->getJson('/api/v1/voice/live/room-'.$this->room->id)->assertOk();
    }

    /** @return array{0: User, 1: User, 2: Conversation} */
    private function friends(): array
    {
        $a = User::factory()->create();
        $b = User::factory()->create();
        Friendship::query()->create(['requester_id' => $a->id, 'addressee_id' => $b->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);

        return [$a, $b, app(Messenger::class)->direct($a, $b)];
    }
}
