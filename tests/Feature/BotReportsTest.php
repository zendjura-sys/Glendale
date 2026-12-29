<?php

namespace Tests\Feature;

use App\Models\BotReport;
use App\Models\DeveloperApp;
use App\Models\User;
use App\Services\Bots\BotReports;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class BotReportsTest extends TestCase
{
    use RefreshDatabase;

    private function bot(User $owner): DeveloperApp
    {
        return DeveloperApp::query()->forceCreate([
            'user_id' => $owner->id, 'name' => 'Спамер', 'client_id' => Str::random(24), 'client_secret' => hash('sha256', 'x'),
            'public_key' => Str::random(32), 'confidential' => true, 'redirect_uris' => [], 'scopes' => ['profile'],
            'bot_enabled' => true, 'bot_public' => true, 'bot_token' => Str::random(40), 'bot_listed' => true,
        ]);
    }

    public function test_people_report_bot_and_many_reports_hide_it_until_admin_resolves(): void
    {
        $owner = User::factory()->create();
        $app = $this->bot($owner);

        // Свого бота — не можна; погана причина — помилка.
        $this->actingAs($owner)->post("/bots/{$app->client_id}/report", ['reason' => 'spam'])->assertStatus(422);
        $first = User::factory()->create();
        $this->actingAs($first)->post("/bots/{$app->client_id}/report", ['reason' => 'nope'])->assertSessionHasErrors('reason');

        // Повтор від тієї ж людини оновлює її скаргу, а не додає нову.
        $this->actingAs($first)->post("/bots/{$app->client_id}/report", ['reason' => 'spam'])->assertSessionHas('success');
        $this->actingAs($first)->post("/bots/{$app->client_id}/report", ['reason' => 'scam', 'note' => 'просить пароль'])->assertSessionHas('success');
        $this->assertSame(1, BotReport::query()->count());
        $this->assertSame('scam', BotReport::query()->sole()->reason);

        for ($i = 1; $i < BotReports::AUTO_HIDE; $i++) {
            $this->actingAs(User::factory()->create())->post("/bots/{$app->client_id}/report", ['reason' => 'spam']);
        }
        $app->refresh();
        $this->assertNotNull($app->bot_unlisted_at);
        $this->assertSame(BotReports::AUTO_REASON, $app->bot_unlisted_reason);

        // Власник бачить лише причини й кількість.
        $this->actingAs($owner)->get('/developers')->assertInertia(fn ($page) => $page
            ->where('apps.0.bot.reports', ['Шахрайство, крадіжка даних' => 1, 'Спам або реклама' => BotReports::AUTO_HIDE - 1]));

        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin)->get('/admin/developer-apps')->assertInertia(fn ($page) => $page->where('reported', 1)->where('apps.data.0.reports_open', BotReports::AUTO_HIDE));
        $this->actingAs($admin)->post("/admin/developer-apps/{$app->id}/bot-reports/resolve", ['restore' => true])->assertSessionHas('success');
        $app->refresh();
        $this->assertNull($app->bot_unlisted_at);
        $this->assertSame(0, BotReport::query()->where('status', 'open')->count());
    }
}
