<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\User;
use App\Models\UserReport;
use App\Models\VoiceRoom;
use App\Models\VoiceSound;
use App\Services\Account\AccountDeletion;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyService;
use App\Services\Moderation\ReportSubjects;
use App\Services\Music\AudioProbe;
use App\Services\Voice\JoinSounds;
use App\Services\Voice\VoiceRooms;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Звук входу в голосову (T46): хто чує, як часто, гучність, скарга. */
class JoinSoundTest extends TestCase
{
    use RefreshDatabase;

    private Family $family;

    private User $leader;

    private User $member;

    private VoiceRoom $room;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        config(['services.livekit' => [...(array) config('services.livekit'), 'url' => 'wss://voice.gamecon.test', 'key' => 'devkey', 'secret' => str_repeat('s', 40)]]);
        $server = GtaServer::query()->create(['slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->leader = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->leader, ['server_id' => $server->id, 'name' => 'Scaletta Family', 'tag' => 'SCL', 'rp_nickname' => 'Marco_Scaletta', 'static_id' => '10001']);
        $this->member = User::factory()->create();
        $this->family->members()->create(['user_id' => $this->member->id, 'rp_nickname' => 'Tony_Moretti', 'static_id' => '20002', 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
        $this->room = app(VoiceRooms::class)->create($this->family, $this->leader, 'Загальна');
    }

    /** Що почує кімната: посилання з підписаних даних токена LiveKit. */
    private function heard(): ?string
    {
        $token = app(VoiceRooms::class)->join($this->room->refresh(), $this->member->refresh())['token'];
        $claims = json_decode((string) base64_decode(strtr(explode('.', $token)[1], '-_', '+/')), true);

        return json_decode((string) $claims['metadata'], true)['join_sound'] ?? null;
    }

    public function test_the_room_hears_the_chosen_sound_once_a_minute_and_never_in_a_quiet_room(): void
    {
        $this->assertNull($this->heard());
        $this->actingAs($this->member)->putJson('/voice/join-sound', ['choice' => 'nope'])->assertUnprocessable();
        $this->actingAs($this->member)->putJson('/voice/join-sound', ['choice' => 'own'])->assertUnprocessable();
        $this->actingAs($this->member)->putJson('/voice/join-sound', ['choice' => 'ding'])->assertOk()->assertJsonPath('choice', 'ding');

        $this->assertStringEndsWith('/sounds/join/ding.mp3', (string) $this->heard());
        $this->assertNull($this->heard());
        $this->travel(61)->seconds();
        $this->room->update(['is_quiet' => true]);
        $this->assertNull($this->heard());
        $this->room->update(['is_quiet' => false]);

        // Вимкнути для всіх може лише керівник кімнати.
        $this->actingAs($this->member)->patchJson("/voice/rooms/{$this->room->id}", ['join_sounds' => false])->assertForbidden();
        $this->actingAs($this->leader)->patchJson("/voice/rooms/{$this->room->id}", ['join_sounds' => false])->assertOk();
        $this->assertNull($this->heard());
        $this->actingAs($this->leader)->patchJson("/voice/rooms/{$this->room->id}", ['join_sounds' => true])->assertOk();
        $this->assertNotNull($this->heard());

        $this->travel(61)->seconds();
        $this->actingAs($this->member)->putJson('/voice/join-sound', ['choice' => null])->assertOk();
        $this->assertNull($this->heard());
    }

    public function test_an_own_sound_is_cut_levelled_reportable_and_removable(): void
    {
        if (! app(AudioProbe::class)->available()) {
            $this->markTestSkipped('Немає ffmpeg.');
        }
        // П’ять секунд майже на повну гучність.
        $loud = sys_get_temp_dir().'/loud-'.uniqid().'.wav';
        Process::run(['ffmpeg', '-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=700:duration=5', '-af', 'volume=18dB', $loud])->throw();
        $token = app(ApiTokens::class)->issue($this->member, 'android');
        $this->withToken($token)->post('/api/v1/voice/join-sound', ['file' => new UploadedFile($loud, 'loud.wav', 'audio/wav', null, true)], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('choice', 'own');
        unlink($loud);
        $sound = VoiceSound::query()->sole();
        $file = Storage::disk('public')->path($sound->path);
        $this->assertLessThanOrEqual(2.1, (float) Process::run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', $file])->output());
        preg_match('/mean_volume: (-?[\d.]+)/', Process::run(['ffmpeg', '-hide_banner', '-i', $file, '-af', 'volumedetect', '-f', 'null', '-'])->errorOutput(), $m);
        $this->assertLessThan(-14, (float) $m[1]);
        $this->assertStringContainsString($sound->path, (string) $this->heard());

        // На панелі звуків його немає; поскаржитися можна на свій звук людини.
        $this->actingAs($this->leader)->getJson('/voice/sounds?key=room-'.$this->room->id)->assertJsonCount(0, 'group')->assertJsonCount(0, 'mine');
        $this->assertSame([$this->member->id => $sound->id], app(JoinSounds::class)->reportable([$this->member->id, $this->leader->id]));
        $this->actingAs($this->leader)->postJson('/report', ['type' => 'voice_sound', 'id' => $sound->id, 'reason' => 'abuse'])->assertCreated();
        $this->assertSame($this->member->id, UserReport::query()->sole()->user_id);

        $this->assertTrue(app(ReportSubjects::class)->remove('voice_sound', $sound->id));
        Storage::disk('public')->assertMissing($sound->path);
        $this->travel(61)->seconds();
        $this->assertNull($this->heard());
        $this->actingAs($this->member)->getJson('/voice/join-sound')->assertJsonPath('own', null)->assertJsonPath('choice', null);
    }

    public function test_deleting_the_account_removes_personal_sounds_but_not_the_family_set(): void
    {
        foreach ([null, 'join', 'family'] as $owner) {
            Storage::disk('public')->put("voice-sounds/{$owner}x.mp3", 'x');
            VoiceSound::query()->create(['user_id' => $this->member->id, 'owner_type' => $owner, 'owner_id' => $owner === 'family' ? $this->family->id : null, 'name' => 'x', 'path' => "voice-sounds/{$owner}x.mp3"]);
        }
        app(AccountDeletion::class)->purge($this->member);
        $this->assertSame('voice-sounds/familyx.mp3', VoiceSound::query()->sole()->path);
        $this->assertSame(['voice-sounds/familyx.mp3'], Storage::disk('public')->files('voice-sounds'));
    }

    public function test_a_file_that_is_not_a_sound_is_refused(): void
    {
        $this->actingAs($this->member)->postJson('/voice/join-sound', ['file' => UploadedFile::fake()->create('a.pdf', 10, 'application/pdf')])->assertUnprocessable();
        $this->actingAs($this->member)->postJson('/voice/join-sound', ['file' => UploadedFile::fake()->create('a.mp3', 10, 'audio/mpeg')])->assertUnprocessable();
        $this->assertSame(0, VoiceSound::query()->count());
    }
}
