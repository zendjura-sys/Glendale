<?php

namespace App\Services\Ai;

use App\Support\Settings\SiteSettings;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * ШІ з власним ключем сайту: Claude (Anthropic Messages API) або будь-який OpenAI-сумісний сервіс
 * (OpenAI, OpenRouter, Groq, локальна модель). Провайдер, ключ і модель — в адмінці «Інтеграції».
 * Короткі завдання: переписати текст, підсумок чату, опис, оцінка скарги, відповіді бота.
 */
class AiClient
{
    public const ANTHROPIC = 'anthropic';

    public const OPENAI = 'openai';

    /** Модель Claude за замовчуванням; адмін може вказати іншу. */
    public const DEFAULT_CLAUDE = 'claude-opus-5-5';

    public const DEFAULT_OPENAI = 'gpt-4o-mini';

    /**
     * Мовне правило для всіх запитів: ШІ пише людям від імені GameCon, тож текст має бути
     * грамотним. Приклади — справжні помилки помічника ефіру («кліпнути аудиторію», «Нашо ефір»).
     */
    public const LANGUAGE_RULES = <<<'TXT'

        Мова відповіді. Коли пишеш українською — пиши грамотною сучасною літературною українською, як редактор-носій мови:
        - без русизмів і калькувань з російської чи англійської (не «приймати участь», а «брати участь»; не «на протязі», а «протягом»; не «кліпнути аудиторію», а «запитати глядачів»);
        - лише справжні слова: не вигадуй слів і форм («підтапайтеся», «Чекани паваги», «Нашо» — помилки);
        - правильні відмінки й узгодження («перевірити чат і дані», а не «чат та даних»);
        - перевіряй кожне слово за правописом: «діалогу», а не «діалагу»; «прийнятність», а не «прийнятостя»;
        - природний живий тон, короткі речення, без канцеляриту й дослівного перекладу ідіом;
        - завершуй думку: кожне речення й поле має закінчуватися цілим реченням, а не обірваним «з тими, хто»;
        - дотримуйся чинного Українського правопису (2019). Перевіряй кличний відмінок («Олено», «Андрію»), керування («згідно з правилами», «відповідно до умов»), числівники («два гравці», «п’ять гравців»), апостроф і милозвучність у/в, і/й;
        - зберігай назви ігор, нікнейми, теги, бренди, дослівні цитати, код, URL й ідентифікатори. Мовні правила стосуються лише природного тексту. Формат завдання має пріоритет: не змінюй ключі JSON, службові значення, розмітку й короткі пошукові запити, не додавай до них пояснень чи крапок;
        - перед відповіддю перечитай текст і виправ орфографію, граматику й пунктуацію.
        TXT;

    /** Стеля для повтору обрізаної відповіді. */
    public const MAX_TOKENS = 8000;

    /** Тексти від цієї довжини йдуть на вичитку (proofread), коротші — ні. */
    public const PROOFREAD_FROM = 120;

    private const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

    private const ANTHROPIC_VERSION = '2026-10-21';

    /** Серверний запасний варіант Claude: якщо модель відмовить, той самий запит виконає рекомендована модель. */
    private const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

    /** Моделі Claude, що приймають fallbacks: "default" на Claude API. */
    private const FALLBACK_MODELS = ['claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-1', 'claude-sonnet-5-5'];

    public function __construct(private readonly SiteSettings $settings) {}

    public function configured(): bool
    {
        return $this->settings->secret('ai_key') !== null;
    }

    public function provider(): string
    {
        return $this->settings->get('ai_provider') === self::OPENAI ? self::OPENAI : self::ANTHROPIC;
    }

    /**
     * Профілі завдань: своя модель на тому самому ключі (порожньо — основна). Назва → підпис в адмінці.
     * У Groq/OpenRouter основна модель може не бачити картинок — тоді для «vision» вказують окрему.
     */
    public const TASKS = [
        'writer' => 'Редактор і описи (переписати текст, опис спільноти)',
        'summary' => 'Підсумок чату',
        'brief' => 'Зведення дня',
        'assistant' => 'Помічник по сайту',
        'teammates' => 'Підбір тімейтів',
        'family' => 'Помічник сім’ї (статут, ранги, звіти)',
        'support' => 'Чернетки відповідей у підтримці',
        'moderation' => 'Модерація (скарги, токсичність)',
        'bot' => 'ШІ-бот у чатах',
        'streams' => 'LiveCast / GameCast (чат, промо, підказки ведучому)',
        'vision' => 'Фото (перевірка зображень)',
        'cards' => 'Колекційні картки (ранги, персонажі, набори)',
        'cinema' => 'Кіно-добірки',
    ];

