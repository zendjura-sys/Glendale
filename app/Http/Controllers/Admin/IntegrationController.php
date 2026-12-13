<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\BotLink;
use App\Models\Game;
use App\Models\ImageFlag;
use App\Models\MovieSource;
use App\Models\PlusGrant;
use App\Models\PlusPayment;
use App\Models\PlusSubscription;
use App\Models\PushDevice;
use App\Models\SpotifyAccount;
use App\Models\User;
use App\Models\UserStream;
use App\Models\VoiceParticipant;
use App\Models\VoiceRoom;
use App\Services\Ai\AiClient;
use App\Services\Ai\SpeechToText;
use App\Services\Alerts\AirAlertService;
use App\Services\Alerts\UkraineAlarm;
use App\Services\Auth\DiscordOAuth;
use App\Services\Auth\FirebaseAuth;
use App\Services\Billing\GooglePlay;
use App\Services\Billing\MonobankAcquiring;
use App\Services\Bots\DiscordApi;
use App\Services\Bots\TelegramApi;
use App\Services\Cinema\CinemaException;
use App\Services\Cinema\FlixcdnClient;
use App\Services\Cinema\FlixcdnPlayer;
use App\Services\Cinema\KodikClient;
use App\Services\Cinema\Metadata\OmdbProvider;
use App\Services\Cinema\Metadata\ShikimoriProvider;
use App\Services\Cinema\Metadata\TmdbProvider;
use App\Services\Cinema\VideoseedClient;
use App\Services\Developer\DeveloperPro;
use App\Services\Edge\EdgeNode;
use App\Services\Games\GameCatalog;
use App\Services\Games\Igdb;
use App\Services\Games\MatchStats;
use App\Services\I18n\AzureTranslator;
use App\Services\I18n\DeepL;
use App\Services\I18n\LibreTranslate;
use App\Services\Media\GifSearch;
use App\Services\Moderation\NsfwCheck;
use App\Services\Music\AcoustId;
use App\Services\Music\AudioProbe;
use App\Services\Music\Discogs;
use App\Services\Music\LastFm;
use App\Services\Presence\SteamPresence;
use App\Services\Push\FcmClient;
use App\Services\Spellcheck\Spellchecker;
use App\Services\Spotify\SpotifyClient;
use App\Services\Streams\LiveStreams;
use App\Services\System\AdminAlerts;
use App\Services\System\Backups;
use App\Services\System\S3Storage;
use App\Services\Voice\LiveKit;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class IntegrationController extends Controller
{
    public function __construct(
        private readonly SiteSettings $settings,
        private readonly SpotifyClient $spotify,
        private readonly KodikClient $kodik,
        private readonly FlixcdnPlayer $flixcdn,
        private readonly FlixcdnClient $flixcdnApi,
        private readonly TmdbProvider $tmdb,
        private readonly ShikimoriProvider $shikimori,
        private readonly OmdbProvider $omdb,
        private readonly DiscordOAuth $discord,
        private readonly FirebaseAuth $firebase,
        private readonly FcmClient $fcm,
        private readonly LiveKit $livekit,
        private readonly GameCatalog $games,
        private readonly Igdb $igdb,
        private readonly SteamPresence $steam,
        private readonly DeepL $deepl,
    ) {}

    /** @return list<array<string,mixed>> */
    public function androidCards(): array
    {
        return array_values(array_filter($this->cinemaCards(), static fn (array $card) => in_array($card['key'], ['push', 'google_play'], true)));
    }

    public function index(): Response
    {
        $secret = $this->spotify->clientSecret();

        return Inertia::render('admin/integrations', [
            'spotify' => [
                'client_id' => $this->spotify->clientId(),
                'secret_hint' => $secret ? Str::mask($secret, '•', 0, -4) : null,
                'from_env' => blank($this->settings->get('spotify_client_id')) && filled(config('services.spotify.client_id')),
                'configured' => $this->spotify->configured(),
                'redirect_uri' => $this->spotify->redirectUri(),
                'accounts' => SpotifyAccount::query()->count(),
                'premium' => SpotifyAccount::query()->where('product', 'premium')->count(),
                'scopes' => SpotifyClient::SCOPES,
            ],
            'cinema' => $this->cinemaCards(),
        ]);
    }

    public function updateSpotify(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'client_id' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{32}$/'],
            'client_secret' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{32}$/'],
            'clear' => ['sometimes', 'boolean'],
        ], [
            'client_id.regex' => 'Client ID — це 32 латинські літери та цифри.',
            'client_secret.regex' => 'Client Secret — це 32 латинські літери та цифри.',
        ]);

        if ($request->boolean('clear')) {
            $this->settings->put(['spotify_client_id' => null]);
            $this->settings->putSecret('spotify_client_secret', null);
            $this->spotify->forgetAppToken();
            Inertia::flash('toast', ['type' => 'success', 'message' => 'Ключі Spotify видалено.']);

            return back();
        }

        $this->settings->put(['spotify_client_id' => $data['client_id'] ?? null]);
        if (filled($data['client_secret'] ?? null)) {
            $this->settings->putSecret('spotify_client_secret', $data['client_secret']);
        }
        $this->spotify->forgetAppToken();

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Налаштування Spotify збережено.']);

        return back();
    }

    public function testSpotify(): RedirectResponse
    {
        $ok = $this->spotify->configured() && $this->spotify->testCredentials();

        Inertia::flash('toast', $ok
            ? ['type' => 'success', 'message' => 'Spotify відповідає — ключі правильні ✅']
            : ['type' => 'error', 'message' => 'Spotify відхилив ключі. Перевірте Client ID і Secret.']);

        return back();
    }

    public function updateCinema(Request $request, string $provider): RedirectResponse
    {
        $meta = $this->cinemaProviders()[$provider] ?? null;
        if (! is_array($meta) || ! isset($meta['fields']) || ! is_array($meta['fields'])) {
            abort(404);
        }
        $fields = collect($this->providerFields($meta));

        if ($request->boolean('clear')) {
            foreach ($fields as $field) {
                $field['type'] === 'secret' ? $this->settings->putSecret($field['setting'], null) : $this->settings->put([$field['setting'] => null]);
            }
            Inertia::flash('toast', ['type' => 'success', 'message' => 'Налаштування видалено.']);

            return back();
        }

        $data = $request->validate(
            $fields->mapWithKeys(fn (array $f) => [$f['name'] => $f['rules']])->all(),
            $fields->mapWithKeys(fn (array $f) => [$f['name'].'.regex' => $f['message'] ?? 'Некоректне значення.', $f['name'].'.url' => 'Вкажіть адресу, що починається з https://'])->all(),
        );

        foreach ($fields as $field) {
            $value = $data[$field['name']] ?? null;
            match ($field['type']) {
                'secret' => filled($value) ? $this->settings->putSecret($field['setting'], trim((string) $value)) : null,
                'bool' => $this->settings->put([$field['setting'] => (bool) $value]),
                default => $this->settings->put([$field['setting'] => filled($value) ? trim((string) $value) : null]),
            };
        }
        Cache::forget('cinema.meta.down.'.$provider);
        if ($provider === 'azure_translator') {
            app(AzureTranslator::class)->clearExhausted();
        }
        if ($provider === 'libretranslate') {
            Cache::forget('libretranslate.up');
            Cache::forget('libretranslate.languages');
        }
        if ($provider === 'push') {
            $this->fcm->forgetAccessToken();
        }

        // Журнал адмінки: що й хто змінив (без значень ключів).
        Log::info('integrations: updated', ['provider' => $provider, 'by' => $request->user()?->id]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Налаштування '.$this->cinemaProviders()[$provider]['label'].' збережено.']);

        return back();
    }

    /** Витрата Azure Translator цього місяця (рахує сайт) — рядок на картці інтеграції. */
    private function azureStat(): ?string
    {
        $azure = app(AzureTranslator::class);
        if (! $azure->configured()) {
            return null;
        }
        $usage = $azure->usage();
        $line = 'Цього місяця: '.number_format($usage['used'], 0, ',', ' ').' з '.number_format($usage['limit'], 0, ',', ' ').' символів';

        return $azure->exhausted() ? $line.' · ліміт вичерпано до 1 числа' : $line;
    }

    public function testCinema(string $provider): RedirectResponse
    {
        $meta = $this->cinemaProviders()[$provider] ?? abort(404);
        $result = $meta['configured'] ? ($meta['test'])() : false;
        Cache::forget('cinema.meta.down.'.$provider);
        // Детальна перевірка повертає ['ok', 'message'] — показуємо, що саме відповіло.
        if (is_array($result)) {
            Log::info('admin: integration test', ['provider' => $provider, 'ok' => $result['ok']]);
            Inertia::flash('toast', ['type' => $result['ok'] ? 'success' : 'error', 'message' => $meta['label']."\n".$result['message']]);

            return back();
        }
        $ok = $result === true;

        Inertia::flash('toast', $ok
            ? ['type' => 'success', 'message' => $meta['label'].' відповідає — підключення працює ✅']
            : ['type' => 'error', 'message' => $meta['configured'] ? $meta['label'].' відхилив ключ або недоступний.' : 'Спершу збережіть ключі.']);

        return back();
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function cinemaCards(): array
    {
        $cards = [];
        foreach ($this->cinemaProviders() as $key => $provider) {
            $fields = [];
            foreach ($this->providerFields($provider) as $field) {
                $setting = $field['setting'] ?? null;
                $setting = is_string($setting) ? $setting : '';
                $type = $field['type'] ?? null;
                $value = $type === 'secret' ? $this->settings->secret($setting) : $this->settings->get($setting);
                $env = $field['env'] ?? null;
                $fields[] = [
                    'name' => $field['name'] ?? null,
                    'label' => $field['label'] ?? null,
                    'type' => $type,
                    'placeholder' => $field['placeholder'] ?? null,
                    'help' => $field['help'] ?? null,
                    // Довідка за значком (?): що робить поле й які моделі підходять.
                    'info' => $field['info'] ?? null,
                    'options' => $field['options'] ?? null,
                    'value' => $type === 'secret' ? null : $value,
                    'hint' => $type === 'secret' ? $this->hint(is_string($value) && $value !== '' ? $value : (is_string($env) ? $env : null)) : null,
                    'from_env' => blank($value) && filled($env),
                ];
            }
            $cards[] = [
                'key' => $key,
                'label' => $provider['label'] ?? null,
                'group' => $provider['group'] ?? null,
                'description' => $provider['description'] ?? null,
                'docs' => $provider['docs'] ?? null,
                'steps' => $provider['steps'] ?? null,
                'configured' => $provider['configured'] ?? null,
                'stat' => $provider['stat'] ?? null,
                'fields' => $fields,
            ];
        }

        return $cards;
    }

    /**
     * @param  array<string, mixed>  $provider
     * @return list<array<string, mixed>>
     */
    private function providerFields(array $provider): array
    {
        $raw = $provider['fields'] ?? null;
        if (! is_array($raw)) {
            return [];
        }

        $fields = [];
        foreach ($raw as $field) {
            if (! is_array($field)) {
                continue;
            }
            $row = [];
            foreach ($field as $name => $value) {
                if (is_string($name)) {
                    $row[$name] = $value;
                }
            }
            $fields[] = $row;
        }

        return $fields;
    }

    /**
     * Опис кіно-інтеграцій: поля форми, правила валідації й перевірка з’єднання.
     *
     * @return array<string, array<string, mixed>>
     */
    private function cinemaProviders(): array
    {
        $url = ['nullable', 'string', 'max:500', 'url:https'];

        return [
            'discord' => [
                'label' => 'Discord',
                'group' => 'auth',
                'description' => 'Вхід і реєстрація в один клік, прив’язка Discord до профілю та RP-сімей. З ботом — автоматичний статус «Граю в…» з Discord Rich Presence і події серверів із Discord у календарі.',
                'docs' => 'https://discord.com/developers/applications',
                'steps' => [
                    'Discord Developer Portal → New Application → OAuth2.',
                    'Додайте Redirect: '.$this->discord->redirectUri(),
                    'Скопіюйте Client ID і Client Secret сюди.',
                    'Для статусу «Граю в…»: у тому ж застосунку → Bot → Reset Token, скопіюйте токен; увімкніть Presence Intent і Server Members Intent.',
                    'OAuth2 → URL Generator → scope «bot» → відкрийте посилання й додайте бота на Discord-сервер GameCon. ID сервера: ПКМ по серверу → «Копіювати ID» (потрібен режим розробника).',
                    'Гравці мають прив’язати Discord у GameCon, бути на цьому Discord-сервері й увімкнути показ активності.',
                    'Календар: якщо адміністрація проєкту GTA додасть цього ж бота на свій Discord (посилання — на сторінці сервера в розділі «Події»), заплановані події того Discord самі з’являться в календарі GameCon.',
                ],
                'configured' => $this->discord->configured(),
                'stat' => User::query()->whereNotNull('discord_id')->count().' профілів із Discord',
                'test' => fn () => $this->discord->testCredentials(),
                'fields' => [
                    ['name' => 'client_id', 'setting' => 'discord_client_id', 'type' => 'text', 'label' => 'Client ID', 'placeholder' => '123456789012345678',
                        'rules' => ['nullable', 'string', 'regex:/^\d{15,22}$/'], 'message' => 'Client ID Discord — це 15–22 цифри.'],
                    ['name' => 'client_secret', 'setting' => 'discord_client_secret', 'type' => 'secret', 'label' => 'Client Secret', 'env' => config('services.discord.client_secret'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9_\-]{20,64}$/'], 'message' => 'Client Secret містить недопустимі символи.'],
                    ['name' => 'bot_token', 'setting' => 'discord_bot_token', 'type' => 'secret', 'label' => 'Bot Token (статус «Граю в…»)', 'env' => config('services.discord.bot_token'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9_\-\.]{50,100}$/'], 'message' => 'Токен бота Discord має вигляд «MTA…xxx.yyy.zzz».'],
                    ['name' => 'guild_id', 'setting' => 'discord_guild_id', 'type' => 'text', 'label' => 'ID Discord-сервера GameCon', 'placeholder' => '123456789012345678',
                        'rules' => ['nullable', 'string', 'regex:/^\d{15,22}$/'], 'message' => 'ID сервера Discord — це 15–22 цифри.'],
                ],
            ],
            'firebase' => [
                'label' => 'Google (Firebase)',
                'group' => 'auth',
                'description' => 'Вхід через Google-акаунт за допомогою Firebase Authentication.',
                'docs' => 'https://console.firebase.google.com',
                'steps' => [
                    'Firebase Console → Authentication → Sign-in method → увімкніть Google.',
                    'Authentication → Settings → Authorized domains: додайте '.parse_url((string) config('app.url'), PHP_URL_HOST).'.',
                    'Project settings → Your apps → Web app: скопіюйте apiKey, authDomain, projectId, appId.',
                ],
                'configured' => $this->firebase->configured(),
                'stat' => User::query()->whereNotNull('google_id')->count().' профілів із Google',
                'test' => fn () => $this->firebase->testCredentials(),
                'fields' => [
                    ['name' => 'api_key', 'setting' => 'firebase_api_key', 'type' => 'text', 'label' => 'apiKey', 'placeholder' => 'AIzaSy…',
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9_\-]{30,60}$/'], 'message' => 'apiKey Firebase має вигляд AIzaSy…'],
                    ['name' => 'auth_domain', 'setting' => 'firebase_auth_domain', 'type' => 'text', 'label' => 'authDomain', 'placeholder' => 'gamecon.firebaseapp.com',
                        'help' => 'Можна лишити порожнім — візьмемо projectId.firebaseapp.com.',
                        'rules' => ['nullable', 'string', 'max:255', 'regex:/^[a-z0-9.\-]+$/'], 'message' => 'Вкажіть домен без https://'],
                    ['name' => 'project_id', 'setting' => 'firebase_project_id', 'type' => 'text', 'label' => 'projectId', 'placeholder' => 'gamecon-ua',
                        'rules' => ['nullable', 'string', 'regex:/^[a-z0-9\-]{4,40}$/'], 'message' => 'projectId — малі латинські літери, цифри й дефіс.'],
                    ['name' => 'app_id', 'setting' => 'firebase_app_id', 'type' => 'text', 'label' => 'appId', 'placeholder' => '1:1234567890:web:abc123',
                        'help' => 'Обов’язково: з номера проєкту в appId сервер перевіряє, що токен Google виданий саме вашому сайту.',
                        'rules' => ['nullable', 'string', 'max:100', 'regex:/^\d+:\d+:web:[0-9a-f]+$/'], 'message' => 'appId має вигляд 1:123…:web:…'],
                ],
            ],
            'push' => [
                'label' => 'Push-сповіщення (Firebase)',
                'group' => 'push',
                'description' => 'Сповіщення дзвіночка й нові повідомлення чатів приходять у застосунок GameCon, навіть коли він закритий.',
                'docs' => 'https://console.firebase.google.com',
                'steps' => [
                    'Firebase Console → Project settings → Cloud Messaging: переконайтеся, що Firebase Cloud Messaging API (V1) увімкнено.',
                    'Project settings → Service accounts → Generate new private key — завантажиться JSON-файл.',
                    'Відкрийте файл і вставте весь його вміст у поле нижче, потім натисніть «Перевірити».',
                    'Проєкт має бути тим самим, що й у google-services.json застосунку (пакет online.gamecon.app).',
                ],
                'configured' => $this->fcm->configured(),
                'stat' => PushDevice::query()->count().' пристроїв · '.PushDevice::query()->distinct()->count('user_id').' користувачів',
                'test' => fn () => $this->fcm->testCredentials(),
                'fields' => [
                    ['name' => 'service_account', 'setting' => 'fcm_service_account', 'type' => 'secret', 'label' => 'Ключ сервісного акаунта (JSON)', 'placeholder' => '{"type": "service_account", …}',
                        'env' => config('services.firebase.credentials'),
                        'rules' => ['nullable', 'string', 'max:10000', fn (string $attribute, mixed $value, \Closure $fail) => is_string($value) && FcmClient::parse($value) === null
                            ? $fail('Вставте повний JSON ключа сервісного акаунта Firebase (type: service_account).') : null],
                    ],
                ],
            ],
            'telegram_bot' => [
                'label' => 'Бот Telegram',
                'group' => 'bots',
                'description' => 'Офіційний бот GameCon: сім’ї, клани й спільноти додають його в свої групи одним натисканням. Події з кнопками «Піду / Не піду», нагадування, пости й меню — без команд.',
                'docs' => 'https://t.me/BotFather',
                'steps' => [
                    'Відкрийте @BotFather → /newbot, задайте ім’я (наприклад, GameCon) і username, скопіюйте токен сюди.',
                    'У @BotFather → /setjoingroups → Enable, щоб бота можна було додавати в групи.',
                    'Натисніть «Перевірити»: сайт запам’ятає @username бота й сам підключить вебхук '.url('/api/bots/telegram').'.',
                    'Далі керівники груп натискають «Додати в Telegram» у налаштуваннях своєї сім’ї, клану чи спільноти.',
                ],
                'configured' => app(TelegramApi::class)->token() !== null,
                'stat' => BotLink::query()->where('platform', BotLink::TELEGRAM)->count().' груп · '.User::query()->whereNotNull('telegram_id')->count().' прив’язаних акаунтів',
                'test' => function () {
                    $ok = app(TelegramApi::class)->connect(url('/api/bots/telegram')) !== null;
                    // Якщо вказано чат адміністраторів — заодно надсилаємо туди тестовий алерт.
                    if ($ok && app(AdminAlerts::class)->chat() !== null) {
                        $ok = app(AdminAlerts::class)->test();
                    }
                    Log::info('admin.integrations.telegram_test', ['admin_id' => auth()->id(), 'ok' => $ok]);

                    return $ok;
                },
                'fields' => [
                    ['name' => 'token', 'setting' => 'telegram_bot_token', 'type' => 'secret', 'label' => 'Токен бота', 'env' => config('services.telegram.bot_token'),
                        'rules' => ['nullable', 'string', 'regex:/^\d{6,12}:[A-Za-z0-9_-]{30,50}$/'], 'message' => 'Токен від @BotFather має вигляд 123456789:AA…'],
                    ['name' => 'admin_chat', 'setting' => 'admin_alert_chat', 'type' => 'text', 'label' => 'Чат для алертів адміністраторам', 'placeholder' => '-1001234567890 або @channel',
                        'help' => 'Сюди бот надсилатиме збої, нові помилки, невдалі платежі й скарги. Додайте бота в групу чи канал адмінів.',
                        'info' => 'ID чату дізнайтеся через @userinfobot (особистий) або перешліть повідомлення з групи боту @getidsbot. Для групи ID починається з -100. Для публічного каналу можна вказати @назву — бот має бути адміністратором каналу.',
                        'rules' => ['nullable', 'string', 'regex:/^(-?\d{5,20}|@[A-Za-z0-9_]{5,64})$/'], 'message' => 'Вкажіть числовий ID чату або @назву каналу.'],
                    ['name' => 'alert_errors', 'setting' => 'admin_alert_errors', 'type' => 'bool', 'label' => 'Алерт: Нові помилки сайту'],
                    ['name' => 'alert_health', 'setting' => 'admin_alert_health', 'type' => 'bool', 'label' => 'Алерт: Збої: черга задач, пуші, тривоги'],
                    ['name' => 'alert_payments', 'setting' => 'admin_alert_payments', 'type' => 'bool', 'label' => 'Алерт: Невдалі платежі'],
                    ['name' => 'alert_reports', 'setting' => 'admin_alert_reports', 'type' => 'bool', 'label' => 'Алерт: Скарги в черзі модерації'],
                ],
            ],
            'discord_bot' => [
                'label' => 'Бот Discord',
                'group' => 'bots',
                'description' => 'Той самий застосунок Discord, що й для входу: бот публікує картки з кнопками в обраний канал сервера групи й видає ролі за складом.',
                'docs' => 'https://discord.com/developers/applications',
                'steps' => [
                    'Client ID, Client Secret і Bot Token беруться з блоку «Discord» вище — вони вже мають бути заповнені.',
                    'Developer Portal → ваш застосунок → OAuth2 → Redirects: додайте '.route('bots.discord.callback').'.',
                    'General Information → скопіюйте Public Key сюди.',
                    'Там же Interactions Endpoint URL: '.url('/api/bots/discord/interactions').' — збережіть (Discord перевірить адресу; спершу збережіть Public Key тут і задеплойте).',
                    'Ролі: роль бота на сервері групи має бути вище за ролі, які він видає.',
                ],
                'configured' => app(DiscordApi::class)->configured() && app(DiscordApi::class)->publicKey() !== null,
                'stat' => BotLink::query()->where('platform', BotLink::DISCORD)->count().' серверів',
                'test' => fn () => app(DiscordApi::class)->publicKey() !== null && $this->discord->testCredentials(),
                'fields' => [
                    ['name' => 'public_key', 'setting' => 'discord_public_key', 'type' => 'text', 'label' => 'Public Key', 'placeholder' => '64 символи hex',
                        'env' => config('services.discord.public_key'),
                        'rules' => ['nullable', 'string', 'regex:/^[0-9a-fA-F]{64}$/'], 'message' => 'Public Key — 64 символи 0–9, a–f.'],
                ],
            ],
            'twitch' => [
                'label' => 'Twitch',
                'group' => 'bots',
                'description' => '«Зараз у стрімі»: сайт сам бачить, коли гравці з каналом Twitch виходять в ефір, і показує LIVE. YouTube працює без ключа.',
                'docs' => 'https://dev.twitch.tv/console/apps',
                'steps' => [
                    'dev.twitch.tv → Your Console → Applications → Register Your Application.',
                    'OAuth Redirect URL: '.url('/').' (не використовується, але поле обов’язкове), Category: Website Integration.',
                    'Скопіюйте Client ID, натисніть New Secret і скопіюйте Client Secret сюди.',
                ],
                'configured' => filled($this->settings->get('twitch_client_id')) && $this->settings->secret('twitch_client_secret') !== null,
                'stat' => UserStream::query()->count().' каналів · '.UserStream::query()->where('is_live', true)->count().' зараз в ефірі',
                'test' => fn () => app(LiveStreams::class)->testTwitch(),
                'fields' => [
                    ['name' => 'client_id', 'setting' => 'twitch_client_id', 'type' => 'text', 'label' => 'Client ID', 'placeholder' => 'abcd1234…',
                        'rules' => ['nullable', 'string', 'regex:/^[a-z0-9]{20,40}$/'], 'message' => 'Client ID Twitch — 20–40 малих літер і цифр.'],
                    ['name' => 'client_secret', 'setting' => 'twitch_client_secret', 'type' => 'secret', 'label' => 'Client Secret',
                        'rules' => ['nullable', 'string', 'regex:/^[a-z0-9]{20,40}$/'], 'message' => 'Client Secret Twitch — 20–40 малих літер і цифр.'],
                ],
            ],
            'sightengine' => [
                'label' => 'Автоперевірка фото (Sightengine)',
                'group' => 'bots',
                'description' => 'Кожне фото в альбомах і записах перевіряється на відвертий вміст: сумнівні розмиваються, відверті йдуть у Модерація → «Фото на перевірці».',
                'docs' => 'https://sightengine.com/docs/nudity-detection-model-2.1',
                'steps' => [
                    'Зареєструйтеся на sightengine.com (є безкоштовний тариф).',
                    'Dashboard → API keys: скопіюйте API user і API secret сюди й натисніть «Перевірити».',
                ],
                'configured' => app(NsfwCheck::class)->configured(),
                'stat' => ImageFlag::query()->where('status', ImageFlag::PENDING)->count().' фото чекають рішення',
                'test' => fn () => app(NsfwCheck::class)->test(),
                'fields' => [
                    ['name' => 'user', 'setting' => 'sightengine_user', 'type' => 'text', 'label' => 'API user', 'placeholder' => '123456789',
                        'rules' => ['nullable', 'string', 'regex:/^\d{5,15}$/'], 'message' => 'API user — це число.'],
                    ['name' => 'secret', 'setting' => 'sightengine_secret', 'type' => 'secret', 'label' => 'API secret',
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{16,64}$/'], 'message' => 'API secret — латинські літери й цифри.'],
                ],
            ],
            'voice' => [
                'label' => 'Голосові кімнати (LiveKit)',
                'group' => 'voice',
                'description' => 'Голосові канали сімей і спільнот на сайті й у застосунку — як у Discord. Звук іде через ваш сервер LiveKit.',
                'docs' => 'https://docs.livekit.io/home/self-hosting/deployment/',
                'steps' => [
                    'Встановіть LiveKit на сервер: sudo bash deploy/livekit/setup-livekit.sh — скрипт видасть адресу, API Key і Secret.',
                    'Вставте їх нижче й натисніть «Перевірити».',
                    'Вебхук LiveKit скрипт уже налаштував на '.url('/api/livekit/webhook').' — так сайт бачить, хто в кімнаті.',
                ],
                'configured' => $this->livekit->configured(),
                'stat' => VoiceRoom::query()->count().' кімнат · '.VoiceParticipant::query()->count().' зараз у голосі',
                'test' => fn () => $this->livekit->test(),
                'fields' => [
                    ['name' => 'url', 'setting' => 'livekit_url', 'type' => 'text', 'label' => 'Адреса сервера', 'placeholder' => 'wss://voice.gamecon.online',
                        'env' => config('services.livekit.url'),
                        'rules' => ['nullable', 'string', 'max:255', 'regex:#^wss?://[^\s]+$#'], 'message' => 'Адреса має починатися з wss://'],
                    ['name' => 'api_key', 'setting' => 'livekit_api_key', 'type' => 'text', 'label' => 'API Key', 'placeholder' => 'APIxxxxxxxx',
                        'env' => config('services.livekit.key'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9_\-]{6,64}$/'], 'message' => 'API Key — латинські літери й цифри.'],
                    ['name' => 'api_secret', 'setting' => 'livekit_api_secret', 'type' => 'secret', 'label' => 'API Secret',
                        'env' => config('services.livekit.secret'),
                        'rules' => ['nullable', 'string', 'min:16', 'max:128'], 'message' => 'Секрет LiveKit — щонайменше 16 символів.'],
                ],
            ],
            'edge' => [
                'label' => 'Edge-вузол: сервер голосу й файлів',
                'group' => 'voice',
                'description' => 'Окремий сервер (напр. Oracle Cloud) з LiveKit і кешем файлів. Тут обираєте, хто обслуговує голос і файли — основний сервер чи вузол. Якщо вузол перестає відповідати, сайт за 1–2 хвилини сам повертається на основний.',
                'steps' => [
                    'На вузлі: sudo LIVEKIT_API_KEY=… LIVEKIT_API_SECRET=… bash deploy/edge/setup-edge.sh — наприкінці скрипт покаже адресу вузла.',
                    'Вставте адресу нижче й натисніть «Перевірити» — має відповісти /edge-health.',
                    'Перемкніть «Сервер голосу» й «Сервер файлів» на «Edge-вузол». Повернути — так само, на «Основний».',
                ],
                'configured' => app(EdgeNode::class)->host() !== null,
                'stat' => (function () {
                    $edge = app(EdgeNode::class);
                    $state = $edge->host() === null ? 'адреса не задана' : ($edge->healthy() ? 'вузол відповідає' : 'вузол не відповідає — працює основний');

                    return 'Голос: '.($edge->voice() ? 'вузол' : 'основний').' · файли: '.($edge->cdn() ? 'вузол' : 'основний').' · '.$state;
                })(),
                'test' => fn () => app(EdgeNode::class)->test(),
                'fields' => [
                    ['name' => 'host', 'setting' => 'edge_host', 'type' => 'text', 'label' => 'Адреса вузла', 'placeholder' => 'https://1-2-3-4.sslip.io',
                        'rules' => ['nullable', 'string', 'max:255', 'regex:#^(https://)?[A-Za-z0-9.\-]+$#'], 'message' => 'Лише https://ім’я-вузла, без шляху.'],
                    ['name' => 'voice', 'setting' => 'edge_voice', 'type' => 'select', 'label' => 'Сервер голосу',
                        'options' => [['value' => 'main', 'label' => 'Основний'], ['value' => 'edge', 'label' => 'Edge-вузол']],
                        'rules' => ['nullable', 'in:main,edge'], 'message' => 'Оберіть сервер.'],
                    ['name' => 'cdn', 'setting' => 'edge_cdn', 'type' => 'select', 'label' => 'Сервер файлів (збірка, фото, відео)',
                        'options' => [['value' => 'main', 'label' => 'Основний'], ['value' => 'edge', 'label' => 'Edge-вузол']],
                        'rules' => ['nullable', 'in:main,edge'], 'message' => 'Оберіть сервер.'],
                    ['name' => 'api_key', 'setting' => 'edge_livekit_api_key', 'type' => 'text', 'label' => 'API Key LiveKit на вузлі (порожньо — як в основного)', 'placeholder' => 'APIxxxxxxxx',
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9_\-]{6,64}$/'], 'message' => 'API Key — латинські літери й цифри.'],
                    ['name' => 'api_secret', 'setting' => 'edge_livekit_api_secret', 'type' => 'secret', 'label' => 'API Secret LiveKit на вузлі',
                        'rules' => ['nullable', 'string', 'min:16', 'max:128'], 'message' => 'Секрет LiveKit — щонайменше 16 символів.'],
                ],
            ],
            'backups' => [
                'label' => 'Копії бази в хмару (S3)',
                'group' => 'backups',
                'description' => 'Щоденна копія бази (04:10) ще й іде в S3-сумісне сховище — Cloudflare R2, Backblaze B2, AWS S3 чи Wasabi. Перед відправкою шифрується вашим паролем: без нього копію ніхто не прочитає, навіть сховище.',
                'docs' => 'https://developers.cloudflare.com/r2/api/s3/tokens/',
                'steps' => [
                    'Створіть кошик (bucket) у сховищі. Cloudflare R2: 10 ГБ безкоштовно.',
                    'Створіть ключ доступу з правами читання й запису лише на цей кошик (R2: Manage R2 API Tokens → Object Read & Write).',
                    'Вставте адресу сховища (R2: https://<account-id>.r2.cloudflarestorage.com), кошик, Access Key і Secret.',
                    'Придумайте пароль шифрування (від 12 символів) і збережіть його поза сервером — у менеджері паролів. Без нього копію не відновити.',
                    'Натисніть «Перевірити», потім «Зробити копію» в «Система». Відновлення: php artisan gc:backup-decrypt файл.enc',
                ],
                'configured' => app(Backups::class)->cloudReady(),
                'stat' => (function () {
                    $status = app(Backups::class)->cloudStatus();
                    if ($status === null) {
                        return 'Копій у хмарі ще не було';
                    }
                    $when = Carbon::parse($status['at'])->timezone('Europe/Kyiv')->format('d.m H:i');

                    return $status['ok'] ? "Остання копія в хмарі: {$when} · {$status['file']}" : "Помилка {$when}: {$status['error']}";
                })(),
                'test' => fn () => app(S3Storage::class)->test(),
                'fields' => [
                    ['name' => 'endpoint', 'setting' => 'backup_s3_endpoint', 'type' => 'text', 'label' => 'Адреса сховища (S3 endpoint)', 'placeholder' => 'https://<account-id>.r2.cloudflarestorage.com',
                        'rules' => ['nullable', 'string', 'max:255', 'regex:#^https://[A-Za-z0-9.\-]+(:\d+)?/?$#'], 'message' => 'Лише https://адреса, без шляху й кошика.'],
                    ['name' => 'region', 'setting' => 'backup_s3_region', 'type' => 'text', 'label' => 'Регіон (R2 — auto)', 'placeholder' => 'auto',
                        'rules' => ['nullable', 'string', 'regex:/^[a-z0-9\-]{2,32}$/'], 'message' => 'Регіон — як «auto» чи «eu-central-1».'],
                    ['name' => 'bucket', 'setting' => 'backup_s3_bucket', 'type' => 'text', 'label' => 'Кошик (bucket)', 'placeholder' => 'gamecon-backups',
                        'rules' => ['nullable', 'string', 'regex:/^[a-z0-9][a-z0-9.\-]{1,62}$/'], 'message' => 'Назва кошика — малі латинські літери, цифри, крапки й дефіси.'],
                    ['name' => 'key', 'setting' => 'backup_s3_key', 'type' => 'text', 'label' => 'Access Key ID', 'placeholder' => 'AKIA… / ключ R2',
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{16,128}$/'], 'message' => 'Access Key — латинські літери й цифри.'],
                    ['name' => 'secret', 'setting' => 'backup_s3_secret', 'type' => 'secret', 'label' => 'Secret Access Key',
                        'rules' => ['nullable', 'string', 'min:20', 'max:128'], 'message' => 'Secret — щонайменше 20 символів.'],
                    ['name' => 'prefix', 'setting' => 'backup_s3_prefix', 'type' => 'text', 'label' => 'Тека в кошику', 'placeholder' => 'gamecon',
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9_\-\/]{0,64}$/'], 'message' => 'Тека — латинські літери, цифри, «-», «_» і «/».'],
                    ['name' => 'passphrase', 'setting' => 'backup_passphrase', 'type' => 'secret', 'label' => 'Пароль шифрування копій (збережіть поза сервером!)',
                        'rules' => ['nullable', 'string', 'min:12', 'max:200'], 'message' => 'Пароль — щонайменше 12 символів.'],
                    ['name' => 'keep', 'setting' => 'backup_cloud_keep', 'type' => 'text', 'label' => 'Скільки копій тримати (за замовчуванням 30)', 'placeholder' => '30',
                        'rules' => ['nullable', 'integer', 'min:3', 'max:365'], 'message' => 'Від 3 до 365 копій.'],
                ],
            ],
            'dev_pro' => [
                'label' => 'Пакет для розробників (GameCon Dev Pro)',
                'group' => 'developers',
                'description' => 'Платний пакет на 30 днів, оплата карткою через банк (на сайті й у ПК) або Google Play (у застосунку). Оберіть, що входить: більше застосунків, вищий ліміт API, ШІ-відповіді для форумів і ботів (з місячною квотою) і пріоритет у підтримці. Зміни діють одразу для всіх, хто має пакет.',
                'docs' => url('/developers'),
                'steps' => [
                    'Увімкніть продаж; ціну за 30 днів задайте в Білінг → Товари (dev_pro_month).',
                    'Позначте функції, що входять у пакет, і задайте ліміти.',
                    'ШІ-відповіді працюють, коли підключено «Штучний інтелект» (Інтеграції).',
                ],
                'configured' => app(DeveloperPro::class)->offered(),
                'stat' => (function () {
                    $active = User::query()->where('preferences->dev_pro_until', '>', now()->toIso8601String())->count();

                    return app(DeveloperPro::class)->offered() ? "Продається · активних пакетів: {$active}" : "Не продається · активних пакетів: {$active}";
                })(),
                'fields' => [
                    ['name' => 'enabled', 'setting' => 'dev_pro_enabled', 'type' => 'bool', 'label' => 'Продавати пакет', 'rules' => ['required', 'boolean']],
                    ['name' => 'f_apps', 'setting' => 'dev_pro_f_apps', 'type' => 'bool', 'label' => 'Більше застосунків', 'rules' => ['required', 'boolean']],
                    ['name' => 'apps', 'setting' => 'dev_pro_apps', 'type' => 'text', 'label' => 'Застосунків з пакетом (без — 10)', 'placeholder' => '30',
                        'rules' => ['nullable', 'integer', 'min:10', 'max:500'], 'message' => 'Від 10 до 500.'],
                    ['name' => 'f_rate', 'setting' => 'dev_pro_f_rate', 'type' => 'bool', 'label' => 'Вищий ліміт запитів API', 'rules' => ['required', 'boolean']],
                    ['name' => 'rate', 'setting' => 'dev_pro_rate', 'type' => 'text', 'label' => 'Запитів за хвилину з пакетом (без — 120)', 'placeholder' => '600',
                        'rules' => ['nullable', 'integer', 'min:120', 'max:10000'], 'message' => 'Від 120 до 10 000.'],
                    ['name' => 'f_ai', 'setting' => 'dev_pro_f_ai', 'type' => 'bool', 'label' => 'ШІ-відповіді для форуму й ботів', 'rules' => ['required', 'boolean']],
                    ['name' => 'ai_quota', 'setting' => 'dev_pro_ai_quota', 'type' => 'text', 'label' => 'ШІ-відповідей на місяць', 'placeholder' => '1000',
                        'rules' => ['nullable', 'integer', 'min:1', 'max:1000000'], 'message' => 'Ціле число від 1.'],
                    ['name' => 'f_support', 'setting' => 'dev_pro_f_support', 'type' => 'bool', 'label' => 'Пріоритет у підтримці', 'rules' => ['required', 'boolean']],
                ],
            ],
            'igdb' => [
                'label' => 'Каталог ігор (IGDB)',
                'group' => 'games',
                'description' => 'Основне джерело каталогу мультиплеєрних ігор (база Twitch): ПК, телефони й консолі — обкладинки, жанри й прямі посилання на Steam, Google Play, App Store, Epic та інші магазини.',
                'docs' => 'https://api-docs.igdb.com/#account-creation',
                'steps' => [
                    'Увійдіть на dev.twitch.tv акаунтом Twitch (потрібна двоетапна автентифікація в налаштуваннях Twitch).',
                    'Your Console → Applications → Register Your Application: назва будь-яка, OAuth Redirect URL — http://localhost, категорія — Website Integration, тип клієнта — Confidential.',
                    'Відкрийте застосунок (Manage), скопіюйте Client ID, натисніть «New Secret» і скопіюйте Client Secret.',
                    'Вставте обидва значення нижче й натисніть «Перевірити». Безкоштовно.',
                    'Каталог оновлюється щодня о 04:40; першу синхронізацію можна запустити одразу: php artisan games:sync',
                ],
                'configured' => $this->igdb->configured(),
                'stat' => Game::query()->whereNotNull('igdb_id')->count().' ігор з IGDB · усього '.Game::query()->count(),
                'test' => fn () => $this->igdb->test(),
                'fields' => [
                    ['name' => 'client_id', 'setting' => 'igdb_client_id', 'type' => 'text', 'label' => 'Client ID', 'placeholder' => 'abcdefghij0123456789abcdefghij',
                        'env' => config('services.igdb.client_id'),
                        'rules' => ['nullable', 'string', 'regex:/^[a-z0-9]{20,40}$/'], 'message' => 'Client ID — 20–40 малих латинських літер і цифр.'],
                    ['name' => 'client_secret', 'setting' => 'igdb_client_secret', 'type' => 'secret', 'label' => 'Client Secret',
                        'env' => config('services.igdb.client_secret'),
                        'rules' => ['nullable', 'string', 'regex:/^[a-z0-9]{20,40}$/'], 'message' => 'Client Secret — 20–40 малих латинських літер і цифр.'],
                ],
            ],
            'rawg' => [
                'label' => 'Каталог ігор (RAWG)',
                'group' => 'games',
                'description' => 'Друге джерело каталогу. Разом з IGDB: ігри, яких немає в IGDB, додаткові платформи й посилання на магазини. Картка гри з IGDB лишається основною.',
                'docs' => 'https://rawg.io/apidocs',
                'steps' => [
                    'Зареєструйтеся на rawg.io і відкрийте rawg.io/apidocs → «Get API Key» (безкоштовно, до 20 000 запитів на місяць).',
                    'Вставте ключ нижче й натисніть «Перевірити».',
                    'Каталог оновлюється щодня о 04:40; першу синхронізацію можна запустити одразу: php artisan games:sync',
                ],
                'configured' => $this->games->key() !== null,
                'stat' => Game::query()->whereNotNull('rawg_id')->count().' ігор з RAWG',
                'test' => fn () => $this->games->test(),
                'fields' => [
                    ['name' => 'key', 'setting' => 'rawg_key', 'type' => 'secret', 'label' => 'API Key', 'env' => config('services.rawg.key'),
                        'rules' => ['nullable', 'string', 'regex:/^[a-f0-9]{32}$/'], 'message' => 'Ключ RAWG — 32 символи (цифри й літери a–f).'],
                ],
            ],
            'kodik' => [
                'label' => 'Відеоплеєр 1 — ключ партнера',
                'group' => 'players',
                'description' => 'Плеєр 1: усі озвучки, пошук та автоімпорт фільмів, серіалів і аніме.',
                'steps' => ['Отримайте API-токен у кабінеті партнера плеєра.', 'Вставте токен і натисніть «Перевірити».', 'Увімкніть автонаповнення в Адмінка → Кіно.'],
                'configured' => $this->kodik->configured(),
                'stat' => MovieSource::query()->where('provider', 'kodik')->count().' плеєрів у каталозі',
                'test' => fn () => $this->kodik->test(),
                'fields' => [
                    ['name' => 'token', 'setting' => 'kodik_token', 'type' => 'secret', 'label' => 'API-токен', 'env' => config('services.kodik.token'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{16,64}$/'], 'message' => 'Токен Плеєра 1 — це 16–64 латинські літери та цифри.'],
                    // Прямі посилання на потоки (video-links) — для власного плеєра застосунку. Ключ видає партнер плеєра 1.
                    ['name' => 'links_key', 'setting' => 'kodik_links_key', 'type' => 'secret', 'label' => 'Ключ прямих посилань (video-links) — для плеєра застосунку; порожньо — використовується токен Плеєра 1', 'env' => config('services.kodik.links_key'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{16,64}$/'], 'message' => 'Ключ — 16–64 латинські літери та цифри.'],
                ],
            ],
            'flixcdn' => [
                'label' => 'Відеоплеєр 3 — ключ партнера',
                'group' => 'players',
                'description' => 'Плеєр 3: плеєр за шаблоном адреси та автоімпорт через API з кабінету партнера.',
                'steps' => [
                    'Отримайте токен і адреси API в кабінеті партнера плеєра (або в його підтримці).',
                    'Шаблон плеєра: адреса iframe з {imdb_id} та {token}.',
                    'Пошук API: адреса з {token} та {imdb_id} або {title}. Оновлення: з {token} і {page}.',
                ],
                'configured' => $this->flixcdn->configured() || $this->flixcdnApi->configured(),
                'stat' => MovieSource::query()->where('provider', 'flixcdn')->count().' плеєрів у каталозі',
                'test' => fn () => $this->flixcdnApi->configured() ? $this->flixcdnApi->test() : $this->flixcdn->configured(),
                'fields' => [
                    ['name' => 'token', 'setting' => 'flixcdn_token', 'type' => 'secret', 'label' => 'Токен', 'env' => config('services.flixcdn.token'),
                        'rules' => ['nullable', 'string', 'max:2000', 'regex:/^[A-Za-z0-9_\-.]+$/'], 'message' => 'Токен містить недопустимі символи.'],
                    ['name' => 'template', 'setting' => 'flixcdn_template', 'type' => 'url', 'label' => 'Шаблон плеєра',
                        'placeholder' => 'https://player.example/?imdb={imdb_id}&token={token}', 'help' => 'Підставляються {imdb_id} і {token}; працюють і інші ID з кабінету партнера.',
                        'rules' => [...$url, $this->placeholderRule(['{kinopoisk_id}', '{imdb_id}'])]],
                    ['name' => 'api_search', 'setting' => 'flixcdn_api_search', 'type' => 'url', 'label' => 'API: пошук',
                        'placeholder' => 'https://api.example/search?token={token}&imdb_id={imdb_id}', 'help' => 'Для імпорту й оновлення плеєрів окремого фільму.',
                        'rules' => [...$url, $this->placeholderRule(['{kinopoisk_id}', '{imdb_id}', '{title}'])]],
                    ['name' => 'api_updates', 'setting' => 'flixcdn_api_updates', 'type' => 'url', 'label' => 'API: оновлення',
                        'placeholder' => 'https://api.example/updates?token={token}&page={page}', 'help' => 'Список новинок для автонаповнення.',
                        'rules' => $url],
                    ['name' => 'translation_param', 'setting' => 'flixcdn_translation_param', 'type' => 'text', 'label' => 'Параметр озвучки',
                        'placeholder' => 'translation', 'help' => 'Кожна озвучка з API стає окремим плеєром: до адреси додається ?параметр=ID озвучки. Порожньо — типово translation; «-» — не розбивати (один плеєр «Усі озвучки»).',
                        'rules' => ['nullable', 'string', 'max:40', 'regex:/^(-|[A-Za-z_][A-Za-z0-9_\-\[\]]*)$/'], 'message' => 'Латинські літери, цифри, _ або «-».'],
                ],
            ],
            'videoseed' => [
                'label' => 'Відеоплеєр 2 — ключ партнера',
                'group' => 'players',
                'description' => 'Плеєр 2: фільми й серіали з озвучками, пошук за ID каталогу, IMDb і TMDB, автоімпорт новинок.',
                'steps' => [
                    'Отримайте API-токен у профілі кабінету партнера плеєра.',
                    'Вставте токен і натисніть «Перевірити».',
                    'Адмінка → Кіно: позначте Плеєр 2 в автонаповненні, а в «Плеєри» — порядок вкладок і озвучки.',
                ],
                'configured' => app(VideoseedClient::class)->configured(),
                'stat' => MovieSource::query()->where('provider', 'videoseed')->count().' плеєрів у каталозі',
                'test' => fn () => app(VideoseedClient::class)->test(),
                'fields' => [
                    ['name' => 'token', 'setting' => 'videoseed_token', 'type' => 'secret', 'label' => 'API-токен', 'env' => config('services.videoseed.token'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{16,64}$/'], 'message' => 'Токен Плеєра 2 — це 16–64 латинські літери та цифри.'],
                ],
            ],
            'tmdb' => [
                'label' => 'TMDB',
                'group' => 'metadata',
                'description' => 'Українські назви й описи, якісні постери та фони, трейлери, рейтинг TMDB.',
                'docs' => 'https://www.themoviedb.org/settings/api',
                'steps' => ['Увійдіть на themoviedb.org → Settings → API.', 'Скопіюйте «API Read Access Token» (або API Key).'],
                'configured' => $this->tmdb->configured(),
                'test' => fn () => $this->safe(fn () => $this->tmdb->test()),
                'fields' => [
                    ['name' => 'token', 'setting' => 'tmdb_token', 'type' => 'secret', 'label' => 'API Read Access Token або API Key', 'env' => config('services.tmdb.token'),
                        'rules' => ['nullable', 'string', 'max:1000', 'regex:/^[A-Za-z0-9_\-.]+$/'], 'message' => 'Ключ TMDB містить недопустимі символи.'],
                    ['name' => 'language', 'setting' => 'tmdb_language', 'type' => 'select', 'label' => 'Мова метаданих',
                        'options' => [['value' => 'uk-UA', 'label' => 'Українська'], ['value' => 'ru-RU', 'label' => 'Російська'], ['value' => 'en-US', 'label' => 'Англійська']],
                        'rules' => ['required', Rule::in(['uk-UA', 'ru-RU', 'en-US'])]],
                ],
            ],
            'shikimori' => [
                'label' => 'Shikimori',
                'group' => 'metadata',
                'description' => 'Аніме: назви, описи, жанри, епізоди та рейтинг. Ключ не потрібен.',
                'docs' => 'https://shikimori.one/api/doc',
                'steps' => ['Працює без ключа.', 'Якщо основний домен недоступний, вкажіть дзеркало.'],
                'configured' => $this->shikimori->configured(),
                'test' => fn () => $this->safe(fn () => $this->shikimori->test()),
                'fields' => [
                    ['name' => 'enabled', 'setting' => 'shikimori_enabled', 'type' => 'bool', 'label' => 'Використовувати Shikimori', 'rules' => ['required', 'boolean']],
                    ['name' => 'url', 'setting' => 'shikimori_url', 'type' => 'url', 'label' => 'Дзеркало', 'placeholder' => 'https://shikimori.one', 'rules' => $url],
                ],
            ],
            'steam' => [
                'label' => 'Steam',
                'group' => 'games',
                'description' => 'Автоматичний статус «Граю в…» для ПК-ігор: хто прив’язав профіль Steam, у того статус ставиться сам.',
                'docs' => 'https://steamcommunity.com/dev/apikey',
                'steps' => [
                    'Відкрийте steamcommunity.com/dev/apikey (потрібен акаунт Steam), домен — gamecon.online.',
                    'Скопіюйте ключ сюди й натисніть «Перевірити».',
                    'Гравці прив’язують профіль у Налаштування → «Граю в…»; профіль і «Деталі гри» в Steam мають бути відкриті.',
                ],
                'configured' => $this->steam->configured(),
                'stat' => User::query()->whereNotNull('steam_id')->count().' профілів зі Steam',
                'test' => fn () => $this->steam->test(),
                'fields' => [
                    ['name' => 'key', 'setting' => 'steam_api_key', 'type' => 'secret', 'label' => 'Web API Key', 'env' => config('services.steam.key'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-F0-9]{32}$/'], 'message' => 'Ключ Steam — 32 символи (цифри й літери A–F).'],
                ],
            ],
            'faceit' => [
                'label' => 'Faceit',
                'group' => 'games',
                'description' => 'Статистика матчів CS2 у профілі: рівень і ELO Faceit, K/D, відсоток перемог, останні матчі. Без ключа блок CS2 сховано (Dota 2 працює через OpenDota без ключа).',
                'docs' => 'https://developers.faceit.com',
                'steps' => [
                    'Увійдіть на developers.faceit.com → App Studio → створіть застосунок GameCon.',
                    'У застосунку → API Keys → «Create» → тип Server side. Скопіюйте ключ сюди й натисніть «Перевірити». Безкоштовно.',
                    'Гравці прив’язують Steam у Налаштування → «Граю в…» — статистика підтягнеться сама.',
                ],
                'configured' => app(MatchStats::class)->faceitConfigured(),
                'test' => fn () => app(MatchStats::class)->testFaceit(),
                'fields' => [
                    ['name' => 'key', 'setting' => 'faceit_api_key', 'type' => 'secret', 'label' => 'Server-side API key', 'env' => config('services.faceit.key'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9-]{20,64}$/'], 'message' => 'Ключ Faceit — латинські літери, цифри й дефіси.'],
                ],
            ],
            'acoustid' => [
                'label' => 'AcoustID (розпізнавання за звуком)',
                'group' => 'music',
                'description' => 'Відбиток Chromaprint (fpcalc) кожного завантаженого треку → AcoustID → запис MusicBrainz: точні назва, альбом, рік, номер доріжки й обкладинка з Cover Art Archive навіть без тегів у файлі.',
                'docs' => 'https://acoustid.org/new-application',
                'steps' => [
                    'Увійдіть на acoustid.org (через MusicBrainz або Google) → «Register a new application».',
                    'Назва — GameCon, версія — 1.0, сайт — '.url('/').'. Скопіюйте API key застосунку сюди. Безкоштовно.',
                    'На сервері має бути fpcalc: sudo apt-get install libchromaprint-tools (deploy/remote.sh ставить сам).',
                    'Старі треки: Адмінка → Музика → «Оновити метадані» або php artisan music:enrich.',
                ],
                'configured' => app(AcoustId::class)->configured(),
                'stat' => app(AudioProbe::class)->fpcalc() !== null ? 'fpcalc встановлено' : 'fpcalc не знайдено на сервері',
                'test' => fn () => app(AcoustId::class)->test(),
                'fields' => [
                    ['name' => 'key', 'setting' => 'acoustid_key', 'type' => 'secret', 'label' => 'API key застосунку', 'env' => config('services.acoustid.key'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{6,32}$/'], 'message' => 'Ключ AcoustID — латинські літери й цифри.'],
                ],
            ],
            'lastfm' => [
                'label' => 'Last.fm',
                'group' => 'music',
                'description' => 'Жанри з тегів слухачів, біографії й схожі виконавці для сторінок виконавців, підказки альбому. Фото Last.fm не використовуємо (там заглушки).',
                'docs' => 'https://www.last.fm/api/account/create',
                'steps' => [
                    'Увійдіть на last.fm → «Create API account»: назва — GameCon, опис і сайт — '.url('/').'.',
                    'Скопіюйте «API key» сюди (Shared secret не потрібен). Безкоштовно.',
                ],
                'configured' => app(LastFm::class)->configured(),
                'test' => fn () => app(LastFm::class)->test(),
                'fields' => [
                    ['name' => 'key', 'setting' => 'lastfm_key', 'type' => 'secret', 'label' => 'API key', 'env' => config('services.lastfm.key'),
                        'rules' => ['nullable', 'string', 'regex:/^[a-f0-9]{32}$/'], 'message' => 'API key Last.fm — 32 символи 0–9, a–f.'],
                ],
            ],
            'discogs' => [
                'label' => 'Discogs',
                'group' => 'music',
                'description' => 'Рік, лейбл, жанри й стилі, номер доріжки й обкладинка релізу; фото й опис виконавця. До 60 запитів на хвилину.',
                'docs' => 'https://www.discogs.com/settings/developers',
                'steps' => [
                    'Увійдіть на discogs.com → Settings → Developers → «Generate new token».',
                    'Скопіюйте Personal access token сюди. Безкоштовно.',
                ],
                'configured' => app(Discogs::class)->configured(),
                'test' => fn () => app(Discogs::class)->test(),
                'fields' => [
                    ['name' => 'token', 'setting' => 'discogs_token', 'type' => 'secret', 'label' => 'Personal access token', 'env' => config('services.discogs.token'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{20,64}$/'], 'message' => 'Токен Discogs — латинські літери й цифри.'],
                ],
            ],
            'deepl' => [
                'label' => 'DeepL',
                'group' => 'translate',
                'description' => 'Автопереклад інтерфейсу на додані мови (Адмінка → Мови) і кнопка «Перекласти» під записами та коментарями.',
                'docs' => 'https://www.deepl.com/pro-api',
                'steps' => [
                    'Зареєструйтеся на deepl.com → DeepL API (Free — до 500 000 символів на місяць безкоштовно, або Pro).',
                    'Account → API Keys → скопіюйте ключ. Ключ Free закінчується на «:fx».',
                    'Вставте ключ нижче й натисніть «Перевірити», потім додайте мови в Адмінці → Мови.',
                ],
                'configured' => $this->deepl->configured(),
                // DeepL рахує символи тексту з пробілами й розділовими знаками; Free — 500 000 на місяць.
                'stat' => $this->deeplStat(),
                'test' => fn () => $this->deepl->test(),
                'fields' => [
                    ['name' => 'key', 'setting' => 'deepl_key', 'type' => 'secret', 'label' => 'Authentication Key', 'env' => config('services.deepl.key'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9\-]{30,48}(:fx)?$/'], 'message' => 'Ключ DeepL має вигляд xxxxxxxx-xxxx-…:fx'],
                ],
            ],
            'giphy' => [
                'label' => 'Giphy',
                'group' => 'media',
                'description' => 'Пошук GIF у записах і чатах (кнопка «GIF» у редакторі).',
                'docs' => 'https://developers.giphy.com/docs/api',
                'steps' => [
                    'Увійдіть на developers.giphy.com → Create an App → API.',
                    'Скопіюйте API Key сюди й натисніть «Перевірити».',
                ],
                'configured' => app(GifSearch::class)->configured(),
                'stat' => null,
                'test' => fn () => app(GifSearch::class)->test(),
                'fields' => [
                    ['name' => 'key', 'setting' => 'giphy_key', 'type' => 'secret', 'label' => 'API Key',
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{20,64}$/'], 'message' => 'Ключ Giphy — латинські літери й цифри.'],
                ],
            ],
            'air_alerts' => [
                'label' => 'Мапа тривог (UkraineAlarm API v3)',
                'group' => 'alerts',
                'description' => 'Стан тривог, типи загроз, час початку й відбою, а також усі сповіщення — виключно з офіційного API UkraineAlarm v3 (api.ukrainealarm.com). Без ключа тривог і сповіщень немає. Мітки цілей на мапі (радар) — окремо, з публічних каналів моніторингу; вони не створюють тривог.',
                'docs' => 'https://api.ukrainealarm.com/swagger/index.html',
                'steps' => [
                    'Попросіть ключ API на api.ukrainealarm.com і вставте в «Ключ UkraineAlarm» (або UKRAINE_ALARM_KEY у .env сервера).',
                    'Миттєві зміни: команда php artisan alerts:webhook підписує /api/webhooks/ukraine-alarm в UkraineAlarm; без вебхука сервер сам перевіряє /alerts/status кожні 10 с.',
                    'Цілі на мапі (радар) — відкритий API NEPTUN (neptun.in.ua/developers), умова — видиме посилання на NEPTUN біля мапи (додається саме). Вимкнути — «0» у полі NEPTUN.',
                    'Групи джерел цілей — через кому: official, intel, regional, aggregators. Власні канали — через кому, без @.',
                    'Натисніть «Перевірити».',
                ],
                // «Перевірити» доступна й без ключа: діагностика пояснить, що без ключа UkraineAlarm тривог немає.
                'configured' => true,
                'stat' => null,
                'test' => fn () => app(AirAlertService::class)->diagnose(),
                'fields' => [
                    ['name' => 'official', 'setting' => 'ukrainealarm_token', 'type' => 'secret', 'label' => 'Ключ UkraineAlarm',
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9_\-\.:]{16,200}$/'], 'message' => 'Ключ — латинські літери, цифри, «-», «_», «:» і «.».'],
                    ['name' => 'channels', 'setting' => 'alerts_monitor_channels', 'type' => 'text', 'label' => 'Додаткові канали',
                        'rules' => ['nullable', 'string', 'max:500', 'regex:/^[A-Za-z0-9_,@\s]*$/'], 'message' => 'Назви каналів латиницею через кому.'],
                    ['name' => 'visibility', 'setting' => 'alerts_visibility', 'type' => 'select', 'label' => 'Кому показувати мапу',
                        'options' => [
                            ['value' => 'ukraine', 'label' => 'Людям з України (IP, країна, мова, обрана область)'],
                            ['value' => 'all', 'label' => 'Усім'],
                            ['value' => 'admins', 'label' => 'Лише адміністраторам (перевірка)'],
                        ],
                        'rules' => ['nullable', 'in:ukraine,all,admins'], 'message' => 'Оберіть варіант зі списку.'],
                    ['name' => 'neptun', 'setting' => 'alerts_neptun', 'type' => 'text', 'label' => 'NEPTUN (1 — увімкнено, 0 — вимкнено)',
                        'rules' => ['nullable', 'in:0,1'], 'message' => 'Лише 1 або 0.'],
                    ['name' => 'groups', 'setting' => 'alerts_source_groups', 'type' => 'text', 'label' => 'Групи джерел',
                        'rules' => ['nullable', 'string', 'max:80', 'regex:/^(official|intel|regional|aggregators|,|\s)*$/'], 'message' => 'Лише official, intel, regional, aggregators через кому.'],
                ],
            ],
            'ai' => [
                'label' => 'ШІ (Claude або OpenAI-сумісний)',
                'group' => 'ai',
                'description' => 'Власний ключ ШІ для сайту: ШІ-редактор повідомлень, підсумок чату, опис спільноти, оцінка скарг, перевірка фото й ШІ-бот у чатах. Кожну функцію можна вимкнути в «Плагінах».',
                'docs' => 'https://platform.claude.com/docs/en/get-started',
                'steps' => [
                    'Claude: увійдіть на platform.claude.com → API Keys → Create Key, скопіюйте ключ сюди. Модель за замовчуванням — claude-opus-5-5 (можна вказати claude-sonnet-5-5 чи claude-haiku-5-5).',
                    'OpenAI-сумісний (OpenAI, OpenRouter, Groq, локальна модель): виберіть провайдера «OpenAI-сумісний», вкажіть адресу API (напр. https://openrouter.ai/api/v1), ключ і назву моделі.',
                    'Натисніть «Перевірити». Ключ зберігається зашифрованим і на сторінку не повертається.',
                ],
                'configured' => app(AiClient::class)->configured(),
                'stat' => app(AiClient::class)->configured() ? 'Сьогодні запитів: '.app(AiClient::class)->today().' · модель '.app(AiClient::class)->model() : null,
                'test' => fn () => app(AiClient::class)->test(),
                'fields' => [
                    ['name' => 'provider', 'setting' => 'ai_provider', 'type' => 'select', 'label' => 'Провайдер',
                        'options' => [['value' => AiClient::ANTHROPIC, 'label' => 'Claude (Anthropic)'], ['value' => AiClient::OPENAI, 'label' => 'OpenAI-сумісний']],
                        'rules' => ['required', Rule::in([AiClient::ANTHROPIC, AiClient::OPENAI])]],
                    ['name' => 'key', 'setting' => 'ai_key', 'type' => 'secret', 'label' => 'API-ключ',
                        'rules' => ['nullable', 'string', 'max:400', 'regex:/^[A-Za-z0-9_\-.:]+$/'], 'message' => 'Ключ містить недопустимі символи.'],
                    ['name' => 'model', 'setting' => 'ai_model', 'type' => 'text', 'label' => 'Основна модель', 'placeholder' => AiClient::DEFAULT_CLAUDE,
                        'help' => 'Порожньо — claude-opus-5-5 для Claude або gpt-4o-mini для OpenAI.',
                        'info' => self::modelInfo('main'),
                        'rules' => ['nullable', 'string', 'max:120', 'regex:/^[A-Za-z0-9_\-.:\/@]+$/'], 'message' => 'Назва моделі — латиниця, цифри, «-», «.», «/».'],
                    ['name' => 'base_url', 'setting' => 'ai_base_url', 'type' => 'url', 'label' => 'Адреса API (лише OpenAI-сумісний)', 'placeholder' => 'https://api.openai.com/v1',
                        'rules' => ['nullable', 'url:https', 'max:255']],
                    // Окремі моделі на тому самому ключі: голосові, фото, ШІ-бот. Порожньо — основна модель.
                    ['name' => 'stt_model', 'setting' => 'stt_model', 'type' => 'text', 'label' => 'Модель для голосових (розшифровка)', 'placeholder' => SpeechToText::GROQ_MODEL,
                        'help' => 'Той самий ключ, якщо провайдер OpenAI-сумісний. Для Claude потрібен окремий ключ у «Розшифровка голосових».',
                        'info' => self::modelInfo('voice'),
                        'rules' => $modelRule = ['nullable', 'string', 'max:120', 'regex:/^[A-Za-z0-9_\-.:\/@]+$/'], 'message' => 'Назва моделі — латиниця, цифри, «-», «.», «/».'],
                    // Профілі завдань: своя модель на тому самому ключі.
                    ...array_map(fn (string $task, string $label) => [
                        'name' => 'model_'.$task, 'setting' => 'ai_model_'.$task, 'type' => 'text', 'label' => 'Модель: '.$label,
                        'placeholder' => $task === 'vision' ? 'meta-llama/llama-4-scout-17b-16e-instruct' : 'основна',
                        'help' => $task === 'vision' ? 'Потрібна, якщо основна модель не бачить картинок (напр. Qwen у Groq).' : 'Порожньо — основна модель.',
                        'info' => self::modelInfo($task),
                        'rules' => $modelRule, 'message' => 'Назва моделі — латиниця, цифри, «-», «.», «/».',
                    ], array_keys(AiClient::TASKS), AiClient::TASKS),
                    ['name' => 'proofread', 'setting' => 'ai_proofread', 'type' => 'bool', 'label' => 'Вичитувати довгі тексти (квента, статут) окремим запитом-коректором',
                        'help' => 'Ще один короткий запит до ШІ: виправляє орфографію й відмінки, зміст не чіпає.', 'rules' => ['nullable', 'boolean']],
                ],
            ],
            'speech' => [
                'label' => 'Розшифровка голосових (Whisper)',
                'group' => 'ai',
                'description' => 'Перетворює голосові повідомлення в чатах на текст за натисканням «Текст». Якщо в «ШІ» підключено OpenAI-сумісний сервіс (Groq, OpenAI), окремий ключ не потрібен — модель голосових обирається там. Сюди — лише окремий ключ.',
                'docs' => 'https://platform.openai.com/docs/guides/speech-to-text',
                'steps' => [
                    'OpenAI: platform.openai.com → API keys → Create new secret key; модель — whisper-1.',
                    'Groq — безкоштовний тариф без картки: console.groq.com → API Keys; адреса https://api.groq.com/openai/v1, модель whisper-large-v3.',
                    'Вставте ключ і натисніть «Зберегти». Текст кожного голосового розпізнається один раз і зберігається.',
                ],
                'configured' => app(SpeechToText::class)->configured(),
                'stat' => app(SpeechToText::class)->configured() ? 'Сьогодні розшифровок: '.app(SpeechToText::class)->today().' · модель '.app(SpeechToText::class)->model().(app(SpeechToText::class)->sharesAiKey() ? ' · ключ із «ШІ»' : '') : null,
                'fields' => [
                    ['name' => 'key', 'setting' => 'stt_key', 'type' => 'secret', 'label' => 'API-ключ',
                        'rules' => ['nullable', 'string', 'max:400', 'regex:/^[A-Za-z0-9_\-.:]+$/'], 'message' => 'Ключ містить недопустимі символи.'],
                    ['name' => 'base_url', 'setting' => 'stt_base_url', 'type' => 'url', 'label' => 'Адреса API', 'placeholder' => SpeechToText::DEFAULT_BASE,
                        'rules' => ['nullable', 'url:https', 'max:255']],
                ],
            ],
            'azure_translator' => [
                'label' => 'Azure Translator',
                'group' => 'translate',
                'description' => 'Хмарний перекладач Microsoft — працює, коли вичерпано ліміт DeepL, і не навантажує сервер. Безкоштовний тариф F0 — 2 000 000 символів на місяць. LibreTranslate лишається останнім запасним.',
                'docs' => 'https://learn.microsoft.com/azure/ai-services/translator/create-translator-resource',
                'steps' => [
                    'Увійдіть на portal.azure.com (потрібен акаунт Microsoft; картку просять для перевірки, тариф F0 безкоштовний).',
                    'Create a resource → Translator → Pricing tier: Free F0. Region — найближчий, напр. West Europe (або Global).',
                    'Ресурс → Keys and Endpoint: скопіюйте KEY 1 і Location/Region сюди, натисніть «Перевірити».',
                ],
                'configured' => app(AzureTranslator::class)->configured(),
                'stat' => $this->azureStat(),
                'test' => fn () => app(AzureTranslator::class)->test(),
                'fields' => [
                    ['name' => 'key', 'setting' => 'azure_translator_key', 'type' => 'secret', 'label' => 'Key', 'env' => config('services.azure_translator.key'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{32,100}$/'], 'message' => 'Ключ Azure — латинські літери й цифри (KEY 1 з Keys and Endpoint).'],
                    ['name' => 'region', 'setting' => 'azure_translator_region', 'type' => 'text', 'label' => 'Region', 'placeholder' => 'westeurope',
                        'help' => 'Location/Region ресурсу. Порожньо — global.',
                        'rules' => ['nullable', 'string', 'max:40', 'regex:/^[A-Za-z0-9]+$/'], 'message' => 'Регіон — латинські літери й цифри, напр. westeurope.'],
                ],
            ],
            'libretranslate' => [
                'label' => 'LibreTranslate (запасний перекладач)',
                'group' => 'translate',
                'description' => 'Безкоштовний перекладач без ліміту на вашому сервері. Працює останнім — коли вичерпано ліміти DeepL і Azure (або вони не відповідають): автопереклад мов і кнопка «Перекласти».',
                'docs' => 'https://github.com/LibreTranslate/LibreTranslate',
                'steps' => [
                    'Встановлення на сервері: запустіть деплой з INSTALL_LIBRETRANSLATE=1 — створиться служба libretranslate (Python у /opt/libretranslate, мови uk, en, pl, de). Потрібно 2–4 ГБ RAM і кілька ГБ диска.',
                    'Типова адреса — http://127.0.0.1:5000 (сервер слухає лише локально, ключ не потрібен). Мови — змінна LT_LANGUAGES у деплої (типово всі мови проєкту).',
                    'Натисніть «Перевірити». Стан і лічильник DeepL — в Адмінці → Мови.',
                ],
                'configured' => app(LibreTranslate::class)->configured(),
                'stat' => app(LibreTranslate::class)->available()
                    ? 'Працює · мови: '.implode(', ', app(LibreTranslate::class)->languages())
                    : 'Сервер не відповідає',
                'test' => fn () => app(LibreTranslate::class)->test(),
                'fields' => [
                    ['name' => 'url', 'setting' => 'libretranslate_url', 'type' => 'text', 'label' => 'Адреса сервера', 'placeholder' => (string) config('services.libretranslate.url'),
                        'help' => 'Порожньо — '.(config('services.libretranslate.url') ?: 'вимкнено').'.',
                        'rules' => ['nullable', 'string', 'max:255', 'regex:#^https?://[^\s/$.?\#].[^\s]*$#'], 'message' => 'Адреса має починатися з http:// або https://'],
                    ['name' => 'key', 'setting' => 'libretranslate_key', 'type' => 'secret', 'label' => 'API key (необов’язково)', 'env' => config('services.libretranslate.key'),
                        'rules' => ['nullable', 'string', 'max:200', 'regex:/^[A-Za-z0-9\-_]+$/'], 'message' => 'Ключ — латинські літери, цифри, - і _.'],
                ],
            ],
            'spellcheck' => [
                'label' => 'Перевірка орфографії',
                'group' => 'translate',
                'description' => 'Підкреслює помилки в текстах адміністрації й модераторів: причини блокувань, відповіді на апеляції, оголошення. Hunspell на сервері — безкоштовно й без лімітів; LanguageTool додає граматику.',
                'docs' => 'https://dev.languagetool.org/http-server',
                'steps' => [
                    'Hunspell ставить деплой (sudo apt-get install hunspell hunspell-uk hunspell-en-us).',
                    'Граматика (необов’язково): адреса власного сервера LanguageTool, напр. http://127.0.0.1:8010, або https://api.languagetoolplus.com з логіном і ключем Premium.',
                    'Слова, які не помилка (ігрові терміни, назви серверів), — у полі нижче, по одному в рядку. Базовий словник GameCon уже вбудовано.',
                ],
                'configured' => app(Spellchecker::class)->available(),
                'stat' => app(Spellchecker::class)->available()
                    ? 'Hunspell: '.implode(', ', app(Spellchecker::class)->dictionaries())
                    : 'Hunspell не знайдено на сервері',
                'test' => fn () => app(Spellchecker::class)->test(),
                'fields' => [
                    ['name' => 'languagetool_url', 'setting' => 'languagetool_url', 'type' => 'text', 'label' => 'Адреса LanguageTool (необов’язково)', 'placeholder' => 'http://127.0.0.1:8010',
                        'rules' => ['nullable', 'string', 'max:255', 'regex:#^https?://[^\s/$.?\#].[^\s]*$#'], 'message' => 'Адреса має починатися з http:// або https://'],
                    ['name' => 'languagetool_username', 'setting' => 'languagetool_username', 'type' => 'text', 'label' => 'Логін LanguageTool (для Premium)', 'placeholder' => 'email@example.com',
                        'rules' => ['nullable', 'string', 'max:120']],
                    ['name' => 'languagetool_key', 'setting' => 'languagetool_key', 'type' => 'secret', 'label' => 'API key LanguageTool (для Premium)', 'env' => config('services.languagetool.key'),
                        'rules' => ['nullable', 'string', 'max:200', 'regex:/^[A-Za-z0-9\-_]+$/'], 'message' => 'Ключ — латинські літери, цифри, - і _.'],
                    ['name' => 'words', 'setting' => 'spellcheck_words', 'type' => 'textarea', 'label' => 'Слова словника GameCon', 'placeholder' => "бізвар\nкапт",
                        'help' => 'По одному слову в рядку. Форми слова (відмінки, множина) зараховуються самі.',
                        'rules' => ['nullable', 'string', 'max:20000']],
                ],
            ],
            'omdb' => [
                'label' => 'IMDb (OMDb)',
                'group' => 'metadata',
                'description' => 'Рейтинг IMDb, IMDb ID і постери. IMDb не має публічного API, тому дані йдуть через OMDb.',
                'docs' => 'https://www.omdbapi.com/apikey.aspx',
                'steps' => ['Отримайте безкоштовний ключ на omdbapi.com (1000 запитів на добу).', 'Підтвердьте email і вставте ключ.'],
                'configured' => $this->omdb->configured(),
                'test' => fn () => $this->safe(fn () => $this->omdb->test()),
                'fields' => [
                    ['name' => 'key', 'setting' => 'omdb_key', 'type' => 'secret', 'label' => 'API Key', 'env' => config('services.omdb.key'),
                        'rules' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{6,40}$/'], 'message' => 'Ключ OMDb — латинські літери та цифри.'],
                ],
            ],
            'google_play' => [
                'label' => 'Google Play — підписки в застосунку',
                'group' => 'payments',
                'description' => 'GameCon+ у застосунку купується через Google Play Billing: Google приймає оплату й раз на місяць перераховує виручку (мінус комісію) на ваш рахунок. Сервер перевіряє кожну покупку в Google і сам вмикає й вимикає GameCon+.',
                'docs' => 'https://developer.android.com/google/play/billing/getting-ready',
                'steps' => [
                    'Play Console → Налаштування → Платіжний профіль: дані ФОП і рахунок для виплат (валютний рахунок ФОП у monobank).',
                    'Play Console → Монетизація → Підписки: створіть підписку з ID gamecon_plus (або власним — впишіть нижче) і базові плани, напр. monthly і yearly, з цінами.',
                    'Інші платні товари (за бажанням): Play Console → Монетизація → Продукти → Разові продукти — ID = ключ товару з Адмінка → Білінг → Товари (studio_month, clan_month, dev_pro_month…); увімкніть «Продавати разові товари» нижче.',
                    'Номери телефону (за бажанням): Play Console → Монетизація → Продукти → Разові продукти — створіть phone_regular, phone_bronze, phone_silver, phone_gold, phone_platinum, phone_diamond з ціною рівня й увімкніть «Продавати номери» нижче.',
                    'Google Cloud Console (проєкт, пов’язаний із Play Console): увімкніть Google Play Android Developer API, створіть сервісний акаунт і ключ JSON.',
                    'Play Console → Користувачі й дозволи → запросіть email сервісного акаунта з правами «Перегляд фінансових даних» і «Керування замовленнями й підписками». Можна використати акаунт Firebase — тоді поле ключа лишіть порожнім.',
                    'Real-time developer notifications: створіть тему Pub/Sub, дайте google-play-developer-notifications@system.gserviceaccount.com роль Publisher, push-підписку на адресу '.app(GooglePlay::class)->rtdnUrl().' і вкажіть тему в Play Console → Монетизація → Налаштування монетизації.',
                    'Увімкніть перемикач нижче й натисніть «Перевірити». Купувати можна лише у версії застосунку з Google Play (для тестів — ліцензовані тестувальники).',
                ],
                'configured' => app(GooglePlay::class)->enabled(),
                'stat' => PlusSubscription::query()->where('provider', PlusSubscription::GOOGLE_PLAY)->whereIn('status', PlusSubscription::ENTITLED)->where('renews_at', '>', now())->count().' активних підписок',
                'test' => fn () => app(GooglePlay::class)->test(),
                'fields' => [
                    ['name' => 'enabled', 'setting' => 'google_play_enabled', 'type' => 'bool', 'label' => 'Продавати GameCon+ у застосунку', 'rules' => ['required', 'boolean']],
                    ['name' => 'phones', 'setting' => 'google_play_phones_enabled', 'type' => 'bool', 'label' => 'Продавати номери телефону в застосунку',
                        'help' => 'Разові товари Play Console з ID phone_regular, phone_bronze, phone_silver, phone_gold, phone_platinum, phone_diamond (ціна — за рівнем).',
                        'rules' => ['required', 'boolean']],
                    ['name' => 'items', 'setting' => 'google_play_items_enabled', 'type' => 'bool', 'label' => 'Продавати разові товари в застосунку',
                        'help' => 'Пакети «Студія+», «Клан+», Dev Pro, GameCon+ для сім’ї й на 5 акаунтів, подарунки, просування, GC Coin. ID товару в Play Console = ключ товару в Адмінка → Білінг (інструкція — кнопка «Як додати товар у Google Play»).',
                        'rules' => ['required', 'boolean']],
                    ['name' => 'products', 'setting' => 'google_play_products', 'type' => 'text', 'label' => 'ID підписок', 'placeholder' => 'gamecon_plus',
                        'help' => 'Через кому, як у Play Console. Порожньо — gamecon_plus.',
                        'rules' => ['nullable', 'string', 'max:200', 'regex:/^[a-z0-9][a-z0-9_.]*(\s*,\s*[a-z0-9][a-z0-9_.]*)*$/'], 'message' => 'ID — малі латинські літери, цифри, _ і крапка; кілька — через кому.'],
                    ['name' => 'package', 'setting' => 'google_play_package', 'type' => 'text', 'label' => 'Пакет застосунку', 'placeholder' => (string) config('services.google_play.package'),
                        'rules' => ['nullable', 'string', 'max:100', 'regex:/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/'], 'message' => 'Напр. online.gamecon.app'],
                    ['name' => 'app_link_fingerprints', 'setting' => 'app_link_fingerprints', 'type' => 'textarea', 'label' => 'SHA-256 відбитки підпису застосунку',
                        'placeholder' => '14:6D:E9:…:B4', 'help' => 'Play Console → Цілісність застосунку → Підпис застосунку → SHA-256 (ключ підпису застосунку; для локальних збірок — ще й ключ завантаження). По одному в рядку. Публікуються в /.well-known/assetlinks.json для Android App Links; порожньо — App Links вимкнено. Не секрет.',
                        'rules' => ['nullable', 'string', 'max:2000', 'regex:/^\s*([0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){31})(\s*[,\n]\s*[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){31})*\s*$/'],
                        'message' => 'Відбиток — 32 пари шістнадцяткових цифр через двокрапку; кілька — через кому або з нового рядка.'],
                    ['name' => 'service_account', 'setting' => 'google_play_service_account', 'type' => 'secret', 'label' => 'Ключ сервісного акаунта (JSON)', 'placeholder' => '{"type": "service_account", …}',
                        'env' => config('services.google_play.credentials'), 'help' => 'Порожньо — ключ Firebase з блоку Push-сповіщень (якщо йому дано доступ у Play Console).',
                        'rules' => ['nullable', 'string', 'max:10000', fn (string $attribute, mixed $value, \Closure $fail) => is_string($value) && FcmClient::parse($value) === null
                            ? $fail('Вставте повний JSON ключа сервісного акаунта (type: service_account).') : null],
                    ],
                ],
            ],
            'monobank' => [
                'label' => 'monobank — інтернет-еквайринг',
                'group' => 'payments',
                'description' => 'Оплата GameCon+ і просування карткою Visa / Mastercard, Apple Pay, Google Pay і в застосунку monobank. Збережені картки — для автопродовження. Кошти надходять на рахунок ФОП у monobank.',
                'docs' => 'https://monobank.ua/api-docs/acquiring',
                'steps' => [
                    'Підключіть інтернет-еквайринг до ФОП: застосунок monobank → ФОП → «Еквайринг» → «Інтернет-еквайринг» (потрібні сайт і юридичні документи).',
                    'Вебкабінет web.monobank.ua → Еквайринг → Налаштування → скопіюйте токен (X-Token) сюди. Для перевірки є тестовий токен на api.monobank.ua.',
                    'Натисніть «Перевірити» — має з’явитися назва вашого магазину.',
                    'Адреса вебхука задається сама: '.rtrim((string) config('app.url'), '/').'/billing/monobank/webhook (сайт має бути доступний з інтернету по https).',
                    'Тарифи, автопродовження й Google Pay — в Адмінка → Білінг.',
                ],
                'configured' => app(MonobankAcquiring::class)->configured(),
                'stat' => PlusGrant::query()->where('ends_at', '>', now())->distinct()->count('owner_id').' з GameCon+ · '.PlusPayment::query()->where('status', PlusPayment::PAID)->count().' покупок',
                'test' => fn () => rescue(fn () => app(MonobankAcquiring::class)->details() !== null, false, report: false),
                'fields' => [
                    ['name' => 'token', 'setting' => 'monobank_acquiring_token', 'type' => 'secret', 'label' => 'Токен еквайрингу (X-Token)', 'env' => config('services.monobank_acquiring.token'),
                        'rules' => ['nullable', 'string', 'min:20', 'max:200', 'regex:/^[A-Za-z0-9_\-]+$/'], 'message' => 'Токен — латинські літери, цифри, _ і -.'],
                ],
            ],
        ];
    }

    /**
     * @param  list<string>  $placeholders
     */
    private function placeholderRule(array $placeholders): \Closure
    {
        return function (string $attribute, mixed $value, \Closure $fail) use ($placeholders) {
            if (is_string($value) && $value !== '' && ! Str::contains($value, $placeholders)) {
                $fail('Адреса має містити '.implode(' або ', array_diff($placeholders, ['{kinopoisk_id}'])).'.');
            }
        };
    }

    /**
     * @param  callable(): bool  $test
     */
    private function safe(callable $test): bool
    {
        try {
            return $test();
        } catch (CinemaException) {
            return false;
        }
    }

    /** Лічильник DeepL для картки: «123 456 / 500 000 символів» або «Вичерпано — працює LibreTranslate». */
    private function deeplStat(): ?string
    {
        if (! $this->deepl->configured()) {
            return null;
        }
        $usage = $this->deepl->quota();
        if ($this->deepl->exhausted()) {
            return app(LibreTranslate::class)->available() ? 'Ліміт вичерпано — працює LibreTranslate' : 'Ліміт вичерпано до нового місяця';
        }

        return $usage === null ? null : number_format($usage['used'], 0, '.', ' ').' / '.number_format($usage['limit'], 0, '.', ' ').' символів за місяць';
    }

    private function hint(?string $secret): ?string
    {
        return $secret ? Str::mask($secret, '•', 0, -4) : null;
    }

    /**
     * Довідка до полів моделей ШІ: що робить поле й перевірені моделі за провайдерами.
     * Списки моделей змінюються — актуальні завжди в кабінеті провайдера (посилання в довідці).
     *
     * @return array{text: string, models: list<array{provider: string, docs: string, items: list<array{id: string, note: string}>}>}
     */
    private static function modelInfo(string $task): array
    {
        $text = [
            'main' => 'Основна модель: нею працює все, для чого не вказано окрему модель нижче. Вибирайте розумну універсальну модель з хорошою українською.',
            'voice' => 'Розшифровка голосових у чатах (кнопка «Текст»). Тут потрібна модель розпізнавання мовлення (Whisper), звичайна текстова модель не підійде.',
            'writer' => 'ШІ-редактор у полі повідомлення (покращити, виправити, скоротити, перекласти) й «Написати з ШІ» для опису спільноти. Важлива якість мови.',
            'summary' => 'Підсумок чату: переказ останніх ~80 повідомлень групи. Потрібне довге вікно контексту; швидкість важливіша за «розумність».',
            'moderation' => 'Оцінка скарг на повідомлення й токсичності коментарів. Короткі відповіді у JSON — підійде швидка й дешева модель.',
            'bot' => 'ШІ-бот у групах і каналах (відповідає на згадку чи /ші). Запити часті — краще швидка модель.',
            'vision' => 'Перевірка фото на відвертий вміст (запасний варіант до Sightengine). Модель обов’язково має розуміти зображення.',
            'cards' => 'Колекційні картки: ранги, персонажі з ігор, тематичні набори. Потрібні знання про ігри й відповідь у JSON.',
            'cinema' => 'ШІ-добірки кіно й аніме з наявного каталогу.',
        ][$task] ?? '';
        $groq = ['provider' => 'Groq', 'docs' => 'https://console.groq.com/docs/models'];
        $openai = ['provider' => 'OpenAI', 'docs' => 'https://platform.openai.com/docs/models'];
        $claude = ['provider' => 'Claude (Anthropic)', 'docs' => 'https://platform.claude.com/docs/en/about-claude/models/overview'];
        $m = fn (string $id, string $note) => ['id' => $id, 'note' => $note];
        $models = match ($task) {
            'voice' => [
                [...$groq, 'items' => [$m('whisper-large-v3', 'найточніша, добре з українською'), $m('whisper-large-v3-turbo', 'швидша й дешевша')]],
                [...$openai, 'items' => [$m('whisper-1', 'класична'), $m('gpt-4o-mini-transcribe', 'новіша, дешева'), $m('gpt-4o-transcribe', 'найточніша')]],
                [...$claude, 'items' => [$m('—', 'Claude аудіо не розпізнає: потрібен окремий ключ Groq чи OpenAI')]],
            ],
            'vision' => [
                [...$groq, 'items' => [$m('meta-llama/llama-4-scout-17b-16e-instruct', 'бачить фото, швидка'), $m('meta-llama/llama-4-maverick-17b-128e-instruct', 'бачить фото, точніша')]],
                [...$openai, 'items' => [$m('gpt-4o-mini', 'дешева, бачить фото'), $m('gpt-4o', 'точніша')]],
                [...$claude, 'items' => [$m('claude-haiku-5-5', 'швидка'), $m('claude-sonnet-5-5', 'баланс')]],
            ],
            'moderation', 'bot', 'cinema' => [
                [...$groq, 'items' => [$m('llama-3.1-8b-instant', 'дуже швидка й дешева'), $m('openai/gpt-oss-20b', 'швидка, розумніша'), $m('qwen/qwen3-32b', 'як основна')]],
                [...$openai, 'items' => [$m('gpt-4o-mini', 'дешева'), $m('gpt-4.1-mini', 'розумніша')]],
                [...$claude, 'items' => [$m('claude-haiku-5-5', 'швидка'), $m('claude-sonnet-5-5', 'баланс')]],
            ],
            default => [
                [...$groq, 'items' => [$m('qwen/qwen3-32b', 'добра українська, міркування'), $m('llama-3.3-70b-versatile', 'універсальна'), $m('openai/gpt-oss-120b', 'найрозумніша в Groq'), $m('moonshotai/kimi-k2-instruct', 'довгий контекст')]],
                [...$openai, 'items' => [$m('gpt-4o-mini', 'дешева'), $m('gpt-4.1-mini', 'баланс'), $m('gpt-4o', 'найкраща якість')]],
                [...$claude, 'items' => [$m('claude-opus-5-5', 'найкраща якість'), $m('claude-sonnet-5-5', 'баланс'), $m('claude-haiku-5-5', 'швидка')]],
            ],
        };

        return ['text' => $text, 'models' => $models];
    }
}
