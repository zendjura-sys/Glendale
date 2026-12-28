<?php

namespace App\Http\Controllers\Developer;

use App\Http\Controllers\Controller;
use App\Http\Middleware\AuthenticateAppKey;
use App\Models\DeveloperApp;
use App\Services\Bots\BotBuilder;
use App\Services\Bots\BotCatalog;
use App\Services\Bots\BotHub;
use App\Services\Bots\BotInteractions;
use App\Services\Bots\BotPermissions;
use App\Services\Bots\BotSandbox;
use App\Services\Bots\BotStats;
use App\Services\Bots\BotTemplates;
use App\Services\Developer\DeveloperWebhooks;
use App\Services\Developer\OAuthServer;
use App\Support\Net\PublicUrl;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * Бот застосунку в порталі розробника: два шляхи — конструктор без коду (початківцям) або власний код
 * на своєму сервері через Interactions Endpoint URL і вебхук подій (профі).
 */
class DeveloperBotController extends Controller
{
    /** Що можна надіслати боту в пробному чаті. */
    private const INPUTS = ['text', 'button', 'welcome', 'schedule'];

    /** Документація для профі: REST API, взаємодії, події, приклади коду, розміщення на VDS. */
    public function docs(): Response
    {
        app(Plugins::class)->ensure('developers');
        app(Plugins::class)->ensure('gc_bots');

        return Inertia::render('developers/bots', [
            'base' => url('/'),
            'permissions' => array_map(fn (array $p) => ['bit' => (string) $p['bit'], 'label' => $p['label']], BotPermissions::describe(BotPermissions::all())),
            'default_permissions' => (string) BotPermissions::DEFAULT,
            'events' => array_filter(DeveloperWebhooks::EVENTS, fn (string $key) => strtoupper($key) === $key, ARRAY_FILTER_USE_KEY),
            'limits' => ['free' => BotBuilder::FREE, 'pro' => BotBuilder::PRO, 'app' => AuthenticateAppKey::PER_MINUTE],
            'templates' => app(BotTemplates::class)->code(),
            'examples' => app(BotTemplates::class)->builder(),
        ]);
    }

    /** Стартовий проєкт бота (.zip): Node.js, Python чи PHP. */
    public function template(string $key, BotTemplates $templates): BinaryFileResponse
    {
        app(Plugins::class)->ensure('developers');
        app(Plugins::class)->ensure('gc_bots');

        return response()->download($templates->zip($key), "gamecon-bot-{$key}.zip", ['Content-Type' => 'application/zip'])->deleteFileAfterSend();
    }

    /** Шаблони конструктора (JSON для кнопки «Почати з шаблону»). */
    public function builderTemplates(BotTemplates $templates): JsonResponse
    {
        app(Plugins::class)->ensure('developers');
        app(Plugins::class)->ensure('gc_bots');

        return response()->json(['templates' => $templates->builder()]);
    }

    public function update(Request $request, DeveloperApp $app, BotInteractions $interactions, PublicUrl $urls): RedirectResponse
    {
        $this->mine($request, $app);
        $data = $request->validate([
            'enabled' => ['required', 'boolean'],
            'name' => ['nullable', 'string', 'min:2', 'max:40'],
            'public' => ['required', 'boolean'],
            'interactions_url' => ['nullable', 'string', 'max:500', 'url:https'],
            'message_content' => ['required', 'boolean'],
            'listed' => ['sometimes', 'boolean'],
            'description' => ['nullable', 'string', 'max:300'],
            'category' => ['nullable', 'string', Rule::in(array_keys(BotCatalog::CATEGORIES))],
        ]);
        // Приватний бот у каталозі не показується: вимикаємо показ разом із «Публічний».
        $listed = (bool) ($data['listed'] ?? $app->bot_listed) && $data['public'];
        $description = trim((string) (array_key_exists('description', $data) ? $data['description'] : $app->bot_description));
        $category = array_key_exists('category', $data) ? $data['category'] : $app->bot_category;
        if ($listed && (mb_strlen($description) < BotCatalog::DESCRIPTION_MIN || $category === null)) {
            throw ValidationException::withMessages(['listed' => 'Для каталогу потрібні опис (від '.BotCatalog::DESCRIPTION_MIN.' символів) і категорія.']);
        }
        $url = trim((string) ($data['interactions_url'] ?? ''));
        if ($url !== '' && $url !== $app->interactions_url) {
            if (! $urls->allowed($url, ['https'])) {
                throw ValidationException::withMessages(['interactions_url' => 'Потрібна публічна адреса https:// вашого сервера.']);
            }
            // Адресу зберігаємо, лише якщо вона відповіла на PING з правильним підписом.
            if (! $interactions->verifyEndpoint($app, $url)) {
                throw ValidationException::withMessages(['interactions_url' => 'Адреса не відповіла {"type":1} на перевірочний PING. Перевірте підпис і спробуйте ще раз.']);
            }
        }
        $app->forceFill([
            'bot_enabled' => $data['enabled'],
            'bot_name' => filled($data['name'] ?? null) ? trim($data['name']) : null,
            'bot_public' => $data['public'],
            'interactions_url' => $url !== '' ? $url : null,
            'bot_message_content' => $data['message_content'],
            'bot_listed' => $listed,
            'bot_description' => $description !== '' ? $description : null,
            'bot_category' => $category,
        ])->save();
        if ($app->bot_enabled) {
            $interactions->ensureKeys($app);
        }
        Log::info('developer.app.bot', ['by' => $request->user()->id, 'app' => $app->id, 'enabled' => $app->bot_enabled, 'endpoint' => $url !== '']);

        return back()->with('success', $app->bot_enabled && $app->bot_token === null
            ? 'Бота збережено. Створіть токен бота, щоб він міг працювати через API.'
            : 'Бота збережено.');
    }

