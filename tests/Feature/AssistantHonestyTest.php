<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\Help\HelpSearch;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Помічник відповідає лише з довідки, а коли не знає — чесно кличе людину. */
class AssistantHonestyTest extends TestCase
{
    use RefreshDatabase;

    public function test_help_finds_the_right_article_and_admits_when_there_is_none(): void
    {
        $examples = require base_path('tests/Fixtures/assistant.php');
        $search = app(HelpSearch::class);
        $wrong = [];
        foreach ($examples['help'] as $question => $article) {
            $top = $search->find($question)[0] ?? null;
            if ($top === null || ! $top['confident'] || $top['url'] !== '/help/'.$article) {
                $wrong[] = $question.' → '.($top['url'] ?? 'нічого');
            }
        }
        foreach ($examples['unknown'] as $question) {
            if (($search->find($question)[0]['confident'] ?? false) === true) {
                $wrong[] = $question.' → '.$search->find($question)[0]['url'];
            }
        }
        $this->assertSame([], $wrong);
    }

    public function test_unknown_question_does_not_reach_ai_and_calls_a_human(): void
    {
        $this->ai('Борщ варять так…');
        $res = $this->actingAs(User::factory()->create())->postJson('/help-assistant', ['question' => 'рецепт борщу'])
            ->assertOk()->assertJsonPath('ai', false)->assertJsonPath('sources', []);
        $this->assertStringContainsString('Я не знаю відповіді', $res->json('answer'));
        $this->assertStringStartsWith('/support?category=other&subject=', $res->json('actions.0.href'));
        Http::assertNothingSent();
        // Із посилання звернення відкривається вже з темою.
        $this->get($res->json('actions.0.href'))->assertInertia(fn ($page) => $page->where('prefill.subject', 'рецепт борщу')->where('prefill.category', 'other'));
    }

    public function test_model_that_does_not_know_calls_a_human_too(): void
    {
        $this->ai('НЕЗНАЮ');
        $res = $this->actingAs(User::factory()->create())->postJson('/help-assistant', ['question' => 'як змінити пароль'])->assertOk();
        $this->assertStringContainsString('Точної відповіді в довідці немає', $res->json('answer'));
        $this->assertSame('Написати в підтримку', $res->json('actions.0.label'));
        $this->assertStringContainsString('category=account', $res->json('actions.0.href'));
    }

    public function test_invented_links_are_removed_and_sources_are_what_was_cited(): void
    {
        $this->ai('Відкрийте [Вхід](/help/start/login), потім [Чарівна кнопка](/magic) або https://evil.example/x');
        $res = $this->actingAs(User::factory()->create())->postJson('/help-assistant', ['question' => 'як змінити пароль'])->assertOk();
        $this->assertSame('Відкрийте [Вхід](/help/start/login), потім Чарівна кнопка або', $res->json('answer'));
        $this->assertSame(['/help/start/login'], array_column($res->json('sources'), 'url'));
        $this->assertNotContains('Написати в підтримку', array_column($res->json('actions'), 'label'));
    }

    public function test_money_and_access_always_offer_a_human(): void
    {
        $this->ai('Підписку скасовують у [Скасування](/help/plus/cancel).');
        $token = app(ApiTokens::class)->issue(User::factory()->create(), 'android');
        $this->withToken($token)->postJson('/api/v1/site/help-assistant', ['question' => 'поверніть гроші за підписку'])
            ->assertOk()->assertJsonPath('ai', true)->assertJsonPath('actions.0.label', 'Написати в підтримку');
    }

    public function test_guest_is_led_to_contacts(): void
    {
        $this->postJson('/help-assistant', ['question' => 'рецепт борщу'])->assertOk()
            ->assertJsonPath('actions.0.href', '/help/support/contact');
        $this->postJson('/help-assistant', ['question' => 'як змінити пароль'])->assertOk()
            ->assertJsonPath('sources.0.url', '/help/start/login')->assertJsonPath('actions', []);
    }

    private function ai(string $answer): void
    {
        app(SiteSettings::class)->putSecret('ai_key', 'sk-ant-test-key');
        Http::fake(['api.anthropic.com/*' => fn () => Http::response(['content' => [['type' => 'text', 'text' => $answer]], 'stop_reason' => 'end_turn'])]);
    }
}
