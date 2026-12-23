<?php

namespace Tests\Feature;

use App\Jobs\DeliverDeveloperWebhook;
use App\Models\DeveloperApp;
use App\Models\DeveloperWebhookDelivery;
use App\Models\User;
use App\Services\Bots\BotBuilder;
use App\Services\Bots\BotGateway;
use App\Services\Bots\BotHealth;
use App\Services\Developer\DeveloperWebhooks;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Пробний чат конструктора, готові приклади з довідки й попередження власнику, коли бот не працює. */
class BotReliabilityTest extends TestCase
{
    use RefreshDatabase;

    private function app(User $owner, array $extra = []): DeveloperApp
    {
        return DeveloperApp::query()->forceCreate([
            'user_id' => $owner->id, 'name' => 'Dice', 'client_id' => Str::random(24), 'public_key' => Str::random(32),
            'confidential' => true, 'redirect_uris' => [], 'scopes' => ['profile'], 'bot_enabled' => true, ...$extra,
        ]);
    }

    /** @return list<string> */
    private function notices(User $user): array
    {
        return array_values($user->notifications()->get()->sortBy('created_at')->map(fn ($n) => (string) ($n->data['text'] ?? ''))->all());
    }

    public function test_preview_answers_like_the_real_bot_and_saves_nothing(): void
    {
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $config = [
            'commands' => [
                ['name' => 'привіт', 'description' => 'Вітання', 'options' => [], 'reply' => ['content' => 'Вітаю, {user}!', 'buttons' => [['label' => 'Ще', 'reply' => ['content' => 'І ще раз!']]]]],
                ['name' => 'куля', 'description' => 'Питання', 'options' => [['name' => 'питання', 'description' => 'Що спитати', 'type' => 3, 'required' => true]], 'reply' => ['content' => '«{option:питання}» — так']],
                ['name' => 'порожня', 'description' => '', 'options' => [], 'reply' => ['content' => 'х']],
            ],
            'keywords' => [['text' => 'збір', 'match' => 'contains', 'reply' => ['content' => 'Збір о 20:00']]],
            'welcome' => ['content' => 'Я тут'],
            'filter' => ['words' => ['дурень'], 'action' => 'delete'],
        ];
        $ask = fn (string $kind, ?string $text = null) => $this->actingAs($owner)->postJson("/developers/apps/{$app->id}/bot/preview", ['config' => $config, 'kind' => $kind, 'text' => $text])->assertOk()->json();

        $hello = $ask('text', '/привіт');
        $this->assertSame("Вітаю, {$owner->name}!", $hello['reply']['content']);
        // Недороблена команда не заважає решті, але видно, чого бракує.
        $this->assertSame('Опис: 1–100 символів.', $hello['issues']['commands.2.description']);
        $button = Str::after($hello['reply']['components'][0]['components'][0]['custom_id'], 'gcb:');
        $this->assertSame('І ще раз!', $ask('button', $button)['reply']['content']);
        $this->assertSame('«Чи буде дощ» — так', $ask('text', '/куля Чи буде дощ')['reply']['content']);
        $this->assertSame('none', $ask('text', '/куля')['status']);
        $this->assertSame('Збір о 20:00', $ask('text', 'коли ЗБІР?')['reply']['content']);
        $this->assertSame('deleted', $ask('text', 'ти дурень')['status']);
        $this->assertSame('none', $ask('text', 'добрий вечір')['status']);
        $this->assertSame('Я тут', $ask('welcome')['reply']['content']);

        $this->assertNull($app->fresh()->bot_builder);
        $this->assertSame(0, DB::table('bot_commands')->count());
        $this->actingAs(User::factory()->create())->postJson("/developers/apps/{$app->id}/bot/preview", ['config' => $config, 'kind' => 'text', 'text' => 'збір'])->assertNotFound();
    }

    public function test_every_docs_example_answers_and_can_be_taken(): void
    {
        $user = User::factory()->create();
        $examples = $this->actingAs($user)->getJson('/developers/bots/templates')->assertOk()->json('templates');
        $this->assertNotEmpty($examples);
        foreach ($examples as $example) {
            foreach ($example['config']['commands'] as $command) {
                $result = $this->postJson('/developers/bots/try', ['example' => $example['key'], 'kind' => 'text', 'text' => '/'.$command['name'].($command['options'] !== [] ? ' 5' : '')])->assertOk()->json();
                $this->assertSame([], $result['issues'], $example['key']);
                $this->assertNotNull($result['status'] === 'reply' ? $result['reply'] : $result['note'], $example['key'].' /'.$command['name']);
            }
        }
        $this->post('/developers/bots/from-example', ['example' => 'games'])->assertSessionHasNoErrors()->assertRedirect();
        $app = DeveloperApp::query()->where('user_id', $user->id)->sole();
        $this->assertTrue($app->bot_enabled && BotBuilder::active($app));
        $this->assertGreaterThan(0, DB::table('bot_commands')->where('developer_app_id', $app->id)->count());
    }

