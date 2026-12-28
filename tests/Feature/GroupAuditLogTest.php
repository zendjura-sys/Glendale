<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityLog;
use App\Models\CommunityMember;
use App\Models\DeveloperApp;
use App\Models\FamilyAuditLog;
use App\Models\GtaServer;
use App\Models\Message;
use App\Models\User;
use App\Services\Bots\BotHub;
use App\Services\Bots\BotPermissions;
use App\Services\Communities\CommunityChannels;
use App\Services\CommunityService;
use App\Services\Families\FamilyChat;
use App\Services\Families\FamilyService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Журнал групи: видалення чужих повідомлень, боти, канали; фільтр і CSV у спільноті. */
class GroupAuditLogTest extends TestCase
{
    use RefreshDatabase;

    private function bot(): DeveloperApp
    {
        return DeveloperApp::query()->forceCreate([
            'user_id' => User::factory()->create()->id, 'name' => 'Dice', 'client_id' => Str::random(24), 'public_key' => Str::random(32),
            'confidential' => true, 'redirect_uris' => [], 'scopes' => ['profile'], 'bot_enabled' => true, 'bot_public' => true, 'bot_token' => Str::random(40),
        ]);
    }

    public function test_community_log_records_moderation_bots_and_channels(): void
    {
        $owner = User::factory()->create();
        $community = app(CommunityService::class)->create($owner, ['name' => 'Рейдери', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'games']);
        $fan = User::factory()->create();
        CommunityMember::query()->create(['community_id' => $community->id, 'user_id' => $fan->id, 'role' => 'member', 'status' => CommunityMember::STATUS_ACTIVE]);
        app(CommunityChannels::class)->bootstrap($community);
        $channel = $community->channels()->where('type', CommunityChannel::TEXT)->firstOrFail();
        $conversation = $channel->conversation;
        $this->assertNotNull($conversation);
        app(CommunityChannels::class)->open($channel, $owner);
        app(CommunityChannels::class)->open($channel, $fan);

        // Чуже повідомлення прибрав власник — у журналі; своє — ні.
        $foreign = Message::query()->create(['conversation_id' => $conversation->id, 'user_id' => $fan->id, 'type' => Message::TYPE_TEXT, 'body' => 'спам спам']);
        $own = Message::query()->create(['conversation_id' => $conversation->id, 'user_id' => $owner->id, 'type' => Message::TYPE_TEXT, 'body' => 'моє']);
        $this->actingAs($owner)->deleteJson("/messages/{$conversation->id}/messages/{$foreign->id}")->assertOk();
        $this->actingAs($owner)->deleteJson("/messages/{$conversation->id}/messages/{$own->id}")->assertOk();
        $entry = CommunityLog::query()->where('action', 'message.delete')->sole();
        $this->assertSame($fan->id, $entry->target_user_id);
        $this->assertStringContainsString('спам спам', (string) $entry->note);

        $install = app(BotHub::class)->install($this->bot(), $owner, $community, BotPermissions::DEFAULT, false);
        app(BotHub::class)->uninstall($install, $owner);
        $this->assertSame(['bot.install', 'bot.remove'], CommunityLog::query()->where('action', 'like', 'bot.%')->orderBy('id')->pluck('action')->all());

        $this->actingAs($owner)->post("/c/{$community->slug}/channels", ['name' => 'штаб', 'type' => CommunityChannel::TEXT])->assertRedirect();
        $this->assertDatabaseHas('community_logs', ['action' => 'channel.create', 'note' => '#штаб']);

        // Фільтр за типом дій і вивантаження — лише керівникам.
        $this->actingAs($owner)->getJson("/c/{$community->slug}/log?group=bots")->assertOk()
            ->assertJsonCount(2, 'entries')->assertJsonPath('group', 'bots')->assertJsonPath('groups.bots', 'Боти');
        $csv = $this->actingAs($owner)->get("/c/{$community->slug}/log?format=csv&group=content")->assertOk()->streamedContent();
        $this->assertStringContainsString('Видалив повідомлення', $csv);
        $this->assertStringNotContainsString('Додав бота', $csv);
        $this->actingAs($fan)->getJson("/c/{$community->slug}/log")->assertForbidden();
    }

    public function test_family_log_records_deleted_message_and_bot(): void
    {
        $leader = User::factory()->create();
        $server = GtaServer::query()->create(['slug' => 'a-rp', 'name' => 'Audit RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $family = app(FamilyService::class)->create($leader, ['server_id' => $server->id, 'name' => 'Audit', 'tag' => 'AUD', 'rp_nickname' => 'Au_Dit', 'static_id' => '9']);
        $conversation = app(FamilyChat::class)->ensure($family->fresh());
        $author = User::factory()->create();
        $conversation->participants()->create(['user_id' => $author->id, 'role' => 'member']);
        $message = Message::query()->create(['conversation_id' => $conversation->id, 'user_id' => $author->id, 'type' => Message::TYPE_TEXT, 'body' => 'флуд']);

        $this->actingAs($leader)->deleteJson("/messages/{$conversation->id}/messages/{$message->id}")->assertOk();
        $this->assertSame('MESSAGE_DELETE', FamilyAuditLog::query()->where('family_id', $family->id)->latest('id')->value('action'));
        app(BotHub::class)->install($this->bot(), $leader, $family->fresh(), BotPermissions::DEFAULT, false);
        $this->assertTrue(FamilyAuditLog::query()->where('family_id', $family->id)->where('action', 'BOT_INSTALL')->exists());
    }
}
