<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Models\BotInstall;
use App\Models\BotInteraction;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\DeveloperApp;
use App\Models\Family;
use App\Models\GtaServer;
use App\Models\Message;
use App\Models\User;
use App\Models\WebPushSubscription;
use App\Services\Auth\ApiTokens;
use App\Services\Bots\BotBuilder;
use App\Services\Bots\BotCatalog;
use App\Services\Bots\BotGateway;
use App\Services\Bots\BotHub;
use App\Services\Bots\BotObjects;
use App\Services\Bots\BotPermissions;
use App\Services\Developer\DeveloperPro;
use App\Services\Developer\OAuthServer;
use App\Services\Families\FamilyChat;
use App\Services\Families\FamilyService;
use App\Services\Messenger;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Боти GameCon: встановлення в групи й ЛС, REST API, взаємодії з підписом, конструктор без коду. */
class GameconBotsTest extends TestCase
{
    use RefreshDatabase;

    private function app(User $owner, array $extra = []): DeveloperApp
    {
        return DeveloperApp::query()->forceCreate([
            'user_id' => $owner->id, 'name' => 'Dice', 'client_id' => Str::random(24), 'public_key' => Str::random(32),
            'confidential' => true, 'redirect_uris' => [], 'scopes' => ['profile'], 'bot_enabled' => true, ...$extra,
        ]);
    }

    /** @return array{0: Family, 1: User, 2: Conversation} */
    private function family(): array
    {
        $leader = User::factory()->create();
        $server = GtaServer::query()->create(['slug' => 'b-rp', 'name' => 'Bot RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $family = app(FamilyService::class)->create($leader, ['server_id' => $server->id, 'name' => 'Bots', 'tag' => 'BOT', 'rp_nickname' => 'Bo_Ts', 'static_id' => '7']);
        $conversation = app(FamilyChat::class)->ensure($family->fresh());

        return [$family->fresh(), $leader, $conversation];
    }

    private function token(DeveloperApp $app): string
    {
        return app(OAuthServer::class)->newBotToken($app);
    }

    public function test_leader_installs_bot_and_bot_posts_via_discord_style_api(): void
    {
        [$family, $leader, $conversation] = $this->family();
        $app = $this->app(User::factory()->create());
        $token = $this->token($app);

        // Чужа людина не може встановити бота в сім’ю.
        $stranger = User::factory()->create();
        $this->actingAs($stranger)->postJson("/bots/{$app->client_id}/install", ['target_type' => 'family', 'target_id' => $family->id, 'permissions' => [BotPermissions::VIEW_CHANNEL]])->assertForbidden();

        $this->actingAs($leader)->postJson("/bots/{$app->client_id}/install", [
            'target_type' => 'family', 'target_id' => $family->id,
            'permissions' => [BotPermissions::VIEW_CHANNEL, BotPermissions::SEND_MESSAGES, BotPermissions::EMBED_LINKS, BotPermissions::USE_APPLICATION_COMMANDS],
        ])->assertOk();

        $headers = ['Authorization' => 'Bot '.$token];
        $this->getJson('/api/bot/v10/users/@me', $headers)->assertOk()->assertJsonPath('bot', true)->assertJsonPath('username', 'Dice');
        $guild = BotObjects::guildId('family', $family->id);
        $this->getJson('/api/bot/v10/users/@me/guilds', $headers)->assertOk()->assertJsonPath('0.id', $guild)->assertJsonPath('0.kind', 'family');
        $this->getJson("/api/bot/v10/guilds/{$guild}/channels", $headers)->assertOk()->assertJsonPath('0.id', (string) $conversation->id);

        $sent = $this->postJson("/api/bot/v10/channels/{$conversation->id}/messages", [
            'content' => 'Привіт @all!',
            'embeds' => [['title' => 'Кубик', 'description' => 'Випало 6', 'color' => 0x5865F2]],
            'components' => [['type' => 1, 'components' => [['type' => 2, 'style' => 1, 'label' => 'Ще раз', 'custom_id' => 'roll']]]],
        ], $headers)->assertOk()->assertJsonPath('author.bot', true)->json();
        $message = Message::query()->findOrFail((int) $sent['id']);
        // Без права MENTION_EVERYONE @all нейтралізується; картка й кнопка — у meta.
        $this->assertStringNotContainsString('@all', (string) $message->body);
        $this->assertSame('Кубик', $message->meta['embeds'][0]['title']);
        $this->assertSame('roll', $message->meta['components'][0]['components'][0]['custom_id']);

        // Бот без права READ_MESSAGE_HISTORY не читає історію.
        $this->getJson("/api/bot/v10/channels/{$conversation->id}/messages", $headers)->assertForbidden();
        // Чужий канал — невідомий.
        $other = Conversation::query()->create(['type' => Conversation::TYPE_GROUP, 'title' => 'x', 'owner_id' => $stranger->id]);
        $this->postJson("/api/bot/v10/channels/{$other->id}/messages", ['content' => 'hi'], $headers)->assertNotFound();
    }

    public function test_builder_bot_answers_commands_buttons_and_keywords(): void
    {
        [$family, $leader, $conversation] = $this->family();
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", [
            'enabled' => true,
            'commands' => [[
                'name' => 'hello', 'description' => 'Привітатися', 'options' => [['name' => 'who', 'description' => 'Кого', 'type' => 3, 'required' => false]],
                'reply' => ['content' => 'Привіт, {option:who}! Від {user} у {server}', 'embed' => ['title' => 'Вітання'], 'buttons' => [['label' => 'Правила', 'reply' => ['content' => 'Правила: без токсичності', 'ephemeral' => true]]]],
            ]],
            'keywords' => [['text' => 'збір', 'match' => 'contains', 'reply' => ['content' => 'Збір о 20:00!']]],
            'welcome' => ['content' => 'Дякую, що додали мене!'],
        ])->assertSessionHasNoErrors();
        $this->actingAs($leader)->postJson("/bots/{$app->client_id}/install", ['target_type' => 'family', 'target_id' => $family->id, 'permissions' => [BotPermissions::VIEW_CHANNEL, BotPermissions::SEND_MESSAGES, BotPermissions::EMBED_LINKS, BotPermissions::USE_APPLICATION_COMMANDS]])->assertOk();
        // Привітання після встановлення.
        $this->assertTrue(Message::query()->where('conversation_id', $conversation->id)->where('body', 'Дякую, що додали мене!')->exists());

        $commands = $this->actingAs($leader)->getJson("/messages/{$conversation->id}/commands")->assertOk()->json('commands');
        $this->assertSame('hello', $commands[0]['name']);
        $result = $this->actingAs($leader)->postJson("/messages/{$conversation->id}/commands/{$commands[0]['id']}", ['options' => ['who' => 'клан']])->assertOk()->json();
        $reply = Message::query()->findOrFail($result['message_id']);
        $this->assertSame("Привіт, клан! Від {$leader->name} у [BOT] Bots", $reply->body);
        $this->assertSame('hello', $reply->meta['interaction']['name']);

        // Кнопка з прихованою відповіддю — бачить лише той, хто натиснув.
        $customId = $reply->meta['components'][0]['components'][0]['custom_id'];
        $click = $this->actingAs($leader)->postJson("/messages/components/{$reply->id}", ['custom_id' => $customId])->assertOk()->json();
        $this->assertSame('Правила: без токсичності', $click['ephemeral']['body']);
        $this->assertTrue($click['ephemeral']['ephemeral']);

        // Автовідповідь на слово.
        app(Messenger::class)->send($conversation, $leader, 'Коли збір сьогодні?');
        $this->assertTrue(Message::query()->where('conversation_id', $conversation->id)->where('body', 'Збір о 20:00!')->exists());

        // Команда текстом: «/hello друзі».
        app(Messenger::class)->send($conversation, $leader, '/hello друзі');
        $this->assertTrue(Message::query()->where('conversation_id', $conversation->id)->where('body', 'like', 'Привіт, друзі!%')->exists());
    }

