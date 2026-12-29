<?php

namespace App\Services\Bots;

use App\Models\BotCommand;
use App\Models\BotInstall;
use App\Models\Conversation;
use App\Models\DeveloperApp;
use App\Models\Message;
use App\Models\User;
use App\Services\Ai\AiClient;
use App\Services\Developer\DeveloperPro;
use App\Services\Messenger;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Конструктор ботів без коду (для початківців). Бот працює на серверах GameCon: команди через «/» з відповіддю
 * (текст, картка, кнопки), кнопки з власною відповіддю, автовідповіді на слова, привітання після встановлення.
 * Dev Pro: більше команд і автовідповідей, випадкові варіанти, розклад постів, ШІ-відповіді.
 * Відповіді — ті самі об’єкти, що й у ботів з кодом (тип 4/7, embeds, components).
 */
class BotBuilder
{
    public const FREE = ['commands' => 10, 'keywords' => 10, 'schedule' => 0, 'filter' => 20];

    public const PRO = ['commands' => 50, 'keywords' => 50, 'schedule' => 10, 'filter' => 100];

    /** Фільтр слів: видалити повідомлення, або (Dev Pro) ще й тайм-аут на 5 хв, годину чи добу. */
    public const FILTER_ACTIONS = ['delete', 'timeout'];

    public const FILTER_MINUTES = [5, 60, 1440];

    public const MATCHES = ['contains', 'exact', 'starts'];

    /** Чернетка в пробному чаті: id кнопок стале, щоб натискання знайшло кнопку й до збереження. */
    private bool $draft = false;

    public function __construct(
        private readonly BotCommandRegistry $registry,
        private readonly BotMessages $messages,
        private readonly BotHub $hub,
    ) {}

    /** Бот зібраний у конструкторі й не має власного коду (Interactions Endpoint URL). */
    public static function active(DeveloperApp $app): bool
    {
        return (bool) ($app->bot_builder['enabled'] ?? false) && $app->interactions_url === null;
    }

    public function pro(DeveloperApp $app): bool
    {
        $owner = $app->relationLoaded('user') ? $app->user : User::query()->find($app->user_id);

        return $owner !== null && app(DeveloperPro::class)->has($owner, 'bots');
    }

    /** @return array{commands: int, keywords: int, schedule: int, filter: int} */
    public function limits(DeveloperApp $app): array
    {
        return $this->pro($app) ? self::PRO : self::FREE;
    }

    /**
     * Зберегти конструктор: перевірити, урізати до лімітів і синхронізувати команди «/».
     *
     * @param  array<string, mixed>  $raw
     * @return array<string, mixed>
     */
    public function save(DeveloperApp $app, array $raw): array
    {
        $this->draft = false;
        $pro = $this->pro($app);
        $limits = $this->limits($app);
        $commands = array_values(is_array($raw['commands'] ?? null) ? $raw['commands'] : []);
        $keywords = array_values(is_array($raw['keywords'] ?? null) ? $raw['keywords'] : []);
        $schedule = array_values(is_array($raw['schedule'] ?? null) ? $raw['schedule'] : []);
        foreach (['commands' => $commands, 'keywords' => $keywords, 'schedule' => $schedule] as $key => $list) {
            if (count($list) > $limits[$key]) {
                throw ValidationException::withMessages([$key => $limits[$key] === 0
                    ? 'Розклад постів — у GameCon Dev Pro.'
                    : "Без Dev Pro — до {$limits[$key]}. З Dev Pro — до ".self::PRO[$key].'.']);
            }
        }
        $config = [
            'enabled' => (bool) ($raw['enabled'] ?? false),
            'commands' => [],
            'keywords' => [],
            'schedule' => [],
            'welcome' => null,
            'filter' => $this->filter(is_array($raw['filter'] ?? null) ? $raw['filter'] : [], $limits['filter'], $pro),
        ];
        foreach ($commands as $i => $command) {
            $config['commands'][] = $this->command($command, "commands.{$i}", $pro);
        }
        foreach ($keywords as $i => $keyword) {
            $config['keywords'][] = $this->keyword($keyword, "keywords.{$i}", $pro);
        }
        foreach ($schedule as $i => $post) {
            $config['schedule'][] = $this->scheduled($post, "schedule.{$i}", $pro);
        }
        if (is_array($raw['welcome'] ?? null) && filled($raw['welcome']['content'] ?? null) || is_array($raw['welcome']['embed'] ?? null)) {
            $config['welcome'] = $this->reply($raw['welcome'], 'welcome', $pro, ephemeralAllowed: false);
        }
        // Команди «/» конструктора — глобальні команди бота (як PUT /applications/{id}/commands).
        $this->registry->overwrite($app, null, array_map(fn (array $c) => [
            'name' => $c['name'], 'description' => $c['description'], 'options' => $c['options'],
        ], $config['commands']));
        $app->forceFill(['bot_builder' => $config])->save();

        return $config;
    }

