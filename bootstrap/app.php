<?php

use App\Http\Controllers\MessengerController;
use App\Http\Middleware\AnnounceSiteUpdate;
use App\Http\Middleware\AttachUploads;
use App\Http\Middleware\AuthenticateApiToken;
use App\Http\Middleware\AuthenticateAppKey;
use App\Http\Middleware\AuthenticateOAuthToken;
use App\Http\Middleware\BlockBannedIps;
use App\Http\Middleware\BlockCountries;
use App\Http\Middleware\CanonicalUrl;
use App\Http\Middleware\EnsureEmailVerifiedWhenRequired;
use App\Http\Middleware\EnsureFamilySection;
use App\Http\Middleware\EnsureModuleEnabled;
use App\Http\Middleware\EnsurePlusOpen;
use App\Http\Middleware\EnsureUserIsAdmin;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\OncePerClientKey;
use App\Http\Middleware\ParentalRestTime;
use App\Http\Middleware\PreviewProfile;
use App\Http\Middleware\RecordRequestHealth;
use App\Http\Middleware\RequireDeveloper2fa;
use App\Http\Middleware\RequireLeader2fa;
use App\Http\Middleware\SetLocale;
use App\Http\Middleware\ThrottlePerRoute;
use App\Http\Middleware\TrackUserActivity;
use App\Http\Middleware\ViewAsSample;
use App\Http\Middleware\ViewAsUser;
use App\Models\Community;
use App\Services\Communities\CommunityGuests;
use App\Services\Geo\CountryRestrictions;
use App\Services\System\ErrorJournal;
use App\Support\PlainErrors;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Inertia\Inertia;
use League\Flysystem\UnableToReadFile;
use League\Flysystem\UnableToRetrieveMetadata;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

