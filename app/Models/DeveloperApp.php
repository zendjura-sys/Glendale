<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;

/**
 * Застосунок стороннього розробника (OAuth-клієнт).
 *
 * @property int $id
 * @property int $user_id
 * @property string $name
 * @property string|null $description
 * @property string|null $website
 * @property string $client_id
 * @property string|null $client_secret SHA-256 секрету
 * @property string $public_key
 * @property string|null $bot_token SHA-256 токена бота
 * @property Carbon|null $bot_token_at
 * @property bool $bot_enabled
 * @property string|null $bot_name
 * @property string|null $bot_avatar_path
 * @property bool $bot_public
 * @property string|null $interactions_url
 * @property string|null $bot_public_key Ed25519 (hex) — перевірка підпису взаємодій
 * @property string|null $bot_signing_key приватний ключ Ed25519 (hex, зашифровано)
 * @property bool $bot_message_content
 * @property array<string, mixed>|null $bot_builder конструктор ботів без коду
 * @property Carbon|null $bot_gateway_at коли бот востаннє підключався до шлюзу
 * @property bool $bot_listed показувати в каталозі ботів
 * @property string|null $previous_client_secret хеш старого секрету (перехідний період)
 * @property Carbon|null $previous_client_secret_until
 * @property string|null $previous_bot_token хеш старого токена бота (перехідний період)
 * @property Carbon|null $previous_bot_token_until
 * @property Carbon|null $client_secret_at
 * @property int|null $sandbox_community_id тестова група бота (BotSandbox)
 * @property string|null $bot_description опис для каталогу
 * @property string|null $bot_category категорія каталогу (BotCatalog::CATEGORIES)
 * @property Carbon|null $bot_unlisted_at адміністрація прибрала з каталогу
 * @property string|null $bot_unlisted_reason
 * @property bool $protect_seal_webhooks Шифрувати дані вебхуків сертифікатом GC ID Protect
 * @property-read string|null $bot_avatar_url
 * @property bool $confidential
 * @property list<string> $redirect_uris
 * @property array<string, mixed>|null $overlay
 * @property array<string, mixed>|null $overlay_draft
 * @property list<array<string, mixed>>|null $overlay_versions
 * @property Carbon|null $overlay_published_at
 * @property list<string> $scopes
 * @property Carbon|null $blocked_at
 * @property string|null $blocked_reason
 * @property string|null $webhook_url
 * @property string|null $webhook_secret секрет підпису вебхуків (зашифровано)
 * @property list<string>|null $webhook_events
 * @property int|null $rate_limit запитів на хвилину на токен (задає адмін; null — звичайний)
 * @property Carbon|null $created_at
 * @property-read User $user
 */
class DeveloperApp extends Model
{
    /** Скільки застосунків може мати одна людина. */
    public const MAX_PER_USER = 10;

    /** Вкладки оверлею SDK у порядку показу. */
    public const OVERLAY_TABS = ['friends', 'chat', 'voice', 'groups', 'music', 'achievements'];

    /** Модулі оверлею SDK. */
    public const OVERLAY_MODULES = ['hud', 'party', 'chat', 'family', 'drop'];

    /** Що гравцю дозволено міняти самому. */
    public const OVERLAY_PLAYER_CAN = ['move', 'modules', 'hotkeys', 'density', 'disable'];

    public const OVERLAY_PLATFORMS = ['pc', 'console', 'mobile', 'deck'];

    /** Розділи оверлею: вкладка єдиного вікна або окреме вікно. */
    public const OVERLAY_SECTIONS = ['friends', 'party', 'chat', 'voice', 'groups', 'music', 'achievements', 'game'];