    /** Модель для завдання з TASKS; порожнє поле в адмінці — основна модель. */
    public function model(?string $task = null): string
    {
        $special = $task !== null ? trim((string) $this->settings->get('ai_model_'.$task)) : '';
        if ($special !== '') {
            return $special;
        }
        $model = trim((string) $this->settings->get('ai_model'));

        return $model !== '' ? $model : ($this->provider() === self::OPENAI ? self::DEFAULT_OPENAI : self::DEFAULT_CLAUDE);
    }

    /**
     * Один запит до моделі. Повертає текст відповіді.
     *
     * @param  list<array{role: 'user'|'assistant', content: string}>  $messages
     * @param  list<array{mime: string, data: string}>  $images  Картинки до останнього повідомлення (base64).
     *
     * @throws AiException
     */
    public function complete(string $system, array $messages, int $maxTokens = 1024, array $images = [], ?string $task = null): string
    {
        $task ??= $images !== [] ? 'vision' : null;
        $key = $this->settings->secret('ai_key');
        if ($key === null) {
            throw new AiException('ШІ не підключено: адміністрація ще не додала ключ.');
        }
        $system = rtrim($system)."\n".self::LANGUAGE_RULES;
        [$text, $cut] = $this->request($key, $system, $messages, $maxTokens, $images, $task);
        // Обрізана відповідь (вичерпано max_tokens) — один повтор із більшим запасом.
        if ($cut && $maxTokens < self::MAX_TOKENS) {
            [$text, $cut] = $this->request($key, $system, $messages, min($maxTokens * 2, self::MAX_TOKENS), $images, $task);
        }
        $text = trim($text);

        // Навіть після повтору обрізано — показуємо лише цілі речення, а не «…з тими, хто».
        return $cut ? self::wholeSentences($text) : $text;
    }

    /**
     * Вичитка готового тексту: окремий запит-коректор виправляє орфографію, граматику, відмінки
     * й русизми, не змінюючи змісту. Вимикається в адмінці («Вичитувати довгі тексти»).
     * Якщо ШІ недоступний або «переписав» текст замість вичитки — повертає оригінал.
     */
    public function proofread(string $text, ?string $task = 'writer'): string
    {
        $text = trim($text);
        if (mb_strlen($text) < self::PROOFREAD_FROM || ! $this->configured() || ! (bool) $this->settings->get('ai_proofread', true)) {
            return $text;
        }
        try {
            $fixed = $this->complete(
                'Ти — коректор української мови. Виправ у тексті лише орфографію, граматику, відмінки, узгодження, пунктуацію й русизми. '
                .'Не змінюй зміст, стиль, імена, нікі, назви, розмітку markdown, абзаци й довжину. Нічого не додавай і не пояснюй. '
                .'Поверни тільки виправлений текст.',
                [['role' => 'user', 'content' => $text]],
                min(self::MAX_TOKENS, 256 + (int) ceil(mb_strlen($text) * 1.2)),
                task: $task,
            );
        } catch (AiException) {
            return $text;
        }
        $fixed = trim(preg_replace('/^```[a-z]*\s*|\s*```$/u', '', $fixed) ?? $fixed);
        $ratio = mb_strlen($fixed) / max(1, mb_strlen($text));

        return $fixed !== '' && $ratio > 0.8 && $ratio < 1.2 ? $fixed : $text;
    }

    /**
     * Обрізати текст до останнього цілого речення (JSON не чіпаємо — його розбирає виклик).
     */
    public static function wholeSentences(string $text): string
    {
        $text = trim($text);
        if ($text === '' || str_starts_with($text, '{') || str_starts_with($text, '[') || str_starts_with($text, '```')) {
            return $text;
        }
        if (preg_match('/^.*[.!?…»)](?=\s|$)/su', $text, $m) === 1 && mb_strlen($m[0]) >= mb_strlen($text) / 3) {
            return rtrim($m[0]);
        }

        return rtrim($text, " ,;:—-\t\n").'…';
    }

    /**
     * @param  list<array{role: 'user'|'assistant', content: string}>  $messages
     * @param  list<array{mime: string, data: string}>  $images
     * @return array{0: string, 1: bool} Текст і чи обрізано його лімітом токенів.
     *
     * @throws AiException
     */
    private function request(string $key, string $system, array $messages, int $maxTokens, array $images, ?string $task): array
    {
        try {
            $result = $this->provider() === self::OPENAI
                ? $this->openai($key, $system, $messages, $maxTokens, $images, $this->model($task))
                : $this->anthropic($key, $system, $messages, $maxTokens, $images, $this->model($task));
        } catch (ConnectionException) {
            throw new AiException('ШІ зараз недоступний. Спробуйте трохи пізніше.');
        }
        Cache::increment('ai.requests.'.now()->format('Y-m-d'));

        return $result;
    }

