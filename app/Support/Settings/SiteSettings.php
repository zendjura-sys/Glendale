<?php

namespace App\Support\Settings;

use App\Support\AppFiles;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class SiteSettings
{
    private const CACHE_KEY = 'site.settings';

    /** @var array<string, mixed> */
    public const DEFAULTS = [
        'site_name' => 'GameCon',
        'tagline' => 'Соцмережа, де свої завжди поруч',
        // Офіційні сторінки сайту в соцмережах (по одній адресі в рядку) — для розмітки Schema «sameAs».
        'seo_same_as' => null,
        'app_links' => [],
        // Ідентифікатор потоку Google Analytics 4 (G-XXXXXXX); порожньо — аналітики немає.
        'analytics_ga_id' => null,
        'seo_description' => 'GameCon — соцмережа, де свої завжди поруч: друзі, спільноти й сімʼї, живі чати й голосові кімнати, події та ефіри. На сайті й у застосунку.',
        'play_store_enabled' => false,
        'play_store_url' => null,
        'play_store_badge' => 'get',
        'registration_open' => true,
        'email_verification' => false,
        'max_post_length' => 5000,
        'max_attachments' => 10,
        'max_upload_mb' => 20,
        'max_message_file_mb' => 50,
        'music_max_track_mb' => 30,
        // Мапа тривог: токен alerts.in.ua (без нього — відкрите джерело) і канали зі зведеннями.
        'alerts_in_ua_token' => null,
        'ukrainealarm_token' => null,
        'alerts_monitor_channels' => '',
        'alerts_source_groups' => 'official,intel,regional,aggregators',
        'alerts_status_channel' => 'air_alert_ua',
        'alerts_neptun' => '1',
        'alerts_visibility' => 'ukraine',
        'spotify_client_id' => null,
        'spotify_client_secret' => null,
        // Метадані музики: AcoustID (відбиток), Last.fm (теги, біографії), Discogs (релізи, обкладинки).
        'acoustid_key' => null,
        'lastfm_key' => null,
        'discogs_token' => null,
        'kodik_token' => null,
        'kodik_links_key' => null,
        'videoseed_token' => null,
        // Порядок, назви й фільтри плеєрів (CinemaPlayers) і автопарсинг TMDB (TmdbAutoParse).
        'cinema_players' => [],
        'cinema_tmdb' => [],
        'flixcdn_token' => null,
        'flixcdn_template' => null,
        'flixcdn_api_search' => null,
        'flixcdn_api_updates' => null,
        // Параметр адреси плеєра FlixCDN, що вибирає озвучку (кожна озвучка — окремий плеєр).
        'flixcdn_translation_param' => null,
        'tmdb_token' => null,
        'tmdb_language' => 'uk-UA',
        'omdb_key' => null,
        'rawg_key' => null,
        'igdb_client_id' => null,
        'igdb_client_secret' => null,
        'games_features' => [],
        'discord_bot_token' => null,
        'discord_guild_id' => null,
        'steam_api_key' => null,
        'faceit_api_key' => null,
        'deepl_key' => null,
        // Запасний перекладач (коли ліміт DeepL вичерпано): адреса власного LibreTranslate і ключ (необов’язковий).
        'translate_deepl' => true,
        'translate_azure' => true,
        'translate_libre' => true,
        'azure_translator_key' => null,
        'azure_translator_region' => null,
        // ШІ з власним ключем: Claude (Anthropic) або OpenAI-сумісний сервіс (OpenAI, OpenRouter, Groq…).
        'ai_provider' => 'anthropic',
        'ai_key' => null,
        'ai_model' => null,
        'ai_base_url' => null,
        'ai_model_writer' => null,
        'ai_model_summary' => null,
        'ai_model_brief' => null,
        'ai_model_assistant' => null,
        'ai_model_teammates' => null,
        'ai_model_moderation' => null,
        'ai_model_bot' => null,
        'ai_model_streams' => null,
        'ai_model_vision' => null,
        'ai_model_cards' => null,
        'ai_model_cinema' => null,
        'ai_proofread' => true,
        'stt_key' => null,
        'stt_model' => null,
        'stt_base_url' => null,
        'libretranslate_url' => null,
        'libretranslate_key' => null,
        // Перевірка орфографії для адміністрації: LanguageTool (граматика) і власні слова словника.
        'languagetool_url' => null,
        'languagetool_username' => null,
        'languagetool_key' => null,
        'spellcheck_words' => null,
        'moderation' => [],
        // Мови інтерфейсу: [{code, enabled}], українська — завжди; типова — для решти відвідувачів.
        'languages' => [],
        'default_locale' => 'uk',
        // Кнопка «Перекласти» під записами (потрібен ключ DeepL).
        'content_translation' => true,
        // Блокування країн: ISO-коди; база IP → країна; Cloudflare визначає країну сам.
        'geo_blocked' => [],
        'geo_trust_cloudflare' => false,
        'geo_db_source' => null,
        'geo_db_updated_at' => null,
        'maxmind_account_id' => null,
        'maxmind_license_key' => null,
        'shikimori_enabled' => true,
        'shikimori_url' => null,
        'cinema_auto' => [],
        'cinema_sync_last' => null,
        'maintenance_message' => null,
        // Техроботи в окремих розділах: [модуль => повідомлення].
        'maintenance_modules' => [],
        'servers_auto_publish' => false,
        'plugins' => [],
        'discord_client_id' => null,
        'discord_client_secret' => null,
        'firebase_api_key' => null,
        'firebase_auth_domain' => null,
        'firebase_project_id' => null,
        'firebase_app_id' => null,
        'fcm_service_account' => null,
        'livekit_url' => null,
        'livekit_api_key' => null,
        'livekit_api_secret' => null,
        // Edge-вузол (deploy/edge): адреса й вибір сервера для голосу та файлів — main або edge.
        'edge_host' => null,
        'edge_voice' => 'main',
        'edge_cdn' => 'main',
        'edge_livekit_api_key' => null,
        'edge_livekit_api_secret' => null,
        // Пакет для розробників GameCon Dev Pro (№305): що входить, ціна й ліміти.
        'dev_pro_enabled' => false,
        'dev_pro_f_apps' => true,
        'dev_pro_f_rate' => true,
        'dev_pro_f_ai' => true,
        'dev_pro_f_support' => true,
        'dev_pro_f_bots' => true,
        'dev_pro_apps' => 30,
        'dev_pro_rate' => 600,
        'dev_pro_ai_quota' => 1000,
        // Хмарні копії бази (№268): S3-сумісне сховище й пароль шифрування.
        'backup_s3_endpoint' => null,
        'backup_s3_region' => 'auto',
        'backup_s3_bucket' => null,
        'backup_s3_key' => null,
        'backup_s3_secret' => null,
        'backup_s3_prefix' => 'gamecon',
        'backup_passphrase' => null,
        'backup_cloud_keep' => null,
        'vapid_public' => null,
        'telegram_bot_token' => null,
        'telegram_bot_username' => null,
        'admin_alert_chat' => null,
        'admin_alert_errors' => true,
        'admin_alert_health' => true,
        'admin_alert_payments' => true,
        'admin_alert_reports' => true,
        'telegram_webhook_secret' => null,
        'discord_public_key' => null,
        'twitch_client_id' => null,
        'twitch_client_secret' => null,
        'sightengine_user' => null,
        'sightengine_secret' => null,
        'vapid_private' => null,
        // Реквізити продавця на /terms, /privacy, /refund-policy (порожнє — значення з config/legal.php / .env).
        'legal_operator' => null,
        'legal_email' => null,
        'legal_address' => null,
        'legal_country' => null,
        'legal_updated' => null,
        // Реквізити ФОП для документів і підвалу (Закон «Про електронну комерцію», ст. 7).
        'legal_tax_id' => null,
        'legal_registry' => null,
        'legal_phone' => null,
        'legal_tax_status' => null,
        // Старі способи поповнення рахунку й токен Donatello (баланс прибрано; лишаються для історії).
        'plus_methods' => [],
        // Товари, зняті з продажу (ключі config('plus.products')): зникають зі сторінок цін і GameCon+.
        'plus_disabled' => [],
        'donatello_token' => null,
        // Оплата карткою: токен еквайрингу monobank, тарифи й правила підписок (Catalog), Google Pay.
        'monobank_acquiring_token' => null,
        'billing_products' => [],
        'billing_rules' => [],
        'google_pay' => [],
        // Підписки GameCon+ у застосунку через Google Play Billing (GooglePlay).
        'google_play_enabled' => false,
        'google_play_package' => null,
        'google_play_products' => null,
        'google_play_phones_enabled' => false,
        'google_play_service_account' => null,
        'google_play_rtdn_token' => null,
        // Номер проєкту Google Cloud для Play Integrity (не секрет: застосунок передає його в Google).
        'play_integrity_project' => null,
        // SHA-256 відбитки підпису застосунку для Android App Links (/.well-known/assetlinks.json). Не секрет.
        'app_link_fingerprints' => null,
    ];

    /** Ключі, які не можна віддавати у фронтенд. */
    public const SECRETS = ['spotify_client_secret', 'kodik_token', 'kodik_links_key', 'videoseed_token', 'flixcdn_token', 'tmdb_token', 'omdb_key', 'discord_client_secret', 'fcm_service_account', 'livekit_api_secret', 'edge_livekit_api_secret', 'backup_s3_secret', 'backup_passphrase', 'rawg_key', 'igdb_client_secret', 'discord_bot_token', 'steam_api_key', 'faceit_api_key', 'deepl_key', 'maxmind_license_key', 'vapid_private', 'telegram_bot_token', 'telegram_webhook_secret', 'twitch_client_secret', 'sightengine_secret', 'donatello_token', 'monobank_acquiring_token', 'google_play_service_account', 'google_play_rtdn_token', 'acoustid_key', 'lastfm_key', 'discogs_token', 'libretranslate_key', 'languagetool_key', 'azure_translator_key', 'ai_key', 'stt_key', 'giphy_key', 'alerts_in_ua_token', 'ukrainealarm_token'];

    /** @var array<string, mixed>|null */
    private ?array $values = null;

    public function get(string $key, mixed $default = null): mixed
    {
        $values = $this->all();

        return array_key_exists($key, $values) ? $values[$key] : $default;
    }

    /**
     * @return array<string, mixed>
     */
    public function all(): array
    {
        return $this->values ??= array_replace(self::DEFAULTS, Cache::rememberForever(
            self::CACHE_KEY,
            fn () => DB::table('site_settings')->pluck('value', 'key')
                ->map(fn ($value) => json_decode((string) $value, true))
                ->all(),
        ));
    }

    /**
     * @return array<string, mixed>
     */
    public function public(): array
    {
        return array_diff_key($this->all(), array_flip(self::SECRETS));
    }

    public function secret(string $key): ?string
    {
        $value = $this->get($key);

        try {
            return is_string($value) && $value !== '' ? Crypt::decryptString($value) : null;
        } catch (DecryptException) {
            return null;
        }
    }

    public function putSecret(string $key, ?string $value): void
    {
        $this->put([$key => $value === null || $value === '' ? null : Crypt::encryptString($value)]);
    }

    public function seoDescription(): string
    {
        $value = $this->get('seo_description');

        return is_string($value) && trim($value) !== ''
            ? trim($value)
            : (string) self::DEFAULTS['seo_description'];
    }

    /**
     * Офіційні сторінки в соцмережах і магазинах застосунків — для розмітки Organization.sameAs.
     *
     * @return list<string>
     */
    public function seoSameAs(): array
    {
        $lines = preg_split('/\R/', (string) $this->get('seo_same_as')) ?: [];
        $links = array_values(array_filter(array_map('trim', $lines), fn (string $url) => preg_match('#\Ahttps://[^\s<>"]+\z#i', $url) === 1));
        $play = $this->appLinks()['google_play'] ?? null;

        return array_values(array_unique($play !== null ? [...$links, $play] : $links));
    }

    public function analyticsId(): ?string
    {
        $id = strtoupper(trim((string) $this->get('analytics_ga_id')));

        return preg_match('/\AG-[A-Z0-9]{4,16}\z/', $id) === 1 ? $id : null;
    }

    public function playStoreUrl(): ?string
    {
        if (! $this->get('play_store_enabled')) {
            return null;
        }

        $url = $this->get('play_store_url');

        return is_string($url) && preg_match('#\Ahttps?://#i', $url) === 1 ? $url : null;
    }

    /** Магазини застосунку для сторінки /app й підпису «Застосунок для …» (Адмінка → Дизайн). */
    public const APP_STORES = [
        // Магазини
        'google_play', 'app_store', 'app_gallery', 'galaxy_store', 'amazon', 'xiaomi', 'microsoft_store',
        // Пряме завантаження: Android (APK), Windows, macOS (.dmg), Linux / Ubuntu (.deb, AppImage)
        'apk', 'windows', 'macos', 'linux',
    ];

    /**
     * Посилання на застосунок у магазинах; без посилання кнопки не видно. Google Play — і зі старого
     * налаштування play_store_url, якщо в новому порожньо.
     *
     * @return array<string, string>
     */
    public function configuredAppLinks(): array
    {
        $stored = $this->get('app_links');
        $stored = is_array($stored) ? $stored : [];
        $links = [];
        foreach (self::APP_STORES as $store) {
            $url = $stored[$store] ?? null;
            if ($store === 'google_play' && ! is_string($url)) {
                $url = $this->playStoreUrl();
            }
            if (is_string($url) && preg_match('#\Ahttps://[^\s<>"]+\z#i', $url) === 1) {
                $links[$store] = $url;
            }
        }

        return $links;
    }

    /** @return array<string, string> */
    public function appLinks(): array
    {
        $links = $this->configuredAppLinks();
        // Завантажений в адмінці файл має перевагу над посиланням.
        foreach (AppFiles::all($this) as $platform => $file) {
            $links[$platform] = $file['url'];
        }

        return $links;
    }

    /** Яку систему закриває кожен магазин чи файл. Порядок тут — порядок у підписах. */
    private const APP_PLATFORMS = [
        'Android' => ['google_play', 'apk', 'app_gallery', 'galaxy_store', 'amazon', 'xiaomi'],
        'iPhone' => ['app_store'],
        'Windows' => ['windows', 'microsoft_store'],
        'macOS' => ['macos'],
        'Linux' => ['linux'],
    ];

    /**
     * Системи, для яких застосунок справді можна взяти: підпис «Застосунок для Android, Windows».
     *
     * @return list<string>
     */
    public function appPlatforms(): array
    {
        $links = $this->appLinks();

        return array_keys(array_filter(
            self::APP_PLATFORMS,
            fn (array $stores): bool => array_intersect_key($links, array_flip($stores)) !== [],
        ));
    }

    /** Офіційний значок Google Play: «Get it on» (застосунок опубліковано) або «Pre-register» (попередня реєстрація). */
    public function playStoreBadge(): string
    {
        return $this->get('play_store_badge') === 'preregister' ? 'preregister' : 'get';
    }

    /**
     * @param  array<string, mixed>  $values
     */
    public function put(array $values): void
    {
        $now = now();

        foreach ($values as $key => $value) {
            DB::table('site_settings')->updateOrInsert(
                ['key' => $key],
                ['value' => json_encode($value), 'updated_at' => $now, 'created_at' => $now],
            );
        }

        $this->values = null;
        Cache::forget(self::CACHE_KEY);
    }
}