    public function avatar(Request $request, DeveloperApp $app): RedirectResponse
    {
        $this->mine($request, $app);
        $request->validate(['avatar' => ['required', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048', 'dimensions:min_width=64,min_height=64']]);
        $old = $app->bot_avatar_path;
        $app->forceFill(['bot_avatar_path' => $request->file('avatar')->store('bots', 'public')])->save();
        if ($old !== null) {
            Storage::disk('public')->delete($old);
        }
        Log::info('developer.app.bot_avatar', ['by' => $request->user()->id, 'app' => $app->id]);

        return back()->with('success', 'Аватар бота оновлено.');
    }

    public function builder(Request $request, DeveloperApp $app, BotBuilder $builder): RedirectResponse
    {
        $this->mine($request, $app);
        $request->validate([
            'enabled' => ['required', 'boolean'],
            'commands' => ['array'],
            'keywords' => ['array'],
            'schedule' => ['array'],
            'welcome' => ['nullable', 'array'],
            'filter' => ['nullable', 'array'],
        ]);
        $config = $builder->save($app, $request->only(['enabled', 'commands', 'keywords', 'schedule', 'welcome', 'filter']));
        if ($config['enabled'] && ! $app->bot_enabled) {
            $app->forceFill(['bot_enabled' => true])->save();
        }
        Log::info('developer.app.bot_builder', ['by' => $request->user()->id, 'app' => $app->id, 'commands' => count($config['commands']), 'keywords' => count($config['keywords'])]);

        return back()->with('success', $app->interactions_url !== null && $config['enabled']
            ? 'Конструктор збережено. Поки задано Interactions Endpoint URL, команди обробляє ваш код.'
            : 'Конструктор збережено.');
    }

    /** Пробний чат конструктора: відповідь бота на чернетку, без збереження. */
    public function preview(Request $request, DeveloperApp $app, BotBuilder $builder): JsonResponse
    {
        $this->mine($request, $app);
        $request->validate(['config' => ['required', 'array'], 'kind' => ['required', Rule::in(self::INPUTS)], 'text' => ['nullable', 'string', 'max:2000']]);

        return response()->json($builder->simulate($app, (array) $request->input('config'), ['kind' => (string) $request->input('kind'), 'text' => $request->input('text')], $request->user()));
    }

    /** Приклад з довідки, який можна спробувати одразу, — без застосунку. */
    public function tryExample(Request $request, BotTemplates $templates, BotBuilder $builder): JsonResponse
    {
        app(Plugins::class)->ensure('developers');
        app(Plugins::class)->ensure('gc_bots');
        $data = $request->validate(['example' => ['required', 'string'], 'kind' => ['required', Rule::in(self::INPUTS)], 'text' => ['nullable', 'string', 'max:2000']]);
        $example = collect($templates->builder())->firstWhere('key', $data['example']);
        abort_if($example === null, 404);
        $app = (new DeveloperApp)->forceFill(['name' => $example['name'], 'user_id' => $request->user()->id])->setRelation('user', $request->user());

        return response()->json($builder->simulate($app, $example['config'], ['kind' => $data['kind'], 'text' => $data['text'] ?? null], $request->user()));
    }

    /** «Взяти собі»: застосунок з готовим ботом із прикладу — лишається додати його в групу. */
    public function fromExample(Request $request, BotTemplates $templates, BotBuilder $builder, DeveloperPortalController $portal): RedirectResponse
    {
        app(Plugins::class)->ensure('developers');
        app(Plugins::class)->ensure('gc_bots');
        $example = collect($templates->builder())->firstWhere('key', (string) $request->input('example'));
        abort_if($example === null, 404);
        $user = $request->user();
        $portal->ensureRoom($user);
        $app = $portal->createApp($user, [
            'name' => $example['name'], 'description' => $example['description'], 'confidential' => false,
            'redirect_uris' => [url('/developers')], 'scopes' => [OAuthServer::DEFAULT_SCOPE],
        ]);
        $builder->save($app, ['enabled' => true] + $example['config']);
        $app->forceFill(['bot_enabled' => true])->save();

        return redirect('/developers#bot-'.$app->id)->with('success', 'Бот готовий. Перевірте його в пробному чаті й додайте у свою групу.');
    }

    /** Статистика бота: без Dev Pro — 7 днів, з Dev Pro — 30/90 днів і найпопулярніші команди. */
    public function stats(Request $request, DeveloperApp $app, BotStats $stats): JsonResponse
    {
        $this->mine($request, $app);

        return response()->json($stats->report($app, (int) $request->integer('days', BotStats::FREE_DAYS)));
    }

    /** Тестова група: закрита спільнота з уже встановленим ботом — одразу туди. */
    public function sandbox(Request $request, DeveloperApp $app, BotSandbox $sandbox, BotHub $hub): RedirectResponse
    {
        $this->mine($request, $app);
        if (! $hub->usable($app, $request->user())) {
            return back()->with('error', 'Спершу увімкніть бота й дайте йому команди або токен.');
        }
        $community = $sandbox->open($app, $request->user());
        Log::info('developer.bot.sandbox', ['by' => $request->user()->id, 'app' => $app->id, 'community' => $community->id]);

        return redirect('/c/'.$community->slug.'/channels')->with('success', 'Тестова група готова — бот уже тут.');
    }

    private function mine(Request $request, DeveloperApp $app): void
    {
        app(Plugins::class)->ensure('developers');
        app(Plugins::class)->ensure('gc_bots');
        abort_unless($app->user_id === $request->user()->id, 404);
    }
}