    public function test_install_and_docs_pages_render(): void
    {
        [$family, $leader] = $this->family();
        $app = $this->app(User::factory()->create());
        $this->token($app);
        $this->actingAs($leader)->get("/bots/{$app->client_id}/install?permissions=".BotPermissions::DEFAULT)->assertOk()
            ->assertInertia(fn ($page) => $page->component('bots/install')->where('bot.name', 'Dice')
                ->where('targets.1.type', 'family')->has('permissions', count(BotPermissions::LABELS)));
        $this->get('/developers/bots')->assertOk()->assertInertia(fn ($page) => $page->component('developers/bots')->has('events.INTERACTION_CREATE'));
        // Кілька застосунків одного автора — без лінивого завантаження власника (раніше 500).
        $this->app($app->user, ['name' => 'Second', 'bot_builder' => ['enabled' => true]]);
        $this->actingAs($app->user)->get('/developers')->assertOk()->assertInertia(fn ($page) => $page->where('apps.1.bot.limits.commands', 10));
    }

    public function test_builder_limits_free_and_pro(): void
    {
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $commands = array_map(fn (int $i) => ['name' => "cmd{$i}", 'description' => 'Команда', 'reply' => ['content' => 'ok']], range(1, 11));
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", ['enabled' => true, 'commands' => $commands])->assertSessionHasErrors('commands');
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", ['enabled' => true, 'commands' => array_slice($commands, 0, 10)])->assertSessionHasNoErrors();
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", ['enabled' => true, 'commands' => [['name' => 'r', 'description' => 'Випадково', 'reply' => ['content' => 'a', 'variants' => ['b']]]]])->assertSessionHasErrors('commands.0.reply');
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", ['enabled' => true, 'schedule' => [['time' => '20:00', 'reply' => ['content' => 'Збір']]]])->assertSessionHasErrors('schedule');

        // З Dev Pro — до 50 команд, розклад і випадкові варіанти.
        app(SiteSettings::class)->put(['dev_pro_enabled' => true]);
        app(DeveloperPro::class)->extend($owner);
        $this->assertSame(BotBuilder::PRO, app(BotBuilder::class)->limits($app->fresh()));
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", ['enabled' => true, 'commands' => $commands,
            'schedule' => [['time' => '20:00', 'every' => 'daily', 'reply' => ['content' => 'Збір', 'variants' => ['Час!']]]]])->assertSessionHasNoErrors();
        $this->assertCount(11, $app->fresh()->bot_builder['commands']);
    }

    public function test_interactions_endpoint_gets_signed_request_and_ephemeral_reply(): void
    {
        [$family, $leader, $conversation] = $this->family();
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $this->token($app);
        Http::fake(function (HttpRequest $request) {
            $body = json_decode($request->body(), true);

            return Http::response($body['type'] === 1 ? ['type' => 1] : ['type' => 4, 'data' => ['content' => 'Тільки тобі: 4', 'flags' => 64]]);
        });
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot", ['enabled' => true, 'public' => true, 'message_content' => false, 'interactions_url' => 'https://93.184.216.34/interactions'])->assertSessionHasNoErrors();
        $app->refresh();
        $this->assertSame('https://93.184.216.34/interactions', $app->interactions_url);
        // PING підписано ключем бота — перевіряється публічним ключем із порталу.
        Http::assertSent(function (HttpRequest $request) use ($app) {
            $signature = hex2bin($request->header('X-Signature-Ed25519')[0]);

            return sodium_crypto_sign_verify_detached($signature, $request->header('X-Signature-Timestamp')[0].$request->body(), hex2bin($app->bot_public_key));
        });

        $this->actingAs($leader)->postJson("/bots/{$app->client_id}/install", ['target_type' => 'family', 'target_id' => $family->id, 'permissions' => [BotPermissions::VIEW_CHANNEL, BotPermissions::SEND_MESSAGES, BotPermissions::USE_APPLICATION_COMMANDS]])->assertOk();
        $headers = ['Authorization' => 'Bot '.app(OAuthServer::class)->newBotToken($app)];
        $command = $this->putJson("/api/bot/v10/applications/{$app->id}/commands", [['name' => 'roll', 'description' => 'Кинути кубик', 'options' => [['name' => 'sides', 'description' => 'Граней', 'type' => 4, 'min_value' => 2, 'max_value' => 100]]]], $headers)
            ->assertOk()->json('0');
        $result = $this->actingAs($leader)->postJson("/messages/{$conversation->id}/commands/{$command['id']}", ['options' => ['sides' => 6]])->assertOk()->json();
        $this->assertSame('Тільки тобі: 4', $result['ephemeral']['body']);
        Http::assertSent(fn (HttpRequest $request) => ($request->data()['type'] ?? null) === 2
            && $request->data()['data']['options'][0]['value'] === 6
            && $request->data()['guild_id'] === BotObjects::guildId('family', $family->id)
            && $request->data()['member']['user']['id'] === (string) $leader->id);
    }

    public function test_gateway_style_bot_answers_through_callback_and_followup(): void
    {
        [$family, $leader, $conversation] = $this->family();
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $headers = ['Authorization' => 'Bot '.$this->token($app)];
        $app->forceFill(['webhook_url' => 'https://93.184.216.34/hook', 'webhook_secret' => 'whsec_x', 'webhook_events' => ['INTERACTION_CREATE']])->save();
        Http::fake();
        app(BotHub::class)->install($app->fresh(), $leader, $family, BotPermissions::DEFAULT);
        $command = $this->postJson("/api/bot/v10/applications/{$app->id}/commands", ['name' => 'ping', 'description' => 'Пінг'], $headers)->assertCreated()->json();

        $this->actingAs($leader)->postJson("/messages/{$conversation->id}/commands/{$command['id']}")->assertOk()->assertJsonPath('pending', true);
        $interaction = BotInteraction::query()->latest('id')->firstOrFail();
        // Токен взаємодії відомий лише боту — підставляємо новий для перевірки маршруту.
        $token = 'gci_'.Str::random(60);
        $interaction->forceFill(['token_hash' => hash('sha256', $token)])->save();

        $this->postJson("/api/bot/v10/interactions/{$interaction->id}/{$token}/callback", ['type' => 5])->assertNoContent();
        $this->postJson("/api/bot/v10/interactions/{$interaction->id}/{$token}/callback", ['type' => 4, 'data' => ['content' => 'x']])->assertStatus(400);
        $this->patchJson("/api/bot/v10/webhooks/{$app->id}/{$token}/messages/@original", ['content' => 'Понг!'])->assertOk()->assertJsonPath('content', 'Понг!');
        $this->postJson("/api/bot/v10/webhooks/{$app->id}/{$token}", ['content' => 'І ще одне'])->assertOk();
        $this->assertSame(2, Message::query()->where('conversation_id', $conversation->id)->whereIn('body', ['Понг!', 'І ще одне'])->count());
    }

    public function test_blocked_disabled_or_switched_off_bot_cannot_use_any_endpoint(): void
    {
        [$family, $leader, $conversation] = $this->family();
        $app = $this->app(User::factory()->create());
        $headers = ['Authorization' => 'Bot '.$this->token($app)];
        app(BotHub::class)->install($app->fresh(), $leader, $family, BotPermissions::DEFAULT);
        $command = $this->postJson("/api/bot/v10/applications/{$app->id}/commands", ['name' => 'ping', 'description' => 'Пінг'], $headers)->assertCreated()->json();
        $this->actingAs($leader)->postJson("/messages/{$conversation->id}/commands/{$command['id']}")->assertOk();
        $interaction = BotInteraction::query()->latest('id')->firstOrFail();
        $token = 'gci_'.Str::random(60);
        $interaction->forceFill(['token_hash' => hash('sha256', $token)])->save();
        $hit = fn () => [
            $this->postJson("/api/bot/v10/interactions/{$interaction->id}/{$token}/callback", ['type' => 5])->status(),
            $this->postJson("/api/bot/v10/webhooks/{$app->id}/{$token}", ['content' => 'x'])->status(),
            $this->patchJson("/api/bot/v10/webhooks/{$app->id}/{$token}/messages/@original", ['content' => 'x'])->status(),
            $this->deleteJson("/api/bot/v10/webhooks/{$app->id}/{$token}/messages/@original")->status(),
            $this->getJson('/api/bot/v10/users/@me', $headers)->status(),
        ];

        // Розробник вимкнув бота — 403 скрізь.
        $app->forceFill(['bot_enabled' => false])->save();
        $this->assertSame([403, 403, 403, 403, 403], $hit());

        // Адміністрація вимкнула ботів на сайті — 404 скрізь, навіть для увімкненого бота.
        $app->forceFill(['bot_enabled' => true])->save();
        app(SiteSettings::class)->put(['plugins' => ['gc_bots' => false]]);
        $this->assertSame([404, 404, 404, 404, 404], $hit());

        // Заблокований застосунок: токен бота не приймається (401), токен взаємодії — 403.
        app(SiteSettings::class)->put(['plugins' => ['gc_bots' => true]]);
        $app->forceFill(['blocked_at' => now()])->save();
        $this->assertSame([403, 403, 403, 403, 401], $hit());
        $this->assertSame(0, Message::query()->where('conversation_id', $conversation->id)->where('body', 'x')->count());

        // Події на вебхук не йдуть, поки боти вимкнені на сайті.
        $app->forceFill(['blocked_at' => null, 'webhook_url' => 'https://93.184.216.34/hook', 'webhook_secret' => 'whsec_x', 'webhook_events' => ['MESSAGE_CREATE']])->save();
        app(SiteSettings::class)->put(['plugins' => ['gc_bots' => false]]);
        Http::fake();
        app(BotHub::class)->emit($app->fresh(), 'MESSAGE_CREATE', ['id' => '1']);
        Http::assertNothingSent();
    }

    public function test_bot_moderates_with_timeout_bulk_delete_and_audit_log(): void
    {
        [$family, $leader, $conversation] = $this->family();
        $member = User::factory()->create();
        ConversationParticipant::query()->create(['conversation_id' => $conversation->id, 'user_id' => $member->id, 'role' => ConversationParticipant::ROLE_MEMBER, 'joined_at' => now()]);
        $app = $this->app(User::factory()->create());
        $headers = ['Authorization' => 'Bot '.$this->token($app), 'X-Audit-Log-Reason' => rawurlencode('Спам у чаті')];
        $install = app(BotHub::class)->install($app->fresh(), $leader, $family, BotPermissions::DEFAULT);
        $guild = BotObjects::guildId('family', $family->id);
        $until = now()->addHour()->toIso8601String();

        // Без MODERATE_MEMBERS — тайм-аут заборонено.
        $this->patchJson("/api/bot/v10/guilds/{$guild}/members/{$member->id}", ['communication_disabled_until' => $until], $headers)->assertForbidden();
        $install->forceFill(['permissions' => BotPermissions::DEFAULT | BotPermissions::MODERATE_MEMBERS | BotPermissions::MANAGE_MESSAGES])->save();

        // Лідера сім’ї бот не чіпає; довше 28 днів — не можна.
        $this->patchJson("/api/bot/v10/guilds/{$guild}/members/{$leader->id}", ['communication_disabled_until' => $until], $headers)->assertForbidden();
        $this->patchJson("/api/bot/v10/guilds/{$guild}/members/{$member->id}", ['communication_disabled_until' => now()->addDays(30)->toIso8601String()], $headers)->assertStatus(400);

        $this->patchJson("/api/bot/v10/guilds/{$guild}/members/{$member->id}", ['communication_disabled_until' => $until], $headers)
            ->assertOk()->assertJsonPath('user.id', (string) $member->id)->assertJsonPath('communication_disabled_until', fn ($v) => $v !== null);
        $this->actingAs($member)->postJson("/messages/{$conversation->id}", ['body' => 'привіт'])->assertForbidden();
        $this->assertTrue(Message::query()->where('conversation_id', $conversation->id)->where('type', Message::TYPE_SYSTEM)->where('body', 'like', '%писати до%Спам у чаті%')->exists());
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $family->id, 'action' => 'BOT_MODERATION']);

        // Зняти тайм-аут.
        $this->patchJson("/api/bot/v10/guilds/{$guild}/members/{$member->id}", ['communication_disabled_until' => null], $headers)->assertOk()->assertJsonPath('communication_disabled_until', null);
        $this->getJson("/api/bot/v10/guilds/{$guild}/members/{$member->id}", $headers)->assertOk()->assertJsonPath('communication_disabled_until', null);

        // Масове видалення: 2–100 повідомлень.
        $a = app(Messenger::class)->send($conversation, $member, 'спам 1');
        $b = app(Messenger::class)->send($conversation, $member, 'спам 2');
        $this->postJson("/api/bot/v10/channels/{$conversation->id}/messages/bulk-delete", ['messages' => [(string) $a->id]], $headers)->assertStatus(422);
        $this->postJson("/api/bot/v10/channels/{$conversation->id}/messages/bulk-delete", ['messages' => [(string) $a->id, (string) $b->id]], $headers)->assertNoContent();
        $this->assertSame(0, Message::query()->whereKey([$a->id, $b->id])->whereNull('deleted_at')->where('body', 'like', 'спам%')->count());
    }

    public function test_builder_word_filter_deletes_and_pro_times_out(): void
    {
        [$family, $leader, $conversation] = $this->family();
        $member = User::factory()->create();
        ConversationParticipant::query()->create(['conversation_id' => $conversation->id, 'user_id' => $member->id, 'role' => ConversationParticipant::ROLE_MEMBER, 'joined_at' => now()]);
        $owner = User::factory()->create();
        $app = $this->app($owner);
        // Тайм-аут за слова — лише з Dev Pro.
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", ['enabled' => true, 'filter' => ['words' => ['казино'], 'action' => 'timeout']])->assertSessionHasErrors('filter.action');
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", ['enabled' => true, 'filter' => ['words' => ['Казино', 'казино', 'скам'], 'action' => 'delete']])->assertSessionHasNoErrors();
        $this->assertSame(['казино', 'скам'], $app->fresh()->bot_builder['filter']['words']);
        app(BotHub::class)->install($app->fresh(), $leader, $family, BotPermissions::DEFAULT | BotPermissions::MANAGE_MESSAGES | BotPermissions::MODERATE_MEMBERS);

        $bad = app(Messenger::class)->send($conversation, $member, 'Найкраще КАЗИНО тут');
        $this->assertNull(Message::query()->whereKey($bad->id)->where('body', 'like', '%КАЗИНО%')->first());
        $this->assertTrue(Message::query()->where('conversation_id', $conversation->id)->where('body', 'like', '%заборонене слово%')->exists());
        // Слово всередині іншого не спрацьовує; адміністраторів фільтр не чіпає.
        $ok = app(Messenger::class)->send($conversation, $member, 'скамейка у парку');
        $this->assertNotNull(Message::query()->find($ok->id)?->body);
        $leaderMsg = app(Messenger::class)->send($conversation, $leader, 'казино заборонено');
        $this->assertSame('казино заборонено', Message::query()->find($leaderMsg->id)?->body);

        // Dev Pro: ще й тайм-аут.
        app(SiteSettings::class)->put(['dev_pro_enabled' => true]);
        app(DeveloperPro::class)->extend($owner);
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", ['enabled' => true, 'filter' => ['words' => ['казино'], 'action' => 'timeout', 'minutes' => 60]])->assertSessionHasNoErrors();
        app(Messenger::class)->send($conversation, $member, 'казино!');
        $this->assertTrue($conversation->participantFor($member)->timedOut());
    }

    public function test_builder_templates_fit_free_limits_and_code_templates_download(): void
    {
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $templates = $this->actingAs($owner)->getJson('/developers/bots/templates')->assertOk()->json('templates');
        $this->assertGreaterThanOrEqual(5, count($templates));
        // Кожен шаблон зберігається без Dev Pro (у безкоштовних лімітах).
        foreach ($templates as $template) {
            $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", ['enabled' => true, ...$template['config']])
                ->assertSessionHasNoErrors();
        }

        // {random:a-b} і {pick:…} — випадкові значення в межах.
        $builder = app(BotBuilder::class);
        for ($i = 0; $i < 20; $i++) {
            $out = $builder->render($app->fresh(), ['content' => '{random:1-6}|{pick:Орел|Решка}'], [])['content'];
            [$n, $side] = explode('|', $out);
            $this->assertContains((int) $n, range(1, 6));
            $this->assertContains($side, ['Орел', 'Решка']);
        }

        // Стартові проєкти: сторінка документації і .zip без .env.
        $this->get('/developers/bots')->assertInertia(fn ($page) => $page->has('templates', 3)->where('templates.0.key', 'node'));
        foreach (['node', 'python', 'php'] as $key) {
            $response = $this->get("/developers/bots/templates/{$key}.zip")->assertOk();
            $zip = new \ZipArchive;
            $this->assertTrue($zip->open($response->baseResponse->getFile()->getPathname()));
            $names = array_map(fn (int $i) => (string) $zip->getNameIndex($i), range(0, $zip->numFiles - 1));
            $this->assertContains("gamecon-bot-{$key}/README.md", $names);
            $this->assertContains("gamecon-bot-{$key}/.env.example", $names);
            $this->assertEmpty(array_filter($names, fn (string $n) => str_ends_with($n, '/.env')));
            $zip->close();
        }
        $this->get('/developers/bots/templates/evil.zip')->assertNotFound();
    }

    public function test_bot_catalog_lists_only_ready_bots_and_admin_can_unlist(): void
    {
        [$family, $leader] = $this->family();
        $owner = User::factory()->create();
        $dice = $this->app($owner, ['name' => 'Dice']);
        $this->token($dice);
        $hidden = $this->app($owner, ['name' => 'Hidden']);
        $this->token($hidden);

        // Без опису й категорії в каталог не пускаємо.
        $form = ['enabled' => true, 'public' => true, 'message_content' => false];
        $this->actingAs($owner)->put("/developers/apps/{$dice->id}/bot", [...$form, 'listed' => true])->assertSessionHasErrors('listed');
        $this->actingAs($owner)->put("/developers/apps/{$dice->id}/bot", [...$form, 'listed' => true, 'description' => 'Кубики, монетка й інші розваги для чату.', 'category' => 'games'])->assertSessionHasNoErrors();
        app(BotHub::class)->install($dice->fresh(), $leader, $family, BotPermissions::DEFAULT);
        // Не в каталозі: прапорець вимкнено.
        $this->assertSame('off', app(BotCatalog::class)->status($hidden->fresh()));

        $this->get('/bots')->assertOk()->assertInertia(fn ($page) => $page->component('bots/catalog')
            ->has('bots.data', 1)->where('bots.data.0.name', 'Dice')->where('bots.data.0.installs', 1)->where('bots.data.0.category', 'games'));
        $this->get('/bots?q=монетка')->assertInertia(fn ($page) => $page->has('bots.data', 1));
        $this->get('/bots?category=moderation')->assertInertia(fn ($page) => $page->has('bots.data', 0));
        $this->get('/bots?category=evil')->assertSessionHasErrors('category');

        // Заблокований чи вимкнений бот зникає з каталогу.
        $dice->forceFill(['bot_enabled' => false])->save();
        $this->get('/bots')->assertInertia(fn ($page) => $page->has('bots.data', 0));
        $dice->forceFill(['bot_enabled' => true])->save();

        // Адміністрація прибирає з каталогу — бот працює далі, розробник бачить причину.
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin)->post("/admin/developer-apps/{$dice->id}/bot-catalog", ['unlisted' => true, 'reason' => 'Оманливий опис'])->assertRedirect();
        $this->get('/bots')->assertInertia(fn ($page) => $page->has('bots.data', 0));
        $this->assertSame('removed', app(BotCatalog::class)->status($dice->fresh()));
        $this->actingAs($admin)->post("/admin/developer-apps/{$dice->id}/bot-catalog", ['unlisted' => false])->assertRedirect();
        $this->get('/bots')->assertInertia(fn ($page) => $page->has('bots.data', 1));

        // Застосунок: той самий каталог через міст.
        $this->withToken(app(ApiTokens::class)->issue($leader, 'android'))->getJson('/api/v1/site/bots')->assertOk()->assertJsonPath('bots.data.0.name', 'Dice');
    }

    public function test_bot_in_direct_messages(): void
    {
        $user = User::factory()->create();
        $app = $this->app(User::factory()->create());
        $headers = ['Authorization' => 'Bot '.$this->token($app)];
        $this->actingAs($user)->postJson("/bots/{$app->client_id}/install", ['target_type' => 'user', 'target_id' => $user->id, 'permissions' => [BotPermissions::VIEW_CHANNEL, BotPermissions::SEND_MESSAGES]])->assertOk();
        // Іншій людині в ЛС бота не встановиш.
        $this->actingAs($user)->postJson("/bots/{$app->client_id}/install", ['target_type' => 'user', 'target_id' => User::factory()->create()->id, 'permissions' => [BotPermissions::VIEW_CHANNEL]])->assertForbidden();

        $channel = $this->postJson('/api/bot/v10/users/@me/channels', ['recipient_id' => (string) $user->id], $headers)->assertOk()->assertJsonPath('type', 1)->json();
        $this->postJson("/api/bot/v10/channels/{$channel['id']}/messages", ['content' => 'Привіт у ЛС'], $headers)->assertOk();
        $this->assertNotNull(Conversation::query()->find((int) $channel['id'])->participantFor($user));
        $this->assertSame(1, BotInstall::query()->where('target_type', 'user')->count());

        // Прибрати бота може сама людина.
        $install = BotInstall::query()->firstOrFail();
        $this->actingAs($user)->deleteJson("/bot-installs/{$install->id}")->assertOk();
        $this->postJson("/api/bot/v10/channels/{$channel['id']}/messages", ['content' => 'ще'], $headers)->assertNotFound();
    }

    public function test_bot_stats_count_usage_and_pro_unlocks_longer_periods_and_commands(): void
    {
        [$family, $leader, $conversation] = $this->family();
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $this->actingAs($owner)->put("/developers/apps/{$app->id}/bot/builder", [
            'enabled' => true,
            'commands' => [['name' => 'roll', 'description' => 'Кубик', 'reply' => ['content' => 'Випало {random:1-6}', 'buttons' => [['label' => 'Ще', 'reply' => ['content' => 'Ок']]]]]],
            'keywords' => [['text' => 'збір', 'match' => 'contains', 'reply' => ['content' => 'Збір о 20:00!']]],
        ])->assertSessionHasNoErrors();
        $this->actingAs($leader)->postJson("/bots/{$app->client_id}/install", ['target_type' => 'family', 'target_id' => $family->id, 'permissions' => [BotPermissions::VIEW_CHANNEL, BotPermissions::SEND_MESSAGES, BotPermissions::EMBED_LINKS, BotPermissions::USE_APPLICATION_COMMANDS]])->assertOk();
        $command = $this->actingAs($leader)->getJson("/messages/{$conversation->id}/commands")->json('commands.0');
        $first = $this->actingAs($leader)->postJson("/messages/{$conversation->id}/commands/{$command['id']}", [])->assertOk()->json();
        $this->actingAs($leader)->postJson("/messages/{$conversation->id}/commands/{$command['id']}", [])->assertOk();
        $reply = Message::query()->findOrFail($first['message_id']);
        $this->actingAs($leader)->postJson("/messages/components/{$reply->id}", ['custom_id' => $reply->meta['components'][0]['components'][0]['custom_id']])->assertOk();
        app(Messenger::class)->send($conversation, $leader, 'Коли збір?');

        // Чужий не бачить статистику.
        $this->actingAs($leader)->getJson("/developers/apps/{$app->id}/bot/stats")->assertNotFound();

        $stats = $this->actingAs($owner)->getJson("/developers/apps/{$app->id}/bot/stats?days=30")->assertOk()->json();
        // Без Dev Pro — лише 7 днів і без розбивки по командах.
        $this->assertSame(7, $stats['days']);
        $this->assertCount(7, $stats['series']);
        $this->assertFalse($stats['pro']);
        $this->assertSame([], $stats['commands']);
        $this->assertSame(1, $stats['totals']['installs']);
        $this->assertSame(2, $stats['totals']['commands']);
        $this->assertSame(1, $stats['totals']['components']);
        $this->assertSame(1, $stats['totals']['auto_replies']);
        $this->assertGreaterThanOrEqual(3, $stats['totals']['messages']);
        $this->assertSame(1, $stats['installs_now']);
        $this->assertSame(['family' => 1], $stats['places']);
        $this->assertSame(2, $stats['series'][6]['commands']);

        app(SiteSettings::class)->put(['dev_pro_enabled' => true]);
        app(DeveloperPro::class)->extend($owner);
        $pro = $this->actingAs($owner)->getJson("/developers/apps/{$app->id}/bot/stats?days=90")->assertOk()->json();
        $this->assertSame(90, $pro['days']);
        $this->assertCount(90, $pro['series']);
        $this->assertSame([['name' => 'roll', 'count' => 2]], $pro['commands']);
        // Невідомий період — повертаємося до 7 днів.
        $this->assertSame(7, $this->actingAs($owner)->getJson("/developers/apps/{$app->id}/bot/stats?days=365")->json('days'));

        // Видалення бота з групи теж рахується.
        app(BotHub::class)->uninstall(BotInstall::query()->firstOrFail(), $leader);
        $after = $this->actingAs($owner)->getJson("/developers/apps/{$app->id}/bot/stats")->json();
        $this->assertSame(1, $after['totals']['uninstalls']);
        $this->assertSame(0, $after['installs_now']);
    }

    public function test_gateway_streams_events_signs_channel_and_resumes(): void
    {
        config(['broadcasting.connections.reverb.key' => 'gc-key', 'broadcasting.connections.reverb.secret' => 'gc-secret',
            'broadcasting.connections.reverb.options' => ['host' => 'ws.gamecon.test', 'port' => 443, 'scheme' => 'https']]);
        [$family, $leader, $conversation] = $this->family();
        $app = $this->app(User::factory()->create());
        $headers = ['Authorization' => 'Bot '.$this->token($app)];

        // Поки бот не підключався до шлюзу — подій для нього не зберігаємо.
        $this->actingAs($leader)->postJson("/bots/{$app->client_id}/install", ['target_type' => 'family', 'target_id' => $family->id, 'permissions' => [BotPermissions::VIEW_CHANNEL, BotPermissions::SEND_MESSAGES, BotPermissions::USE_APPLICATION_COMMANDS]])->assertOk();
        $this->assertSame(0, DB::table('bot_gateway_events')->count());

        $info = $this->getJson('/api/bot/v10/gateway/bot', $headers)->assertOk()->json();
        $this->assertSame('wss://ws.gamecon.test/app/gc-key?protocol=7&client=gamecon.js&version=1.0', $info['url']);
        $this->assertSame("private-bot.{$app->id}", $info['channel']);
        $this->assertSame(0, $info['seq']);
        $this->assertNotNull($app->fresh()->bot_gateway_at);

        // Підпис лише для власного каналу.
        $auth = $this->postJson('/api/bot/v10/gateway/auth', ['socket_id' => '1234.5678', 'channel_name' => "private-bot.{$app->id}"], $headers)->assertOk()->json('auth');
        $this->assertSame('gc-key:'.hash_hmac('sha256', "1234.5678:private-bot.{$app->id}", 'gc-secret'), $auth);
        $this->postJson('/api/bot/v10/gateway/auth', ['socket_id' => '1234.5678', 'channel_name' => 'private-bot.999999'], $headers)->assertForbidden();
        $this->postJson('/api/bot/v10/gateway/auth', ['socket_id' => '1234.5678', 'channel_name' => 'private-App.Models.User.1'], $headers)->assertForbidden();

        // Без вебхука й підписки повідомлення все одно йдуть у шлюз; без MESSAGE_CONTENT текст прихований.
        app(Messenger::class)->send($conversation, $leader, 'Секретний план');
        $this->postJson("/api/bot/v10/applications/{$app->id}/commands", ['name' => 'ping', 'description' => 'Перевірка'], $headers)->assertSuccessful();
        $command = $this->actingAs($leader)->getJson("/messages/{$conversation->id}/commands")->json('commands.0');
        $this->actingAs($leader)->postJson("/messages/{$conversation->id}/commands/{$command['id']}", [])->assertOk()->assertJsonPath('pending', true);

        $events = $this->getJson('/api/bot/v10/gateway/events?after=0', $headers)->assertOk()->json('events');
        $types = array_column($events, 't');
        $this->assertContains('MESSAGE_CREATE', $types);
        $this->assertContains('INTERACTION_CREATE', $types);
        $message = collect($events)->firstWhere('t', 'MESSAGE_CREATE');
        $this->assertSame('', $message['d']['content']);
        $interaction = collect($events)->firstWhere('t', 'INTERACTION_CREATE')['d'];
        $this->assertSame('ping', $interaction['data']['name']);
        $seqs = array_column($events, 's');
        $this->assertSame($seqs, array_values(array_unique($seqs)));
        $this->assertSame($seqs, collect($seqs)->sort()->values()->all());

        // Відповідь на взаємодію зі шлюзу — через callback.
        $this->postJson("/api/bot/v10/interactions/{$interaction['id']}/{$interaction['token']}/callback", ['type' => 4, 'data' => ['content' => 'Понг!']])->assertSuccessful();
        $this->assertTrue(Message::query()->where('conversation_id', $conversation->id)->where('body', 'Понг!')->exists());

        // Дочитування після останнього номера — порожньо; чужий бот подій цього не бачить.
        $this->assertSame([], $this->getJson('/api/bot/v10/gateway/events?after='.max($seqs), $headers)->json('events'));
        $other = $this->app(User::factory()->create());
        $this->assertSame([], $this->getJson('/api/bot/v10/gateway/events?after=0', ['Authorization' => 'Bot '.$this->token($other)])->json('events'));

        // Старі події (понад добу) прибираються.
        DB::table('bot_gateway_events')->update(['created_at' => now()->subHours(25)]);
        $this->assertSame([], $this->getJson('/api/bot/v10/gateway/events?after=0', $headers)->json('events'));
        $this->assertSame(count($seqs), app(BotGateway::class)->prune());
    }

    public function test_bot_messages_push_and_person_can_switch_bot_off_in_direct_messages(): void
    {
        Queue::fake();
        [$family, $leader, $conversation] = $this->family();
        $app = $this->app(User::factory()->create());
        $headers = ['Authorization' => 'Bot '.$this->token($app)];
        $member = User::factory()->create();
        WebPushSubscription::query()->forceCreate(['user_id' => $member->id, 'endpoint' => 'https://push.example/'.$member->id, 'endpoint_hash' => hash('sha256', 'm'.$member->id), 'p256dh' => 'k', 'auth' => 't']);
        WebPushSubscription::query()->forceCreate(['user_id' => $leader->id, 'endpoint' => 'https://push.example/'.$leader->id, 'endpoint_hash' => hash('sha256', 'l'.$leader->id), 'p256dh' => 'k', 'auth' => 't']);

        // Особисті повідомлення: людина ставить бота собі, бот пише — приходить пуш з іменем бота.
        $this->actingAs($member)->postJson("/bots/{$app->client_id}/install", ['target_type' => 'user', 'target_id' => $member->id, 'permissions' => [BotPermissions::VIEW_CHANNEL, BotPermissions::SEND_MESSAGES]])->assertOk();
        $dm = $this->postJson('/api/bot/v10/users/@me/channels', ['recipient_id' => (string) $member->id], $headers)->assertOk()->json('id');
        $this->postJson("/api/bot/v10/channels/{$dm}/messages", ['content' => 'Нагадування: рейд о 20:00'], $headers)->assertOk();
        Queue::assertPushed(SendPushNotification::class, fn ($job) => $job->userId === $member->id && $job->title === 'Dice' && str_contains($job->body, 'рейд') && $job->data['bot'] === '1');

        // Бесіда показує, що це бот, і дає його вимкнути.
        $this->actingAs($member)->getJson("/messages/{$dm}/bot")->assertStatus(405);
        $this->actingAs($member)->putJson("/messages/{$dm}/bot", ['enabled' => false])->assertOk()->assertJsonPath('enabled', false);
        $this->postJson("/api/bot/v10/channels/{$dm}/messages", ['content' => 'Ще раз'], $headers)->assertNotFound();
        $this->postJson('/api/bot/v10/users/@me/channels', ['recipient_id' => (string) $member->id], $headers)->assertForbidden();
        // Чужу бесіду з ботом не чіпаємо.
        $this->actingAs($leader)->putJson("/messages/{$dm}/bot", ['enabled' => true])->assertNotFound();
        // Увімкнути знову — без повторного вітання від бота.
        $app->forceFill(['bot_builder' => ['enabled' => true, 'welcome' => ['content' => 'Привіт!']], 'interactions_url' => null])->save();
        $before = Message::query()->where('conversation_id', $dm)->count();
        $this->actingAs($member)->putJson("/messages/{$dm}/bot", ['enabled' => true])->assertOk();
        $this->assertSame($before, Message::query()->where('conversation_id', $dm)->count());
        $this->postJson("/api/bot/v10/channels/{$dm}/messages", ['content' => 'Я знову тут'], $headers)->assertOk();

        // У групі бот без відповіді нікому пушів не шле; відповідь на повідомлення — лише автору.
        $this->actingAs($leader)->postJson("/bots/{$app->client_id}/install", ['target_type' => 'family', 'target_id' => $family->id, 'permissions' => [BotPermissions::VIEW_CHANNEL, BotPermissions::SEND_MESSAGES]])->assertOk();
        ConversationParticipant::query()->firstOrCreate(['conversation_id' => $conversation->id, 'user_id' => $member->id], ['role' => 'member', 'joined_at' => now()]);
        Queue::fake();
        $this->postJson("/api/bot/v10/channels/{$conversation->id}/messages", ['content' => 'Оголошення для всіх'], $headers)->assertOk();
        Queue::assertNotPushed(SendPushNotification::class);
        $asked = app(Messenger::class)->send($conversation, $member, 'Коли рейд?');
        Queue::fake();
        $this->postJson("/api/bot/v10/channels/{$conversation->id}/messages", ['content' => 'О 20:00', 'message_reference' => ['message_id' => (string) $asked->id]], $headers)->assertOk();
        Queue::assertPushed(SendPushNotification::class, 1);
        Queue::assertPushed(SendPushNotification::class, fn ($job) => $job->userId === $member->id && $job->body === 'Dice: О 20:00');
    }
}
