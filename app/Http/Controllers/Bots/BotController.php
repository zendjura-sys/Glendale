<?php

namespace App\Http\Controllers\Bots;

use App\Http\Controllers\Controller;
use App\Models\BotCommand;
use App\Models\BotInstall;
use App\Models\BotReport;
use App\Models\Conversation;
use App\Models\DeveloperApp;
use App\Models\Message;
use App\Services\Bots\BotCatalog;
use App\Services\Bots\BotCommandRegistry;
use App\Services\Bots\BotHub;
use App\Services\Bots\BotInteractions;
use App\Services\Bots\BotPermissions;
use App\Services\Bots\BotReports;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Боти для людей: встановити бота в сім’ю, клан чи гільдію, спільноту або в особисті повідомлення
 * (посилання-запрошення бота), прибрати його, викликати команду через «/», натиснути кнопку.
 */
class BotController extends Controller
{
    public function __construct(
        private readonly BotHub $hub,
        private readonly BotCommandRegistry $registry,
        private readonly BotInteractions $interactions,
    ) {}

    /** Каталог ботів: /bots?q=&category=&sort=popular|new */
    public function catalog(Request $request, BotCatalog $catalog): Response
    {
        app(Plugins::class)->ensure('gc_bots');
        $data = $request->validate([
            'q' => ['nullable', 'string', 'max:60'],
            'category' => ['nullable', 'string', Rule::in(array_keys(BotCatalog::CATEGORIES))],
            'sort' => ['nullable', Rule::in(BotCatalog::SORTS)],
        ]);
        $sort = $data['sort'] ?? 'popular';

        return Inertia::render('bots/catalog', [
            'bots' => $catalog->search($data['q'] ?? null, $data['category'] ?? null, $sort),
            'categories' => BotCatalog::CATEGORIES,
            'filters' => ['q' => $data['q'] ?? '', 'category' => $data['category'] ?? null, 'sort' => $sort],
        ]);
    }

    /** Сторінка встановлення: /bots/{client_id}/install?permissions=… */
    public function show(Request $request, string $client): Response
    {
        app(Plugins::class)->ensure('gc_bots');
        $app = $this->bot($request, $client);
        $asked = $request->filled('permissions') && ctype_digit((string) $request->query('permissions'))
            ? BotPermissions::clean((int) $request->query('permissions')) : BotPermissions::DEFAULT;

        return Inertia::render('bots/install', [
            'bot' => [
                'client_id' => $app->client_id,
                'name' => $app->botName(),
                'avatar' => $app->bot_avatar_url,
                'description' => $app->description,
                'website' => $app->website,
                'builder' => (bool) ($app->bot_builder['enabled'] ?? false),
                'servers' => $app->botInstalls()->where('target_type', '!=', 'user')->count(),
                'mine' => $app->user_id === $request->user()->id,
                'reported' => BotReport::query()->where('developer_app_id', $app->id)->where('user_id', $request->user()->id)->where('status', 'open')->exists(),
            ],
            'report_reasons' => BotReport::REASONS,
            'permissions' => BotPermissions::describe($asked),
            'targets' => $this->hub->installTargets($request->user()),
            'installed' => BotInstall::query()->where('developer_app_id', $app->id)->get(['target_type', 'target_id'])
                ->map(fn (BotInstall $i) => $i->target_type.':'.$i->target_id)->values(),
        ]);
    }

    public function install(Request $request, string $client): RedirectResponse|JsonResponse
    {
        app(Plugins::class)->ensure('gc_bots');
        $app = $this->bot($request, $client);
        $data = $request->validate([
            'target_type' => ['required', Rule::in(BotInstall::TARGETS)],
            'target_id' => ['required', 'integer', 'min:1'],
            'permissions' => ['required', 'array'],
            'permissions.*' => ['integer', Rule::in(array_keys(BotPermissions::LABELS))],
        ]);
        $target = $this->hub->target($data['target_type'], (int) $data['target_id']);
        abort_if($target === null, 404);
        $install = $this->hub->install($app, $request->user(), $target, (int) array_sum(array_unique($data['permissions'])));
        $message = 'Бота «'.$app->botName().'» додано.';
        if ($request->expectsJson()) {
            return response()->json(['ok' => true, 'message' => $message, 'install' => $this->hub->installPayload($install)]);
        }

        return back()->with('success', $message);
    }

