<?php

namespace Tests\Feature;

use App\Services\Ai\AiClient;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Якість ШІ-текстів: обрізані відповіді, вичитка коректором, більше роздумів для довгих текстів. */
class AiQualityTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        app(SiteSettings::class)->putSecret('ai_key', 'sk-ant-test-key');
    }

    private static function reply(string $text, string $stop = 'end_turn'): array
    {
        return ['content' => [['type' => 'text', 'text' => $text]], 'stop_reason' => $stop];
    }

    public function test_cut_answer_is_retried_with_more_tokens(): void
    {
        Http::fake(['api.anthropic.com/*' => Http::sequence()
            ->push(self::reply('Тоні виріс біля доків і дружив з тими, хто', 'max_tokens'))
            ->push(self::reply('Тоні виріс біля доків. Він дружив з механіками.'))]);

        $text = app(AiClient::class)->complete('Пиши.', [['role' => 'user', 'content' => 'Квента']], 2000);

        $this->assertSame('Тоні виріс біля доків. Він дружив з механіками.', $text);
        Http::assertSentCount(2);
        Http::assertSent(fn (Request $r) => $r['max_tokens'] === 4000 && $r['output_config']['effort'] === 'medium');
    }

    public function test_still_cut_answer_ends_on_a_whole_sentence(): void
    {
        Http::fake(['api.anthropic.com/*' => Http::response(self::reply('Тоні виріс біля доків. Він дружив з тими, хто', 'max_tokens'))]);

        $text = app(AiClient::class)->complete('Пиши.', [['role' => 'user', 'content' => 'Квента']], 300);

        $this->assertSame('Тоні виріс біля доків.', $text);
        Http::assertSent(fn (Request $r) => $r['max_tokens'] === 300 && $r['output_config']['effort'] === 'low');
        $this->assertSame('Без крапки наприкінці…', AiClient::wholeSentences('Без крапки наприкінці,'));
        $this->assertSame('{"bio":"обрізано', AiClient::wholeSentences('{"bio":"обрізано'));
    }

    public function test_proofread_fixes_words_but_never_rewrites(): void
    {
        $draft = 'Тоні вчився діалагу з людьми й шукав прийнятостя серед механіків Палето-Бей, поки не відкрив власну майстерню біля доків.';
        $fixed = 'Тоні вчився діалогу з людьми й шукав прийняття серед механіків Палето-Бей, поки не відкрив власну майстерню біля доків.';
        Http::fake(['api.anthropic.com/*' => Http::sequence()
            ->push(self::reply($fixed))
            ->push(self::reply('Ось виправлений текст. '.str_repeat('Додаткова вигадка. ', 20)))]);
        $ai = app(AiClient::class);

        $this->assertSame($fixed, $ai->proofread($draft));
        Http::assertSent(fn (Request $r) => str_contains((string) $r['system'], 'коректор') && $r['messages'][0]['content'] === $draft);
        // Модель переписала текст замість вичитки — лишаємо оригінал.
        $this->assertSame($draft, $ai->proofread($draft));
        // Короткі тексти не вичитуємо.
        $this->assertSame('Коротко.', $ai->proofread('Коротко.'));
        Http::assertSentCount(2);
    }

    public function test_proofread_can_be_turned_off_in_admin(): void
    {
        Http::fake();
        app(SiteSettings::class)->put(['ai_proofread' => false]);
        $draft = str_repeat('Текст квенти без вичитки. ', 10);

        $this->assertSame(trim($draft), app(AiClient::class)->proofread($draft));
        Http::assertNothingSent();
    }

    public function test_openai_length_finish_is_treated_as_cut(): void
    {
        app(SiteSettings::class)->put(['ai_provider' => 'openai', 'ai_base_url' => 'https://openrouter.ai/api/v1', 'ai_model' => 'meta/llama']);
        Http::fake(['openrouter.ai/*' => Http::sequence()
            ->push(['choices' => [['message' => ['content' => 'Перше речення. Друге з тими, хто'], 'finish_reason' => 'length']]])
            ->push(['choices' => [['message' => ['content' => 'Перше речення. Друге речення ціле.'], 'finish_reason' => 'stop']]])]);

        $this->assertSame('Перше речення. Друге речення ціле.', app(AiClient::class)->complete('Пиши.', [['role' => 'user', 'content' => 'x']], 500));
        Http::assertSent(fn (Request $r) => $r['max_tokens'] === 1000);
    }
}