    /** @return array{name: string, description: string, options: list<array<string, mixed>>, reply: array<string, mixed>} */
    private function command(mixed $command, string $path, bool $pro): array
    {
        $command = is_array($command) ? $command : [];
        $options = [];
        foreach (array_slice(array_values(is_array($command['options'] ?? null) ? $command['options'] : []), 0, 5) as $option) {
            $options[] = [
                'name' => (string) ($option['name'] ?? ''),
                'description' => (string) ($option['description'] ?? ''),
                'type' => in_array((int) ($option['type'] ?? 3), [3, 4, 5, 6], true) ? (int) $option['type'] : 3,
                'required' => (bool) ($option['required'] ?? false),
            ];
        }
        $out = [
            'name' => mb_strtolower(trim((string) ($command['name'] ?? ''))),
            'description' => trim((string) ($command['description'] ?? '')),
            'options' => $options,
        ];
        $this->registry->validate($out, $path);

        return $out + ['reply' => $this->reply($command['reply'] ?? null, "{$path}.reply", $pro)];
    }

    /** @return array{text: string, match: string, reply: array<string, mixed>} */
    private function keyword(mixed $keyword, string $path, bool $pro): array
    {
        $keyword = is_array($keyword) ? $keyword : [];
        $text = trim((string) ($keyword['text'] ?? ''));
        if ($text === '' || mb_strlen($text) > 100) {
            throw ValidationException::withMessages(["{$path}.text" => 'Слово чи фраза — від 1 до 100 символів.']);
        }

        return [
            'text' => $text,
            'match' => in_array($keyword['match'] ?? '', self::MATCHES, true) ? (string) $keyword['match'] : 'contains',
            'reply' => $this->reply($keyword['reply'] ?? null, "{$path}.reply", $pro),
        ];
    }

    /** @return array{every: string, weekday: int, time: string, reply: array<string, mixed>} */
    private function scheduled(mixed $post, string $path, bool $pro): array
    {
        $post = is_array($post) ? $post : [];
        $time = (string) ($post['time'] ?? '');
        if (! preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $time)) {
            throw ValidationException::withMessages(["{$path}.time" => 'Час у форматі ГГ:ХХ.']);
        }