    public function destroy(Request $request, BotInstall $install): RedirectResponse|JsonResponse
    {
        app(Plugins::class)->ensure('gc_bots');
        $this->hub->uninstall($install, $request->user());
        if ($request->expectsJson()) {
            return response()->json(['ok' => true]);
        }

        return back()->with('success', 'Бота прибрано.');
    }

    /** Боти групи (для налаштувань сім’ї, клану чи спільноти) або власних ЛС. */
    public function installed(Request $request): JsonResponse
    {
        app(Plugins::class)->ensure('gc_bots');
        $data = $request->validate(['type' => ['required', Rule::in(BotInstall::TARGETS)], 'id' => ['required', 'integer', 'min:1']]);
        $target = $this->hub->target($data['type'], (int) $data['id']);
        abort_if($target === null, 404);

        return response()->json([
            'bots' => $this->hub->listFor($target),
            'can_manage' => $this->hub->canManage($request->user(), $target),
        ]);
    }

    /** Команди «/» ботів у бесіді (меню над полем введення). */
    public function commands(Request $request, Conversation $conversation): JsonResponse
    {
        $this->participant($request, $conversation);

        return response()->json(['commands' => app(Plugins::class)->on('gc_bots') ? $this->registry->available($conversation) : []]);
    }

    public function run(Request $request, Conversation $conversation, BotCommand $command): JsonResponse
    {
        app(Plugins::class)->ensure('gc_bots');
        $this->participant($request, $conversation);
        $values = $request->validate(['options' => ['nullable', 'array']])['options'] ?? [];

        return response()->json($this->interactions->command($request->user(), $conversation, $command, $values));
    }

    public function component(Request $request, Message $message): JsonResponse
    {
        app(Plugins::class)->ensure('gc_bots');
        abort_if($message->trashed(), 404);
        $this->participant($request, $message->conversation);
        $data = $request->validate([
            'custom_id' => ['required', 'string', 'max:100'],
            'values' => ['nullable', 'array', 'max:25'],
            'values.*' => ['string', 'max:100'],
        ]);

        return response()->json($this->interactions->component($request->user(), $message, $data['custom_id'], $data['values'] ?? []));
    }

    /** Скарга на бота: причина й коментар; одна відкрита на людину. */
    public function report(Request $request, string $client, BotReports $reports): RedirectResponse
    {
        app(Plugins::class)->ensure('gc_bots');
        $app = $this->bot($request, $client);
        $data = $request->validate([
            'reason' => ['required', Rule::in(array_keys(BotReport::REASONS))],
            'note' => ['nullable', 'string', 'max:500'],
        ]);
        $reports->report($app, $request->user(), $data['reason'], $data['note'] ?? null);

        return back()->with('success', 'Дякуємо! Скаргу отримали — модератори перевірять бота.');
    }

    private function bot(Request $request, string $client): DeveloperApp
    {
        $app = DeveloperApp::query()->where('client_id', $client)->first();
        abort_if($app === null || ! $this->hub->usable($app, $request->user()), 404, 'Бота не знайдено.');

        return $app;
    }

    /**
     * Особиста бесіда з ботом: людина вимикає бота (він більше не пише й не надсилає сповіщень) або вмикає знову.
     */
    public function direct(Request $request, Conversation $conversation): JsonResponse
    {
        app(Plugins::class)->ensure('gc_bots');
        $user = $request->user();
        abort_unless($conversation->bot_app_id !== null && (int) $conversation->owner_id === $user->id, 404);
        $enabled = $request->validate(['enabled' => ['required', 'boolean']])['enabled'];
        $app = DeveloperApp::query()->findOrFail($conversation->bot_app_id);
        $install = BotInstall::query()->where('developer_app_id', $app->id)->where('target_type', 'user')->where('target_id', $user->id)->first();
        if (! $enabled && $install !== null) {
            $this->hub->uninstall($install, $user);
        } elseif ($enabled && $install === null) {
            $this->hub->install($app, $user, $user, BotPermissions::DEFAULT, greet: false);
        }

        return response()->json([
            'ok' => true,
            'enabled' => (bool) $enabled,
            'message' => $enabled ? 'Бота «'.$app->botName().'» увімкнено.' : 'Бота «'.$app->botName().'» вимкнено: він більше не писатиме вам.',
        ]);
    }

    private function participant(Request $request, Conversation $conversation): void
    {
        abort_if($conversation->participantFor($request->user()) === null, 404);
    }
}
