<?php

namespace Tests\Feature;

use App\Models\ClanMember;
use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\Game;
use App\Models\User;
use App\Models\VoiceParticipant;
use App\Models\VoiceRoom;
use App\Services\Clans\ClanService;
use App\Services\Communities\CommunityChannels;
use App\Services\CommunityService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** «Хто в голосі» в лобі: кімнати сімей, кланів і спільнот — лише ті, куди людина може зайти. */
class GroupVoicePresenceTest extends TestCase
{
    use RefreshDatabase;

    public function test_rail_shows_voice_rooms_of_clans_and_communities(): void
    {
        [$owner, $me, $talker] = User::factory()->count(3)->create();

        $community = app(CommunityService::class)->create($owner, ['name' => 'Рейдери', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'games']);
        app(CommunityService::class)->join($community, $me);
        $channels = app(CommunityChannels::class);
        $lounge = $channels->createChannel($community, ['name' => 'Лаунж', 'type' => CommunityChannel::VOICE]);
        $secret = $channels->createChannel($community, ['name' => 'Штаб', 'type' => CommunityChannel::VOICE, 'is_private' => true]);

        $game = Game::query()->firstOrCreate(['slug' => 'cs2'], ['name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $clan = app(ClanService::class)->create($owner, ['type' => 'clan', 'name' => 'Вовки', 'tag' => 'WLF', 'game_id' => $game->id, 'features' => ['voice'], 'join_mode' => 'open'], null);
        ClanMember::query()->create(['clan_id' => $clan->id, 'user_id' => $me->id, 'status' => ClanMember::STATUS_ACTIVE, 'rank' => 1]);
        $clanRoom = VoiceRoom::query()->create(['owner_type' => VoiceRoom::OWNER_CLAN, 'owner_id' => $clan->id, 'name' => 'Тренування', 'position' => 0]);

        foreach ([$lounge->voice_room_id, $secret->voice_room_id, $clanRoom->id] as $room) {
            VoiceParticipant::query()->create(['voice_room_id' => $room, 'user_id' => $talker->id, 'joined_at' => now()]);
        }

        $voice = collect($this->actingAs($me)->getJson('/me/rail')->assertOk()->json('voice'));
        $this->assertEqualsCanonicalizing(['Лаунж', 'Тренування'], $voice->pluck('name')->all());
        $lobbyRoom = $voice->firstWhere('name', 'Лаунж');
        $this->assertSame("/c/{$community->slug}/channels/{$lounge->id}", $lobbyRoom['href']);
        $this->assertSame('Рейдери', $lobbyRoom['owner']);
        $this->assertSame("/communities/{$community->slug}", $lobbyRoom['app_route']);
        $this->assertSame($talker->id, $lobbyRoom['people'][0]['id']);
        $this->assertSame("/clans/{$clan->slug}", $voice->firstWhere('name', 'Тренування')['href']);

        // Чужим групам — нічого.
        $this->actingAs(User::factory()->create())->getJson('/me/rail')->assertOk()->assertJsonPath('voice', []);
    }
}