    public function test_owner_is_told_once_when_bot_goes_down_and_once_when_it_is_back(): void
    {
        $owner = User::factory()->create();
        $app = $this->app($owner);
        $health = app(BotHealth::class);

        $health->fail($app, BotHealth::ENDPOINT, 'Адреса команд відповіла кодом 502.');
        $health->fail($app, BotHealth::ENDPOINT, 'Адреса команд відповіла кодом 502.');
        // Кілька збоїв за секунди — ще не привід турбувати.
        $health->fail($app, BotHealth::ENDPOINT, 'Адреса команд відповіла кодом 502.');
        $this->assertSame([], $this->notices($owner));
        $this->travel(3)->minutes();
        $health->fail($app, BotHealth::ENDPOINT, 'Адреса команд відповіла кодом 502.');
        $health->fail($app, BotHealth::ENDPOINT, 'Адреса команд відповіла кодом 502.');
        $this->assertSame(['Бот «Dice» не відповідає на команди'], $this->notices($owner));
        $this->assertSame('endpoint', $health->problems($app)[0]['source']);

        $this->travel(1)->minutes();
        $health->ok($app, BotHealth::ENDPOINT);
        $health->ok($app, BotHealth::ENDPOINT);
        $this->assertCount(2, $this->notices($owner));
        $this->assertContains('«Dice» знову працює', $this->notices($owner));
        $this->assertSame([], $health->problems($app));

        // Одна помилка між вдалими запитами нікого не турбує.
        $health->fail($app, BotHealth::ENDPOINT, 'x');
        $health->ok($app, BotHealth::ENDPOINT);
        $this->assertCount(2, $this->notices($owner));
    }

    public function test_dead_webhook_does_not_hold_the_queue_and_recovers(): void
    {
        $owner = User::factory()->create();
        $app = $this->app($owner, ['webhook_url' => 'https://93.184.216.34/hook', 'webhook_secret' => 'gcwh_test', 'webhook_events' => ['ping']]);
        DB::table('bot_health')->insert(['developer_app_id' => $app->id, 'source' => 'webhook', 'streak' => 9, 'failing_since' => now()->subHour(), 'down_at' => now()->subMinutes(50)]);
        $status = 500;
        Http::fake(function () use (&$status) {
            return Http::response('x', $status);
        });
        $make = fn () => DeveloperWebhookDelivery::query()->forceCreate(['developer_app_id' => $app->id, 'event' => 'ping', 'payload' => ['event' => 'ping'], 'status' => DeveloperWebhookDelivery::STATUS_PENDING, 'attempts' => 0]);
        [$one, $two] = [$make(), $make()];
        foreach ([$one, $two] as $delivery) {
            (new DeliverDeveloperWebhook($delivery->id))->handle(app(DeveloperWebhooks::class));
        }
        // Пробує лише перша подія; друга чекає без запиту.
        Http::assertSentCount(1);
        $this->assertSame(DeveloperWebhookDelivery::STATUS_FAILED, $two->fresh()->status);

        $this->travel(31)->seconds();
        $status = 200;
        (new DeliverDeveloperWebhook($two->id))->handle(app(DeveloperWebhooks::class));
        $this->assertSame(DeveloperWebhookDelivery::STATUS_OK, $two->fresh()->status);
        $this->assertSame(['«Dice» знову працює'], $this->notices($owner));
    }

    public function test_gateway_check_keeps_connected_bots_alive_and_ignores_reverb_outage(): void
    {
        $owner = User::factory()->create();
        $online = $this->app($owner, ['bot_gateway_at' => now()->subDays(6)]);
        $offline = $this->app($owner, ['name' => 'Gone', 'bot_gateway_at' => now()->subDay()]);
        DB::table('bot_installs')->insert(['developer_app_id' => $offline->id, 'target_type' => 'user', 'target_id' => $owner->id, 'installed_by' => $owner->id, 'permissions' => 0, 'created_at' => now(), 'updated_at' => now()]);
        $gateway = $this->mock(BotGateway::class);
        $gateway->shouldReceive('connected')->andReturn(null, [$online->id => true], [$online->id => true]);
        $health = app(BotHealth::class);

        $health->checkGateway($gateway);
        $this->assertSame(0, DB::table('bot_health')->count());
        $health->checkGateway($gateway);
        $this->assertTrue($online->fresh()->bot_gateway_at->gt(now()->subMinute()));
        $this->assertSame([], $this->notices($owner));
        $this->travel(11)->minutes();
        $health->checkGateway($gateway);
        $this->assertSame(['Бот «Gone» від’єднався від шлюзу'], $this->notices($owner));
    }
}