// Журнали й кеш пишуть різні користувачі системи (сайт, черга, деплой): нові файли — із записом для групи,
// інакше журнал, який першим створив деплой, закритий для сайту («Permission denied» на кожному записі).
umask(0002);

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        channels: __DIR__.'/../routes/channels.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Панель здоров'я: час і код кожної відповіді (у terminate, після відправки).
        $middleware->prepend(RecordRequestHealth::class);
        $middleware->web(append: [
            CanonicalUrl::class,
            'throttle:web-global',
            SetLocale::class,
            BlockCountries::class,
            BlockBannedIps::class,
            TrackUserActivity::class,
            ViewAsUser::class,
            ViewAsSample::class,
            HandleInertiaRequests::class,
            // Лише перші ресурси (CSS і головні чанки): повний список займав >16 КБ заголовків —
            // nginx із буфером 4–8 КБ віддає на таке 502, а теги modulepreload і так є в HTML.
            AddLinkHeadersForPreloadedAssets::using(12),
        ]);

        // «Сайт чужими очима»: до пошуку записів за адресою, щоб і сторінка зразка знайшлася.
        $middleware->prependToPriorityList(before: SubstituteBindings::class, prepend: ViewAsSample::class);

        $middleware->api(append: ['throttle:api-global', SetLocale::class, BlockCountries::class, BlockBannedIps::class, AnnounceSiteUpdate::class]);
        // Мова з cookie читається до розшифрування — вона не секретна.
        $middleware->encryptCookies(except: ['locale', 'gc_tz', 'gc_zone']);

        // «Відписатися одним натисканням» з Gmail надсилає POST без CSRF-токена; посилання підписане.
        $middleware->validateCsrfTokens(except: ['mail/unsubscribe/*', 'billing/monobank/webhook', 'billing/google-play/rtdn', 'oauth/token', 'oauth/revoke', 'oauth/device']);

        // Гість відкрив сторінку спільноти, яку дозволено переглядати без акаунта, — гостьова сторінка замість входу.
        $middleware->redirectGuestsTo(function (Request $request) {
            if ($request->isMethod('GET') && preg_match('~^c/([a-z][a-z0-9_]*)(/channels(/\d+)?)?$~', $request->path(), $m) === 1) {
                $community = Community::query()->where('slug', $m[1])->first();
                if ($community !== null && app(CommunityGuests::class)->canView($community)) {
                    return "/c/{$community->slug}/guest";
                }
            }

            return route('login');
        });

        $middleware->alias([
            'module' => EnsureModuleEnabled::class,
            // GameCon+ на шляху новачка — після шостого дня.
            'plus.open' => EnsurePlusOpen::class,
            // «Як мене бачать»: своя сторінка очима гостя, учасника чи друга.
            'profile.preview' => PreviewProfile::class,
            // Нічна пауза батьківського контролю (№227).
            'parental' => ParentalRestTime::class,
            'family.section' => EnsureFamilySection::class,
            // Лідери сімей і власники серверів: небезпечні дії лише з 2FA.
            'leader.2fa' => RequireLeader2fa::class,
            // Розробники: ключі «бойового» застосунку — лише з 2FA.
            'developer.2fa' => RequireDeveloper2fa::class,
            // Окремий лічильник throttle на кожен маршрут (див. ThrottlePerRoute).
            'throttle' => ThrottlePerRoute::class,
            'auth.api' => AuthenticateApiToken::class,
            'oauth' => AuthenticateOAuthToken::class,
            'appkey' => AuthenticateAppKey::class,
            'admin' => EnsureUserIsAdmin::class,
            // Повтор запиту з тим самим client_key не створює дубля.
            'once' => OncePerClientKey::class,
            // Великі файли, що прийшли частинами.
            'uploads' => AttachUploads::class,
            'verified.site' => EnsureEmailVerifiedWhenRequired::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Справжні збої — у журнал помилок адмінки (згруповано за місцем у коді).
        $exceptions->report(function (Throwable $e) {
            app(ErrorJournal::class)->record($e);
        });

        // Запис у базі є, а файлу на диску вже немає — для людини це «не знайдено», а не поломка сайту.
        foreach ([UnableToRetrieveMetadata::class, UnableToReadFile::class] as $missing) {
            $exceptions->map($missing, fn (Throwable $e) => ! app()->runningInConsole() || app()->runningUnitTests() ? new NotFoundHttpException('Файлу вже немає.', $e) : $e);
        }

        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        // Відмова в дії з Inertia-форми — тост і повернення назад замість сторінки помилки.
        $exceptions->respond(function (Response $response, Throwable $e, Request $request) {
            $status = $response->getStatusCode();
            if ($request->header('X-Inertia') && ! $request->isMethod('GET')) {
                // Сторінка застаріла (CSRF) — тост і назад, без втрати введеного.
                if ($status === 419) {
                    Inertia::flash('toast', ['type' => 'error', 'message' => 'Сторінка застаріла. Спробуйте ще раз.']);

                    return back();
                }
                if ($e instanceof HttpExceptionInterface && in_array($status, [403, 409, 422, 423, 429], true)) {
                    Inertia::flash('toast', ['type' => 'error', 'message' => $e->getMessage() ?: 'Дію заборонено.']);

                    return back();
                }
            }

            // Власні сторінки помилок у стилі сайту (у режимі налагодження лишаємо звичайний звіт Laravel).
            if ($request->isMethod('GET') && ! $request->expectsJson() && ! $request->is('api/*')
                && in_array($status, [403, 404, 410, 429, 500, 503], true) && (! config('app.debug') || $status !== 500)) {
                try {
                    // Розділ закритий для країни відвідувача чи чужий чат — пояснення замість загального тексту 403.
                    $message = $e instanceof HttpExceptionInterface && in_array($e->getMessage(), [CountryRestrictions::MESSAGE, MessengerController::CLOSED], true) ? $e->getMessage() : null;
                    // Розділ на техроботах — показуємо пояснення адміністрації.
                    if ($status === 503 && $e instanceof HttpExceptionInterface && $e->getMessage() !== '') {
                        $message = $e->getMessage();
                    }

                    return Inertia::render('error', ['status' => $status, 'message' => $message])->toResponse($request)->setStatusCode($status);
                } catch (Throwable) {
                    // Не вийшло показати сторінку застосунку — лишається HTML із resources/views/errors.
                }
            }

            return $request->is('api/developer/*', 'api/bot/*', 'api/oauth/*', 'api/servers/*') ? $response : PlainErrors::rewrite($response);
        });
    })->create();