        return [
            'every' => ($post['every'] ?? 'daily') === 'weekly' ? 'weekly' : 'daily',
            'weekday' => max(1, min(7, (int) ($post['weekday'] ?? 1))),
            'time' => $time,
            'reply' => $this->reply($post['reply'] ?? null, "{$path}.reply", $pro, ephemeralAllowed: false),
        ];
    }

    /**
     * Пробний чат: як бот відповість на це, поки нічого не збережено. Недороблені частини чернетки не заважають —
     * вони лише потрапляють у issues. ШІ не викликаємо: квота лишається на справжні розмови.
     *
     * @param  array<string, mixed>  $raw  чернетка конструктора
     * @param  array{kind: string, text?: string|null}  $input  text — повідомлення, button — id кнопки, welcome, schedule — номер поста
     * @return array{status: string, note: string|null, reply: array<string, mixed>|null, issues: array<string, string>}
     */
    public function simulate(DeveloperApp $app, array $raw, array $input, User $user): array
    {
        $this->draft = true;
        $pro = $this->pro($app);
        $limits = $this->limits($app);
        $issues = [];
        $draft = ['commands' => [], 'keywords' => [], 'schedule' => [], 'welcome' => null, 'filter' => null];
        $try = function (string $path, callable $make) use (&$issues) {
            try {
                return $make();
            } catch (ValidationException $e) {
                foreach ($e->errors() as $key => $messages) {
                    $issues[(string) $key] = (string) ($messages[0] ?? '');
                }

                return null;
            }
        };
        foreach (['commands' => $this->command(...), 'keywords' => $this->keyword(...), 'schedule' => $this->scheduled(...)] as $key => $make) {
            $list = array_values(is_array($raw[$key] ?? null) ? $raw[$key] : []);
            foreach (array_slice($list, 0, $limits[$key]) as $i => $item) {
                $draft[$key][$i] = $try("{$key}.{$i}", fn () => $make($item, "{$key}.{$i}", $pro));
            }
        }
        if (is_array($raw['welcome'] ?? null)) {
            $draft['welcome'] = $try('welcome', fn () => $this->reply($raw['welcome'], 'welcome', $pro, ephemeralAllowed: false));
        }
        $draft['filter'] = $try('filter', fn () => $this->filter(is_array($raw['filter'] ?? null) ? $raw['filter'] : [], $limits['filter'], $pro));
        $names = array_count_values(array_filter(array_map(fn ($c) => $c['name'] ?? null, $draft['commands'])));
        foreach ($draft['commands'] as $i => $command) {
            if ($command !== null && $names[$command['name']] > 1) {
                $issues["commands.{$i}.name"] = 'Назви команд не повторюються.';
            }
        }

        $vars = ['server' => 'Моя група', 'channel' => 'загальний'] + $this->variables([], $user);
        $done = fn (string $status, ?string $note = null, ?array $reply = null) => ['status' => $status, 'note' => $note, 'reply' => $reply, 'issues' => $issues];
        $answer = fn (array $reply, array $vars, bool $update = false) => $done('reply', null, [
            ...$this->render($app, $reply, $vars, preview: true),
            'ephemeral' => (bool) ($reply['ephemeral'] ?? false), 'ai' => $pro && (bool) ($reply['ai'] ?? false), 'update' => $update,
        ]);
        $text = trim((string) ($input['text'] ?? ''));
        if ($input['kind'] === 'welcome') {
            return is_array($draft['welcome']) ? $answer($draft['welcome'], $vars) : $done('none', 'Привітання порожнє: додайте текст або картку.');
        }
        if ($input['kind'] === 'schedule') {
            $post = $draft['schedule'][(int) $text] ?? null;

            return $post !== null ? $answer($post['reply'], $vars) : $done('none', 'Пост ще не готовий: заповніть час і текст.');
        }
        if ($input['kind'] === 'button') {
            $button = $this->findButton(array_map(fn ($part) => is_array($part) && array_is_list($part) ? array_filter($part) : $part, $draft), 'gcb:'.$text);

            return $button !== null ? $answer($button['reply'], $vars, (bool) $button['update']) : $done('none', 'Відповідь цієї кнопки порожня.');
        }
        if ($text === '') {
            return $done('idle');
        }
        $lower = mb_strtolower($text);
        $banned = is_array($draft['filter']) ? $this->bannedWord($draft['filter']['words'], $lower) : null;
        if ($banned !== null) {
            return $done('deleted', $draft['filter']['action'] === 'timeout'
                ? "Бот видалить це повідомлення й заборонить писати на {$draft['filter']['minutes']} хв: слово «{$banned}» у фільтрі."
                : "Бот видалить це повідомлення: слово «{$banned}» у фільтрі.");
        }
        if (preg_match('/^\/([-_\p{Ll}\p{N}]{1,32})(?:\s+(.*))?$/su', $text, $m) === 1) {
            $command = collect($draft['commands'])->filter()->firstWhere('name', $m[1]);
            if ($command === null) {
                return $done('none', "Команди /{$m[1]} немає.");
            }
            $model = new BotCommand(['name' => $command['name'], 'description' => $command['description'], 'options' => $command['options']]);
            $resolved = $try('input', fn () => $this->registry->resolveOptions($model, BotCommandRegistry::valuesFromText($model, $m[2] ?? '')));
            if ($resolved === null) {
                $note = $issues['input'] ?? array_values(array_filter($issues, fn ($k) => str_starts_with($k, 'options'), ARRAY_FILTER_USE_KEY))[0] ?? 'Перевірте параметри команди.';

                return $done('none', $note);
            }
            foreach ($resolved['options'] as $option) {
                $vars['option:'.$option['name']] = $option['type'] === 6
                    ? (isset($resolved['users'][(int) $option['value']]) ? $resolved['users'][(int) $option['value']]->name : (string) $option['value'])
                    : (is_bool($option['value']) ? ($option['value'] ? 'так' : 'ні') : (string) $option['value']);
            }

            return $answer($command['reply'], $vars);
        }
        foreach (array_filter($draft['keywords']) as $keyword) {
            if ($this->matches($keyword, $lower)) {
                return $answer($keyword['reply'], $vars);
            }
        }

        return $done('none', 'Бот промовчить: це не команда й не схоже на жодну автовідповідь.');
    }

    /** @param  array{text: string, match: string}  $keyword */
    private function matches(array $keyword, string $text): bool
    {
        $needle = mb_strtolower($keyword['text']);

        return match ($keyword['match']) {
            'exact' => $text === $needle,
            'starts' => str_starts_with($text, $needle),
            default => str_contains($text, $needle),
        };
    }

    /** @param  list<string>  $words */
    private function bannedWord(array $words, string $text): ?string
    {
        foreach ($words as $word) {
            if (preg_match('/(?<![\p{L}\p{N}])'.preg_quote((string) $word, '/').'(?![\p{L}\p{N}])/u', $text) === 1) {
                return (string) $word;
            }
        }

        return null;
    }

    /**
     * Фільтр слів: список (до ліміту), дія й строк тайм-ауту.
     *
     * @param  array<string, mixed>  $raw
     * @return array{words: list<string>, action: string, minutes: int, notice: bool}
     */
    private function filter(array $raw, int $limit, bool $pro): array
    {
        $words = [];
        foreach (is_array($raw['words'] ?? null) ? $raw['words'] : [] as $word) {
            $word = mb_strtolower(trim((string) $word));
            if ($word === '') {
                continue;
            }
            if (mb_strlen($word) > 50) {
                throw ValidationException::withMessages(['filter.words' => 'Слово чи фраза у фільтрі — до 50 символів.']);
            }
            $words[$word] = true;
        }
        if (count($words) > $limit) {
            throw ValidationException::withMessages(['filter.words' => 'Без Dev Pro — до '.self::FREE['filter'].' слів у фільтрі. З Dev Pro — до '.self::PRO['filter'].'.']);
        }
        $action = in_array($raw['action'] ?? '', self::FILTER_ACTIONS, true) ? (string) $raw['action'] : 'delete';
        if ($action === 'timeout' && ! $pro) {
            throw ValidationException::withMessages(['filter.action' => 'Тайм-аут за заборонені слова — у GameCon Dev Pro.']);
        }

        return [
            'words' => array_keys($words),
            'action' => $action,
            'minutes' => in_array((int) ($raw['minutes'] ?? 0), self::FILTER_MINUTES, true) ? (int) $raw['minutes'] : 5,
            'notice' => (bool) ($raw['notice'] ?? true),
        ];
    }

    /**
     * Одна відповідь: текст (зі змінними), картка, до 5 кнопок; Dev Pro — випадкові варіанти й ШІ.
     *
     * @return array<string, mixed>
     */
    private function reply(mixed $raw, string $path, bool $pro, bool $ephemeralAllowed = true, int $depth = 0): array
    {
        $raw = is_array($raw) ? $raw : [];
        $content = trim((string) ($raw['content'] ?? ''));
        $variants = array_values(array_filter(array_map(fn ($v) => trim((string) $v), is_array($raw['variants'] ?? null) ? $raw['variants'] : []), fn (string $v) => $v !== ''));
        $ai = (bool) ($raw['ai'] ?? false);
        if (($variants !== [] || $ai) && ! $pro) {
            throw ValidationException::withMessages([$path => 'Випадкові варіанти й ШІ-відповіді — у GameCon Dev Pro.']);
        }
        if (mb_strlen($content) > BotMessages::CONTENT_MAX || count($variants) > 10) {
            throw ValidationException::withMessages([$path => 'Текст — до 2000 символів, варіантів — до 10.']);
        }
        $embed = null;
        if (is_array($raw['embed'] ?? null) && (filled($raw['embed']['title'] ?? null) || filled($raw['embed']['description'] ?? null))) {
            $embed = $this->messages->embeds([[
                'title' => $raw['embed']['title'] ?? null,
                'description' => $raw['embed']['description'] ?? null,
                'url' => $raw['embed']['url'] ?? null,
                'color' => is_string($raw['embed']['color'] ?? null) && preg_match('/^#?[0-9a-f]{6}$/i', $raw['embed']['color']) ? (int) hexdec(ltrim($raw['embed']['color'], '#')) : (is_numeric($raw['embed']['color'] ?? null) ? (int) $raw['embed']['color'] : null),
                'image' => filled($raw['embed']['image'] ?? null) ? ['url' => $raw['embed']['image']] : null,
            ]])[0] ?? null;
        }
        $buttons = [];
        foreach (array_slice(array_values(is_array($raw['buttons'] ?? null) ? $raw['buttons'] : []), 0, 5) as $j => $button) {
            $label = trim((string) ($button['label'] ?? ''));
            if ($label === '' || mb_strlen($label) > 80) {
                throw ValidationException::withMessages(["{$path}.buttons.{$j}.label" => 'Напис кнопки — від 1 до 80 символів.']);
            }
            $url = trim((string) ($button['url'] ?? ''));
            if ($url !== '') {
                if (! str_starts_with($url, 'https://') || filter_var($url, FILTER_VALIDATE_URL) === false) {
                    throw ValidationException::withMessages(["{$path}.buttons.{$j}.url" => 'Посилання — лише https://.']);
                }
                $buttons[] = ['label' => $label, 'style' => 5, 'url' => $url];

                continue;
            }
            if ($depth > 0) {
                throw ValidationException::withMessages(["{$path}.buttons.{$j}" => 'У відповіді на кнопку — лише кнопки-посилання.']);
            }
            $id = preg_match('/^[a-z0-9]{6,16}$/', (string) ($button['id'] ?? '')) ? (string) $button['id'] : ($this->draft ? substr(md5($path.$j.$label), 0, 10) : Str::lower(Str::random(10)));
            $buttons[] = [
                'label' => $label,
                'style' => in_array((int) ($button['style'] ?? 1), [1, 2, 3, 4], true) ? (int) ($button['style'] ?? 1) : 1,
                'id' => $id,
                // Замінити повідомлення з кнопкою (тип 7) чи відповісти новим (тип 4).
                'update' => (bool) ($button['update'] ?? false),
                'reply' => $this->reply($button['reply'] ?? null, "{$path}.buttons.{$j}.reply", $pro, $ephemeralAllowed, $depth + 1),
            ];
        }
        if ($content === '' && $variants === [] && $embed === null && ! $ai) {
            throw ValidationException::withMessages([$path => 'Відповідь порожня: додайте текст або картку.']);
        }

        return [
            'content' => $content,
            'variants' => $variants,
            'ai' => $ai,
            'ephemeral' => $ephemeralAllowed && (bool) ($raw['ephemeral'] ?? false),
            'embed' => $embed,
            'buttons' => $buttons,
        ];
    }

    /**
     * Відповідь на взаємодію (замість коду розробника).
     *
     * @param  array<string, mixed>  $payload  Interaction
     * @return array<string, mixed>|null
     */
    public function respond(DeveloperApp $app, array $payload, User $user): ?array
    {
        $config = $app->bot_builder ?? [];
        $data = $payload['data'] ?? [];
        $vars = $this->variables($payload, $user);
        if ((int) $payload['type'] === 2) {
            $commands = array_slice($config['commands'] ?? [], 0, $this->limits($app)['commands']);
            foreach ($commands as $command) {
                if ($command['name'] === ($data['name'] ?? null)) {
                    foreach ($data['options'] ?? [] as $option) {
                        $vars['option:'.$option['name']] = $option['type'] === 6
                            ? (string) ($data['resolved']['users'][$option['value']]['global_name'] ?? '')
                            : (is_bool($option['value']) ? ($option['value'] ? 'так' : 'ні') : (string) $option['value']);
                    }

                    return ['type' => BotInteractions::CHANNEL_MESSAGE, 'data' => $this->render($app, $command['reply'], $vars, $this->prompt($data))];
                }
            }

            return null;
        }
        $button = $this->findButton($config, (string) ($data['custom_id'] ?? ''));
        if ($button === null) {
            return null;
        }

        return [
            'type' => $button['update'] ? BotInteractions::UPDATE_MESSAGE : BotInteractions::CHANNEL_MESSAGE,
            'data' => $this->render($app, $button['reply'], $vars, $button['label']),
        ];
    }

    /**
     * Фільтр слів, потім автовідповідь на повідомлення людини в каналі бота (не частіше разу на 3 с у бесіді).
     *
     * @return bool повідомлення видалено фільтром
     */
    public function onMessage(DeveloperApp $app, BotInstall $install, Conversation $conversation, Message $message, User $author): bool
    {
        $text = mb_strtolower(trim((string) $message->body));
        if ($text === '') {
            return false;
        }
        if ($this->filtered($app, $install, $conversation, $message, $author, $text)) {
            return true;
        }
        if (str_starts_with($text, '/') || ! $install->can(BotPermissions::SEND_MESSAGES)) {
            return false;
        }
        $keywords = array_slice($app->bot_builder['keywords'] ?? [], 0, $this->limits($app)['keywords']);
        foreach ($keywords as $keyword) {
            if (! $this->matches($keyword, $text)) {
                continue;
            }
            if (! Cache::add("bots:kw:{$app->id}:{$conversation->id}", 1, 3)) {
                return false;
            }
            $vars = $this->variables(['channel' => BotObjects::channel($conversation, $this->hub), 'guild_id' => $install->target_type !== 'user' ? 'x' : null], $author, $install);
            $this->post($app, $install, $conversation, $keyword['reply'], $vars, (string) $message->body, $message->id);

            return false;
        }

        return false;
    }

    /** Заборонене слово: видалити (MANAGE_MESSAGES), за Dev Pro — ще й тайм-аут (MODERATE_MEMBERS). Адмінів не чіпає. */
    private function filtered(DeveloperApp $app, BotInstall $install, Conversation $conversation, Message $message, User $author, string $text): bool
    {
        $filter = $app->bot_builder['filter'] ?? null;
        if (! is_array($filter) || ($filter['words'] ?? []) === [] || $install->target_type === 'user' || ! $install->can(BotPermissions::MANAGE_MESSAGES)) {
            return false;
        }
        $hit = $this->bannedWord(array_slice(array_values($filter['words']), 0, $this->limits($app)['filter']), $text);
        $moderation = app(BotModeration::class);
        if ($hit === null || $moderation->protected($install, $author)) {
            return false;
        }
        app(Messenger::class)->deleteByBot($message);
        $timeout = ($filter['action'] ?? 'delete') === 'timeout' && $this->pro($app) && $install->can(BotPermissions::MODERATE_MEMBERS);
        if ($timeout) {
            $moderation->timeout($install, $author, now()->addMinutes((int) ($filter['minutes'] ?? 5)), 'заборонене слово', $conversation);
        } else {
            if ((bool) ($filter['notice'] ?? true)) {
                app(Messenger::class)->noticeByBot($conversation, $app, "прибрав повідомлення {$author->name}: заборонене слово");
            }
            $moderation->log($install, 'filter', $author, 'прибрав повідомлення із забороненим словом', $hit);
        }

        return true;
    }

    /** Привітання після встановлення — у перший канал групи чи в ЛС. */
    public function welcome(DeveloperApp $app, BotInstall $install, User $actor): void
    {
        $reply = $app->bot_builder['welcome'] ?? null;
        $channel = $this->hub->channels($install)->first();
        if (! self::active($app) || ! is_array($reply) || $channel === null || ! $install->can(BotPermissions::SEND_MESSAGES)) {
            return;
        }
        $this->post($app, $install, $channel, $reply, $this->variables(['guild_id' => $install->target_type !== 'user' ? 'x' : null], $actor, $install), '');
    }

    /** Розклад постів (Dev Pro): щохвилини, час — київський. */
    public function runSchedule(): int
    {
        $now = now('Europe/Kyiv');
        $sent = 0;
        DeveloperApp::query()->where('bot_enabled', true)->whereNull('blocked_at')->whereNull('interactions_url')->whereNotNull('bot_builder')->each(function (DeveloperApp $app) use ($now, &$sent) {
            $posts = $app->bot_builder['schedule'] ?? [];
            if (! self::active($app) || $posts === [] || ! $this->pro($app)) {
                return;
            }
            foreach ($posts as $i => $post) {
                $due = $post['time'] === $now->format('H:i') && ($post['every'] === 'daily' || (int) $post['weekday'] === $now->dayOfWeekIso);
                if (! $due || ! Cache::add("bots:sched:{$app->id}:{$i}:".$now->format('YmdHi'), 1, 120)) {
                    continue;
                }
                foreach ($app->botInstalls()->get() as $install) {
                    $channel = $this->hub->channels($install)->first();
                    if ($channel !== null && $install->can(BotPermissions::SEND_MESSAGES)) {
                        rescue(fn () => $this->post($app, $install, $channel, $post['reply'], $this->variables(['guild_id' => $install->target_type !== 'user' ? 'x' : null], null, $install), ''), report: true);
                        $sent++;
                    }
                }
            }
        });

        return $sent;
    }

    /**
     * @param  array<string, mixed>  $reply
     * @param  array<string, string>  $vars
     */
    private function post(DeveloperApp $app, BotInstall $install, Conversation $conversation, array $reply, array $vars, string $prompt, ?int $replyTo = null): void
    {
        $built = $this->messages->build($app, $this->render($app, $reply, $vars, $prompt), $install->permissions | BotPermissions::EMBED_LINKS);
        app(Messenger::class)->sendFromBot($conversation, $built + ['reply_to_id' => $replyTo]);
        if ($replyTo !== null) {
            BotStats::hit($app->id, 'auto_replies');
        }
    }

    /**
     * Відповідь конструктора → дані повідомлення (content, embeds, components, flags).
     *
     * @param  array<string, mixed>  $reply
     * @param  array<string, string>  $vars
     * @return array<string, mixed>
     */
    public function render(DeveloperApp $app, array $reply, array $vars, string $prompt = '', bool $preview = false): array
    {
        $pro = $this->pro($app);
        $content = $reply['content'] ?? '';
        if ($pro && ($reply['variants'] ?? []) !== []) {
            $content = (string) collect([$content, ...$reply['variants']])->filter()->random();
        }
        if ($pro && ! $preview && ($reply['ai'] ?? false)) {
            $content = $this->ai($app, $content, $prompt) ?? $content;
        }
        $content = $this->fill($content, $vars);
        $embeds = [];
        if (is_array($reply['embed'] ?? null)) {
            $embed = $reply['embed'];
            foreach (['title', 'description'] as $key) {
                if (isset($embed[$key])) {
                    $embed[$key] = $this->fill((string) $embed[$key], $vars);
                }
            }
            $embeds[] = $embed;
        }
        $components = [];
        if (($reply['buttons'] ?? []) !== []) {
            $components[] = ['type' => 1, 'components' => array_map(fn (array $b) => isset($b['url'])
                ? ['type' => 2, 'style' => 5, 'label' => $b['label'], 'url' => $b['url']]
                : ['type' => 2, 'style' => $b['style'], 'label' => $b['label'], 'custom_id' => 'gcb:'.$b['id']], $reply['buttons'])];
        }

        return array_filter([
            'content' => $content,
            'embeds' => $embeds,
            'components' => $components,
            'flags' => ($reply['ephemeral'] ?? false) ? BotInteractions::EPHEMERAL : null,
        ], fn ($v) => $v !== null);
    }

    /**
     * Змінні: {user}, {user.name}, {server}, {channel}, {date}, {option:назва}.
     *
     * @param  array<string, mixed>  $payload
     * @return array<string, string>
     */
    private function variables(array $payload, ?User $user, ?BotInstall $install = null): array
    {
        $server = 'особисті повідомлення';
        if (($payload['guild_id'] ?? null) !== null) {
            $installModel = $install ?? (isset($payload['guild_id']) && ($parsed = BotObjects::parseGuild((string) $payload['guild_id'])) !== null
                ? BotInstall::query()->where('target_type', $parsed[0])->where('target_id', $parsed[1])->first() : null);
            $server = $installModel !== null ? (string) ($this->hub->installPayload($installModel)['name'] ?? '') : '';
        }

        return [
            'user' => $user !== null ? $user->name : 'всім',
            'user.name' => $user !== null ? '@'.$user->username : '',
            'server' => $server,
            'channel' => (string) ($payload['channel']['name'] ?? ''),
            'date' => now('Europe/Kyiv')->format('d.m.Y'),
        ];
    }

    /** @param  array<string, string>  $vars */
    private function fill(string $text, array $vars): string
    {
        // {random:1-6} — випадкове число, {pick:так|ні} — випадковий варіант (без Dev Pro).
        $text = (string) preg_replace_callback('/\{random:(\d{1,7})-(\d{1,7})\}/', function (array $m) {
            [$min, $max] = [(int) $m[1], (int) $m[2]];

            return (string) ($min <= $max ? random_int($min, $max) : random_int($max, $min));
        }, $text);
        $text = (string) preg_replace_callback('/\{pick:([^{}]{1,300})\}/u', function (array $m) {
            $options = array_values(array_filter(array_map('trim', explode('|', $m[1])), fn (string $o) => $o !== ''));

            return $options === [] ? '' : $options[array_rand($options)];
        }, $text);

        return (string) preg_replace_callback('/\{([a-z.]+(?::[-_\p{Ll}\p{N}]+)?)\}/u', fn ($m) => $vars[$m[1]] ?? $m[0], $text);
    }

    /** @param  array<string, mixed>  $data */
    private function prompt(array $data): string
    {
        return '/'.($data['name'] ?? '').' '.implode(' ', array_map(fn ($o) => is_scalar($o['value'] ?? null) ? (string) $o['value'] : '', $data['options'] ?? []));
    }

    /** ШІ-відповідь (Dev Pro): текст відповіді — інструкція для ШІ. Квота — місячна квота власника. */
    private function ai(DeveloperApp $app, string $instruction, string $prompt): ?string
    {
        $owner = $app->relationLoaded('user') ? $app->user : User::query()->find($app->user_id);
        $pro = app(DeveloperPro::class);
        if ($owner === null || ! app(AiClient::class)->configured() || ! $pro->takeAi($owner)) {
            return null;
        }
        try {
            $system = 'Ти бот «'.Str::limit($app->botName(), 40).'» у GameCon. Відповідай коротко (до 1500 символів) українською. Інструкція власника: '.Str::limit($instruction, 1000);

            return Str::limit(app(AiClient::class)->complete($system, [['role' => 'user', 'content' => Str::limit($prompt ?: 'Привітайся.', 1500)]], 600, [], 'developers'), 1900);
        } catch (Throwable $e) {
            Log::info('bots: builder ai failed', ['app' => $app->id, 'error' => Str::limit($e->getMessage(), 200)]);

            return null;
        }
    }

    /**
     * @param  array<string, mixed>  $config
     * @return array<string, mixed>|null
     */
    private function findButton(array $config, string $customId): ?array
    {
        if (! str_starts_with($customId, 'gcb:')) {
            return null;
        }
        $id = substr($customId, 4);
        $replies = [
            ...array_column($config['commands'] ?? [], 'reply'),
            ...array_column($config['keywords'] ?? [], 'reply'),
            ...array_column($config['schedule'] ?? [], 'reply'),
            ...(is_array($config['welcome'] ?? null) ? [$config['welcome']] : []),
        ];
        foreach ($replies as $reply) {
            foreach ($reply['buttons'] ?? [] as $button) {
                if (($button['id'] ?? null) === $id) {
                    return $button;
                }
            }
        }

        return null;
    }
}