    /** Оверлей «з коробки» — якщо розробник нічого не змінював. */
    public const OVERLAY_DEFAULTS = [
        'enabled' => true,
        'accent' => '#4f7cff',
        'logo_url' => null,
        'title' => null,
        'side' => 'left',
        'offset' => 50,
        'hotkey' => 'Shift+Tab',
        'chat_hotkey' => 'Alt+G',
        'gamepad' => true,
        'swipe' => true,
        'hide_when_busy' => true,
        'theme' => 'dark',
        'radius' => 20,
        'opacity' => 88,
        'toasts' => 'top-right',
        'tabs' => self::OVERLAY_TABS,
        // Розкладка: які модулі й де (кути капсули й карток).
        'modules' => ['hud', 'drop', 'chat'],
        'positions' => ['hud' => 'top-right', 'party' => 'bottom-left', 'family' => 'top-left'],
        // Розділи одним вікном (unified), кожен окремо (separate) чи на вибір (custom + windows).
        'layout' => 'custom',
        'windows' => ['party', 'groups', 'chat'],
        // Профілі за контекстом гри (setContext): які модулі видно в меню, лобі й матчі.
        'contexts' => ['menu' => ['hud', 'drop', 'party', 'family', 'chat'], 'lobby' => ['hud', 'drop', 'party', 'chat'], 'match' => ['hud', 'drop']],
        'platforms' => ['pc' => true, 'console' => true, 'mobile' => true, 'deck' => true],
        'player_can' => self::OVERLAY_PLAYER_CAN,
        // Свої пункти в панелі: посилання або команда в гру (postMessage / подія command).
        'custom_items' => [],
        'onboarding' => true,
        'hotkey_hint' => true,
        // auto — мова гравця; інша — якщо гра не перекладена (лише де дозволено плагін sdk_locale).
        'locale' => 'auto',
    ];

    /**
     * Налаштування оверлею з підставленими типовими значеннями.
     *
     * @param  array<string, mixed>|null  $source
     * @return array<string, mixed>
     */
    public function overlayConfig(?array $source = null): array
    {
        return array_replace(self::OVERLAY_DEFAULTS, array_intersect_key($source ?? $this->overlay ?? [], self::OVERLAY_DEFAULTS));
    }

    /**
     * Чернетка в порталі (або опублікований вигляд, якщо чернетки немає).
     *
     * @return array<string, mixed>
     */
    public function overlayDraft(): array
    {
        return $this->overlayConfig($this->overlay_draft ?? $this->overlay ?? []);
    }

    protected $fillable = ['user_id', 'name', 'description', 'website', 'client_id', 'client_secret', 'public_key', 'bot_token', 'bot_token_at', 'confidential', 'redirect_uris', 'scopes', 'blocked_at', 'blocked_reason', 'overlay', 'overlay_draft', 'overlay_versions', 'overlay_published_at', 'webhook_url', 'webhook_secret', 'webhook_events', 'rate_limit', 'bot_enabled', 'bot_name', 'bot_avatar_path', 'bot_public', 'interactions_url', 'bot_public_key', 'bot_signing_key', 'bot_message_content', 'bot_builder'];

    protected $hidden = ['client_secret', 'bot_token', 'previous_client_secret', 'previous_bot_token', 'webhook_secret', 'bot_signing_key'];

    protected function casts(): array
    {
        return [
            'confidential' => 'boolean',
            'overlay' => 'array',
            'overlay_draft' => 'array',
            'overlay_versions' => 'array',
            'overlay_published_at' => 'datetime',
            'redirect_uris' => 'array',
            'scopes' => 'array',
            'blocked_at' => 'datetime',
            'bot_token_at' => 'datetime',
            'webhook_secret' => 'encrypted',
            'webhook_events' => 'array',
            'rate_limit' => 'integer',
            'bot_enabled' => 'boolean',
            'bot_public' => 'boolean',
            'bot_message_content' => 'boolean',
            'bot_signing_key' => 'encrypted',
            'bot_builder' => 'array',
            'bot_gateway_at' => 'datetime',
            'bot_listed' => 'boolean',
            'previous_client_secret_until' => 'datetime',
            'previous_bot_token_until' => 'datetime',
            'client_secret_at' => 'datetime',
            'protect_seal_webhooks' => 'boolean',
            'bot_unlisted_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return HasMany<DeveloperToken, $this> */
    public function tokens(): HasMany
    {
        return $this->hasMany(DeveloperToken::class);
    }

    /** Ім’я бота в чатах (за замовчуванням — назва застосунку). */
    public function botName(): string
    {
        return $this->bot_name ?: $this->name;
    }

    /** @return Attribute<string|null, never> */
    protected function botAvatarUrl(): Attribute
    {
        return Attribute::get(fn () => $this->bot_avatar_path ? Storage::disk('public')->url($this->bot_avatar_path) : null);
    }

    /** @return HasMany<ProtectCertificate, $this> */
    public function protectCertificates(): HasMany
    {
        return $this->hasMany(ProtectCertificate::class);
    }

    /** @return HasMany<BotInstall, $this> */
    public function botInstalls(): HasMany
    {
        return $this->hasMany(BotInstall::class);
    }

    public function blocked(): bool
    {
        return $this->blocked_at !== null;
    }
}
