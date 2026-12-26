<?php

namespace App\Providers;

use App\Http\Middleware\BridgeSiteAction;
use App\Jobs\CheckImage;
use App\Jobs\NotifyNewEpisodes;
use App\Models\Comment;
use App\Models\Community;
use App\Models\Family;
use App\Models\FamilyCashout;
use App\Models\FamilyDeposit;
use App\Models\FamilyEvent;
use App\Models\FamilyPunishment;
use App\Models\FamilyReport;
use App\Models\Movie;
use App\Models\Photo;
use App\Models\Post;
use App\Models\PostAttachment;
use App\Models\User;
use App\Services\Accounts\AccountSwitcher;
use App\Services\Antispam\LoginGuard;
use App\Services\Auth\AccessRecoveries;
use App\Services\Auth\AccountSecurity;
use App\Services\Communities\CommunityPermissions;
use App\Services\Communities\CommunityPoints;
use App\Services\CommunityService;
use App\Services\Edge\EdgeNode;
use App\Services\Families\FamilyGate;
use App\Services\Feed\KeywordAlerts;
use App\Services\FriendshipService;
use App\Services\Geo\CountryRestrictions;
use App\Services\Growth\Experiments;
use App\Services\Leadership\Deputies;
use App\Services\Moderation\NsfwCheck;
use App\Services\Notify\NotifyGroups;
use App\Services\Notify\SmartNotify;
use App\Services\Profile\Affiliations;
use App\Services\Profile\UserRoles;
use App\Services\Push\PushNotifier;
use App\Services\Referrals;
use App\Support\I18n\CatalogLoader;
use App\Support\I18n\Locales;
use App\Support\I18n\Translations;
use App\Support\Mail\AccountMail;
use App\Support\Mail\MailBrand;
use App\Support\Mail\MailCategory;
use App\Support\Modules\ModuleManager;
use App\Support\NetworkModes;
use App\Support\NotifyPrefs;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Carbon\CarbonImmutable;
use Illuminate\Auth\Events\Failed;
use Illuminate\Auth\Events\Login;
use Illuminate\Auth\Events\Logout;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Auth\Events\Verified;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Contracts\Translation\Loader;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Http\Request;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Notifications\Events\NotificationSent;
use Illuminate\Support\Facades\App;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;
use Inertia\Ssr\SsrState;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // Скомпільовані шаблони консолі (черга, планувальник — інший uid) окремо від сайту:
        // інакше Blade на сайті падає на touch() «Utime failed» (7684343a / 68c1b85a).
        // НЕ через config(): `artisan optimize` крутиться в консолі й запише views-cli у
        // bootstrap/cache/config.php — тоді веб теж піде в views-cli. Міняємо лише compiler у runtime.
        $this->app->booted(function () {
            if (! $this->app->runningInConsole() || $this->app->runningUnitTests()) {
                return;
            }
            $compiler = $this->app->make('blade.compiler');
            // Кожному uid — своя тека: деплой, черга й root не натрапляють на чужі файли (зірваний деплой 25.12.2026).
            $path = storage_path('framework/views-cli/'.(function_exists('posix_geteuid') ? posix_geteuid() : 'cli'));
            if (! is_dir($path)) {
                @mkdir($path, 0775, true);
            }
            $prop = new \ReflectionProperty($compiler, 'cachePath');
            $prop->setAccessible(true);
            $prop->setValue($compiler, $path);
        });
        // Значки біля ніка збираються раз на запит (і для черги — окремо на кожну задачу).
        $this->app->scoped(Affiliations::class);
        $this->app->scoped(UserRoles::class);
        $this->app->scoped(Experiments::class);
        $this->app->scoped(CommunityPermissions::class);
        $this->app->singleton(ModuleManager::class, fn () => new ModuleManager(config('modules')));
        $this->app->scoped(NetworkModes::class);
        $this->app->singleton(SiteSettings::class);
        $this->app->scoped(Translations::class);
        // Повідомлення валідації для мов без файлів у lang/ — з каталогу перекладів.
        $this->app->extend('translation.loader', fn (Loader $loader) => new CatalogLoader($loader));
        $this->app->scoped(FriendshipService::class);
        $this->app->scoped(CommunityService::class);
        $this->app->scoped(FamilyGate::class);
        $this->app->scoped(Deputies::class);
        $this->app->scoped(CountryRestrictions::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureDefaults();

        // Міст застосунку (/api/v1/site/*) віддає й відкладені props сторінок (Inertia::defer).
        BridgeSiteAction::listen();

        // Edge-вузол (Інтеграції → Edge-вузол): збірка й медіа з кешу вузла, якщо так обрано й він живий.
        try {
            app(EdgeNode::class)->apply();
        } catch (\Throwable) {
            // Без бази чи кешу (встановлення, тести) — усе з основного сервера.
        }

        // Захист від флуду на рівні застосунку (nginx стримує грубіше — deploy/nginx): запитів на хвилину
        // з одного акаунта чи адреси. Із запасом для звичайної роботи й оновлень у реальному часі.
        RateLimiter::for('web-global', fn (Request $request) => Limit::perMinute(600)->by('web|'.($request->user()?->id ?: $request->ip())));
        RateLimiter::for('api-global', fn (Request $request) => Limit::perMinute(600)->by('api|'.($request->user()?->id ?: $request->ip())));
        // GameCon Connect: heartbeat кожного пристрою окремо (застосунок шле раз на 3–5 с) і загальна межа акаунта.
        RateLimiter::for('music-connect', fn (Request $request) => [
            Limit::perMinute(60)->by('connect|'.($request->user()?->id ?: $request->ip()).'|'.substr((string) $request->input('device_id'), 0, 64)),
            Limit::perMinute(300)->by('connect|'.($request->user()?->id ?: $request->ip())),
        ]);

        // $t у шаблонах листів: переклад мовою отримувача (Laravel ставить її з preferredLocale).
        View::share('t', fn (string $text, array $params = []) => (string) preg_replace_callback(
            '/\{(\w+)\}/',
            fn (array $m) => array_key_exists($m[1], $params) ? (string) $params[$m[1]] : $m[0],
            app(Translations::class)->line($text),
        ));

        // Перша сторінка Inertia вбудована в HTML. Компонент <x-inertia::app>
        // читає її з SsrState, а не з даних шаблону, тож переклад кладемо в обидва місця.
        // Інакше після повного завантаження (зокрема зміни мови) меню лишається українським,
        // доки наступний перехід Inertia не віддасть уже перекладений JSON.
        View::composer('app', function (\Illuminate\View\View $view) {
            $page = $view->getData()['page'] ?? null;
            if (! is_array($page) || App::getLocale() === Locales::SOURCE) {
                return;
            }
            $page = app(Translations::class)->tree($page);
            $view->with('page', $page);
            app(SsrState::class)->setPage($page);
        });

        // Новий акаунт за посиланням /r/{код}: друзі з запрошувачем, бонуси йому.
        User::created(function (User $user) {
            $code = request()->cookie(Referrals::COOKIE);
            app(Referrals::class)->attach($user, is_string($code) ? $code : null);
        });

        // Автоперевірка фото на відвертий вміст (лише коли в адмінці є ключі Sightengine).
        Photo::created(function (Photo $photo) {
            if (app(NsfwCheck::class)->configured()) {
                CheckImage::dispatch('photo', $photo->id);
            }
        });
        PostAttachment::created(function (PostAttachment $attachment) {
            if ($attachment->type === PostAttachment::TYPE_IMAGE && app(NsfwCheck::class)->configured()) {
                CheckImage::dispatch('post_image', $attachment->id);
            }
        });

        Relation::enforceMorphMap([
            'user' => User::class,
            'post' => Post::class,
            'comment' => Comment::class,
            'community' => Community::class,
            'photo' => Photo::class,
            'movie' => Movie::class,
            'family' => Family::class,
            'family_report' => FamilyReport::class,
            'family_cashout' => FamilyCashout::class,
            'family_deposit' => FamilyDeposit::class,
            'family_punishment' => FamilyPunishment::class,
            'family_event' => FamilyEvent::class,
        ]);

        Model::preventLazyLoading(! app()->isProduction());

        AccountMail::register();

        // Бали учасника спільноти: запис (одразу чи після перевірки) і коментар.
        Post::created(fn (Post $post) => app(CommunityPoints::class)->forPost($post));
        // Нові серії: лічильник серій зріс після імпорту — сповістити тих, хто дивиться.
        Movie::updated(function (Movie $movie) {
            if ($movie->wasChanged('episodes_count') && (int) $movie->episodes_count > (int) $movie->getOriginal('episodes_count') && (int) $movie->getOriginal('episodes_count') > 0) {
                NotifyNewEpisodes::dispatch($movie->id, (int) $movie->getOriginal('episodes_count'), (int) $movie->episodes_count);
            }
        });
        // Сповіщення за ключовими словами — після відповіді, щоб не гальмувати публікацію.
        Post::created(function (Post $post) {
            if (app(Plugins::class)->on('keyword_alerts')) {
                dispatch(fn () => app(KeywordAlerts::class)->match($post))->afterResponse();
            }
        });
        Post::updated(function (Post $post) {
            if ($post->wasChanged('is_pending') && ! $post->is_pending) {
                app(CommunityPoints::class)->forPost($post);
            }
        });
        Comment::created(fn (Comment $comment) => app(CommunityPoints::class)->forComment($comment));

        // Журнал входів і список відкритих сесій.
        Event::listen(Login::class, function (Login $event) {
            if ($event->guard === 'web' && $event->user instanceof User) {
                app(AccountSecurity::class)->logLogin($event->user, AccountSecurity::methodFromRoute(request()->route()?->getName()), true);
                // Перемикач акаунтів: якщо на пристрої вже є збережені акаунти чи людина додає ще один — запамʼятати й цей.
                $request = request();
                $switcher = app(AccountSwitcher::class);
                if (($request->hasSession() && $request->session()->pull(AccountSwitcher::ADDING)) || $switcher->stored($request) !== []) {
                    $switcher->remember($request, $event->user);
                }
            }
        });
        Event::listen(Failed::class, function (Failed $event) {
            $email = $event->credentials['email'] ?? null;
            app(LoginGuard::class)->failed(is_string($email) ? $email : null, request()->ip());
            if ($event->user instanceof User) {
                app(AccountSecurity::class)->logLogin($event->user, 'password', false);
            }
        });
        Event::listen(PasswordReset::class, function (PasswordReset $event) {
            if ($event->user instanceof User) {
                app(LoginGuard::class)->succeeded((string) $event->user->email);
                app(AccessRecoveries::class)->completed($event->user);
            }
        });
        // Запрошений підтвердив пошту — запрошувач бачить прогрес до нагороди.
        Event::listen(Verified::class, function (Verified $event) {
            if ($event->user instanceof User) {
                app(Referrals::class)->activated($event->user);
            }
        });
        Event::listen(Logout::class, function () {
            if (request()->hasSession()) {
                app(AccountSecurity::class)->forget(request()->session()->getId());
            }
        });

        // Тип листа визначає адресу: no-reply@ — «Оповіщення», social@ — «Соцмережі».
        Event::listen(MessageSending::class, function (MessageSending $event) {
            MailCategory::apply($event->message);
            MailBrand::embed($event->message);
        });

        // Кожне сповіщення дзвіночка йде й push-ом; листом — лише непрочитане, одним зведенням (ActivityMailer).
        Event::listen(NotificationSent::class, function (NotificationSent $event) {
            if ($event->channel !== 'database' || ! $event->response instanceof DatabaseNotification) {
                return;
            }

            $user = $event->notifiable;
            $data = $event->response->data;
            $kind = (string) ($data['kind'] ?? '');
            if ($user instanceof User && ! NotifyPrefs::allowsKind($user, $kind)) {
                return;
            }
            // Від близьких — нагорі центру; решта (якщо обрано зведення) — без пушу, одним рядком увечері.
            $held = false;
            if ($user instanceof User) {
                $priority = SmartNotify::priority($user, $data);
                $held = SmartNotify::held($user, $kind, $priority);
                if ($priority || $held || ! NotifyPrefs::enabled($user, 'site')) {
                    $data = [...$data, 'priority' => $priority ?: null, 'held' => $held ?: null];
                    if (! NotifyPrefs::enabled($user, 'site')) {
                        $data['hidden'] = true;
                    }
                    $event->response->forceFill(['data' => array_filter($data, fn ($v) => $v !== null)])->save();
                }
            }
            // Схоже зливаємо з попереднім; у тихі години й для зведення — лише рядок у дзвіночку.
            $loud = ! $user instanceof User || (bool) rescue(fn () => NotifyGroups::merge($user, $event->response), true, report: true);
            if ($held || ! $loud || ($user instanceof User && $user->inQuietHours() && ! NotifyPrefs::loud($kind))) {
                return;
            }
            if (! $user instanceof User || NotifyPrefs::enabled($user, 'push')) {
                rescue(fn () => app(PushNotifier::class)->notification($event->notifiable, $event->response), report: true);
            }
        });
    }

    /**
     * Configure default behaviors for production-ready applications.
     */
    protected function configureDefaults(): void
    {
        Date::use(CarbonImmutable::class);

        DB::prohibitDestructiveCommands(
            app()->isProduction(),
        );

        Password::defaults(fn (): ?Password => app()->isProduction()
            ? Password::min(10)
                ->letters()
                ->numbers()
                ->uncompromised()
            : null,
        );
    }
}
