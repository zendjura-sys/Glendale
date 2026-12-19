<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Middleware\AuthenticateOAuthToken;
use App\Models\BotReport;
use App\Models\DeveloperApp;
use App\Models\DeveloperToken;
use App\Models\DeveloperWebhookDelivery;
use App\Services\Bots\BotReports;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Inertia\Inertia;
use Inertia\Response;

/** Адмінка → Застосунки розробників: перелік, блокування, свій ліміт запитів (усе в журналі). */
class DeveloperAppsController extends Controller
{
    public function index(): Response
    {
        $apps = DeveloperApp::query()->with('user:id,name,username')->latest('id')->paginate(30)
            ->through(fn (DeveloperApp $a) => [
                'id' => $a->id,
                'name' => $a->name,
                'website' => $a->website,
                'client_id' => $a->client_id,
                'owner' => ['name' => $a->user->name, 'username' => $a->user->username],
                'scopes' => $a->scopes,
                'users' => DeveloperToken::query()->where('developer_app_id', $a->id)->whereNull('revoked_at')->distinct()->count('user_id'),
                'last_used_at' => DeveloperToken::query()->where('developer_app_id', $a->id)->max('last_used_at'),
                'blocked' => $a->blocked(),
                'blocked_reason' => $a->blocked_reason,
                'rate_limit' => $a->rate_limit,
                'webhook' => $a->webhook_url !== null,
                'webhook_failed' => DeveloperWebhookDelivery::query()->where('developer_app_id', $a->id)->where('status', DeveloperWebhookDelivery::STATUS_FAILED)->where('created_at', '>=', now()->subDay())->count(),
                'created_at' => $a->created_at?->toIso8601String(),
                'bot_listed' => $a->bot_listed,
                'bot_unlisted' => $a->bot_unlisted_at !== null,
                'bot_unlisted_reason' => $a->bot_unlisted_reason,
                'reports' => BotReport::query()->with('user:id,name,username')->where('developer_app_id', $a->id)->where('status', 'open')->latest('id')->limit(10)->get()
                    ->map(fn (BotReport $r) => ['id' => $r->id, 'reason' => BotReport::REASONS[$r->reason] ?? $r->reason, 'note' => $r->note, 'user' => $r->user?->username, 'at' => $r->created_at?->toIso8601String()])->values(),
                'reports_open' => BotReport::query()->where('developer_app_id', $a->id)->where('status', 'open')->count(),
            ]);

        $reported = DeveloperApp::query()->whereIn('id', BotReport::query()->where('status', 'open')->select('developer_app_id'))->count();

        return Inertia::render('admin/developer-apps', ['reported' => $reported, 'apps' => $apps, 'default_limit' => AuthenticateOAuthToken::PER_MINUTE]);
    }

    public function block(Request $request, DeveloperApp $app): RedirectResponse
    {
        $data = $request->validate(['blocked' => ['required', 'boolean'], 'reason' => ['nullable', 'string', 'max:200']]);
        $app->forceFill(['blocked_at' => $data['blocked'] ? now() : null, 'blocked_reason' => $data['blocked'] ? ($data['reason'] ?? null) : null])->save();
        if ($data['blocked']) {
            DeveloperToken::query()->where('developer_app_id', $app->id)->update(['revoked_at' => now()]);
        }
        Log::info('admin.developer_app.block', ['by' => $request->user()->id, 'app' => $app->id, 'blocked' => $data['blocked'], 'reason' => $data['reason'] ?? null]);

        return back()->with('success', $data['blocked'] ? 'Застосунок заблоковано, токени відкликано.' : 'Застосунок розблоковано.');
    }

    /** Прибрати бота з каталогу ботів чи повернути (бот працює далі). */
    public function catalog(Request $request, DeveloperApp $app): RedirectResponse
    {
        $data = $request->validate(['unlisted' => ['required', 'boolean'], 'reason' => ['nullable', 'string', 'max:200']]);
        $app->forceFill([
            'bot_unlisted_at' => $data['unlisted'] ? now() : null,
            'bot_unlisted_reason' => $data['unlisted'] ? ($data['reason'] ?? null) : null,
        ])->save();
        Log::info('admin.developer_app.bot_catalog', ['by' => $request->user()->id, 'app' => $app->id, 'unlisted' => $data['unlisted'], 'reason' => $data['reason'] ?? null]);

        return back()->with('success', $data['unlisted'] ? 'Бота прибрано з каталогу.' : 'Бота повернуто в каталог.');
    }

    /** Скарги на бота розібрано: закрити всі відкриті; restore — повернути в каталог, якщо ховала автоматика. */
    public function resolveReports(Request $request, DeveloperApp $app, BotReports $reports): RedirectResponse
    {
        $restore = $request->boolean('restore');
        $n = $reports->resolve($app, $request->user(), $restore);
        Log::info('admin.developer_app.bot_reports', ['by' => $request->user()->id, 'app' => $app->id, 'resolved' => $n, 'restore' => $restore]);

        return back()->with('success', "Скарги закрито: {$n}.");
    }

    /** Свій ліміт запитів на хвилину для застосунку (порожньо — звичайний). */
    public function limit(Request $request, DeveloperApp $app): RedirectResponse
    {
        $data = $request->validate(['rate_limit' => ['nullable', 'integer', 'min:10', 'max:100000']]);
        $before = $app->rate_limit;
        $app->forceFill(['rate_limit' => $data['rate_limit'] ?? null])->save();
        Cache::forget(AuthenticateOAuthToken::limitKey($app->id));
        Log::info('admin.developer_app.limit', ['by' => $request->user()->id, 'app' => $app->id, 'from' => $before, 'to' => $app->rate_limit]);

        return back()->with('success', $app->rate_limit ? "Ліміт: {$app->rate_limit} запитів на хвилину." : 'Ліміт повернуто до звичайного.');
    }
}