    /** Перевірка ключа з адмінки. */
    public function test(): bool
    {
        try {
            return $this->complete('Answer with one word.', [['role' => 'user', 'content' => 'Say "ok".']], 32) !== '';
        } catch (AiException) {
            return false;
        }
    }

    /** Скільки запитів до ШІ сьогодні (для картки в адмінці). */
    public function today(): int
    {
        return (int) Cache::get('ai.requests.'.now()->format('Y-m-d'), 0);
    }

    /**
     * @param  list<array{role: 'user'|'assistant', content: string}>  $messages
     * @param  list<array{mime: string, data: string}>  $images
     * @return array{0: string, 1: bool}
     */
    private function anthropic(string $key, string $system, array $messages, int $maxTokens, array $images, string $model): array
    {
        $payload = [
            'model' => $model,
            'max_tokens' => $maxTokens,
            'system' => $system,
            'messages' => $this->withImages($messages, $images, fn (array $image) => [
                'type' => 'image',
                'source' => ['type' => 'base64', 'media_type' => $image['mime'], 'data' => $image['data']],
            ]),
        ];
        // Короткі завдання — мало роздумів (у моделей Claude 5 це регулюється effort);
        // довгі тексти (квента, статут) — середній рівень: менше помилок у слові й узгодженні.
        if (preg_match('/^claude-(opus|sonnet|haiku|fable)-5/', $model) === 1) {
            $payload['output_config'] = ['effort' => $maxTokens >= 1500 ? 'medium' : 'low'];
        }
        $headers = [
            'x-api-key' => $key,
            'anthropic-version' => self::ANTHROPIC_VERSION,
        ];
        if (in_array($model, self::FALLBACK_MODELS, true)) {
            $payload['fallbacks'] = 'default';
            $headers['anthropic-beta'] = self::FALLBACK_BETA;
        }

        $response = Http::withHeaders($headers)->acceptJson()->timeout(60)->post(self::ANTHROPIC_URL, $payload);
        $this->failOn($response);
        if ($response->json('stop_reason') === 'refusal') {
            throw new AiException('ШІ відмовився відповідати на цей запит.');
        }

        $text = collect((array) $response->json('content'))
            ->filter(fn ($block) => is_array($block) && ($block['type'] ?? null) === 'text')
            ->map(fn (array $block) => (string) ($block['text'] ?? ''))
            ->implode("\n");

        return [$text, $response->json('stop_reason') === 'max_tokens'];
    }

    /**
     * @param  list<array{role: 'user'|'assistant', content: string}>  $messages
     * @param  list<array{mime: string, data: string}>  $images
     * @return array{0: string, 1: bool}
     */
    private function openai(string $key, string $system, array $messages, int $maxTokens, array $images, string $model): array
    {
        $base = rtrim((string) ($this->settings->get('ai_base_url') ?: 'https://api.openai.com/v1'), '/');
        $response = Http::withToken($key)->acceptJson()->timeout(60)->post($base.'/chat/completions', [
            'model' => $model,
            'max_tokens' => $maxTokens,
            'messages' => [
                ['role' => 'system', 'content' => $system],
                ...$this->withImages($messages, $images, fn (array $image) => [
                    'type' => 'image_url',
                    'image_url' => ['url' => 'data:'.$image['mime'].';base64,'.$image['data']],
                ]),
            ],
        ]);
        $this->failOn($response);

        return [(string) $response->json('choices.0.message.content', ''), $response->json('choices.0.finish_reason') === 'length'];
    }

    /**
     * Картинки йдуть разом із текстом останнього повідомлення.
     *
     * @param  list<array{role: 'user'|'assistant', content: string}>  $messages
     * @param  list<array{mime: string, data: string}>  $images
     * @param  callable(array{mime: string, data: string}): array<string, mixed>  $block
     * @return list<array<string, mixed>>
     */
    private function withImages(array $messages, array $images, callable $block): array
    {
        if ($images === [] || $messages === []) {
            return $messages;
        }
        $last = array_pop($messages);
        $messages[] = [
            'role' => $last['role'],
            'content' => [...array_map($block, $images), ['type' => 'text', 'text' => $last['content']]],
        ];

        return $messages;
    }

    private function failOn(Response $response): void
    {
        if ($response->successful()) {
            return;
        }
        throw new AiException(match (true) {
            in_array($response->status(), [401, 403], true) => 'ШІ відхилив ключ. Перевірте його в адмінці.',
            $response->status() === 429 => 'ШІ перевантажений або вичерпано ліміт. Спробуйте за хвилину.',
            $response->status() >= 500 => 'ШІ зараз недоступний. Спробуйте трохи пізніше.',
            default => 'ШІ не зміг обробити запит.',
        }, $response->status());
    }
}
