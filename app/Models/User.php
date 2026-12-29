<?php

namespace App\Models;

use App\Jobs\HashAvatar;
use App\Services\ParentalControl;
use App\Services\Partners\Partners;
use App\Services\Pc\GameFocus;
use App\Services\Profile\Affiliations;
use App\Services\Profile\UserRoles;
use App\Services\Quests\SeasonPass;
use App\Services\Streams\LiveStreams;
use App\Support\Palette;
use App\Support\Pause;
use App\Support\Plugins\Plugins;
use App\Support\PlusStyle;
use App\Support\Seasons;
use App\Support\TeenMode;
use App\Support\UserTime;
use Carbon\CarbonInterface;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Contracts\Translation\HasLocalePreference;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\PasskeyUser;
use Laravel\Fortify\PasskeyAuthenticatable;
use Laravel\Fortify\TwoFactorAuthenticatable;

/**
 * @property int $id
 * @property string $username
 * @property string $first_name
 * @property string $last_name
 * @property string $name
 * @property string $email
 * @property string|null $discord_id
 * @property string|null $discord_username
 * @property string|null $telegram_id
 * @property string|null $invite_code
 * @property int|null $invited_by
 * @property string|null $telegram_username
 * @property string|null $google_id
 * @property string|null $google_email
 * @property Carbon|null $email_verified_at
 * @property string $password
 * @property string $role
 * @property string|null $avatar_path
 * @property string|null $avatar_hash Відбиток аватара для попередження про двійників
 * @property string|null $cover_video_path GameCon+: відео замість обкладинки
 * @property string|null $cover_path
 * @property string|null $status
 * @property string|null $status_emoji Емодзі статусу («🎮»)
 * @property Carbon|null $status_until Після цього часу статус (текст і емодзі) ховається
 * @property string|null $about
 * @property string|null $city
 * @property string|null $country
 * @property list<string>|null $staff_sections розділи адмінки, доручені модератору
 * @property int|null $staff_role_id роль команди (StaffRole): назва, колір і розділи адмінки
 * @property string|null $plus_title власна роль-підпис біля ніка (GameCon+)
 * @property string|null $plus_title_color колір підпису (StaffRole::COLORS)
 * @property Carbon|null $plus_title_at коли підпис востаннє змінювали (раз на тиждень)
 * @property-read StaffRole|null $staffRole
 * @property int $streak_days серія днів поспіль
 * @property int $streak_best
 * @property Carbon|null $streak_on
 * @property Carbon|null $birthday
 * @property string|null $gender
 * @property string|null $website
 * @property bool $is_verified
 * @property string $account_type Тип акаунта: personal, streamer, business, agency…
 * @property array<string, string>|null $account_details Публічні поля спеціального акаунта
 * @property string|null $verification_kind Вид позначки верифікації 2.0 (identity, creator, business, organization)
 * @property Carbon|null $verified_at
 * @property bool $is_private
 * @property string $message_privacy
 * @property Carbon|null $last_seen_at
 * @property string|null $timezone Часовий пояс пристрою; порожньо — Київ
 * @property Carbon|null $activity_mailed_at
 * @property Carbon|null $banned_at
 * @property string|null $ban_reason
 * @property string|null $two_factor_secret
 * @property string|null $two_factor_recovery_codes
 * @property Carbon|null $two_factor_confirmed_at
 * @property string|null $remember_token
 * @property list<string>|null $nav_tabs Розділи нижньої панелі (ключі модулів); null — типові.
 * @property string|null $playing_kind «Граю в…»: server | game
 * @property int|null $playing_ref_id
 * @property string|null $playing_label
 * @property string|null $playing_icon
 * @property string|null $playing_url
 * @property string|null $playing_join
 * @property string|null $playing_note
 * @property Carbon|null $playing_until
 * @property string|null $playing_source manual | discord | steam
 * @property Carbon|null $playing_since
 * @property bool $playing_auto Ставити статус автоматично з Discord і Steam
 * @property string|null $steam_id
 * @property Carbon|null $muted_until Тимчасовий мут на всьому сайті
 * @property string|null $mute_reason
 * @property string|null $locale
 * @property Carbon|null $delete_at Коли акаунт буде видалено назавжди (вхід скасовує)
 * @property bool $delete_messages Стерти й повідомлення в чатах
 * @property Carbon|null $frozen_at Заморожено власником: сторінку не видно, вхід розморожує
 * @property array<string, mixed>|null $preferences
 * @property Carbon|null $plus_until GameCon+ активний до (кеш plus_grants)
 * @property Carbon|null $plus_trial_at Коли взято пробний період GameCon+
 * @property Carbon|null $plus_trial_reminded_at
 * @property int $balance Особистий рахунок, копійок (журнал — wallet_transactions)
 * @property array<string, string>|null $plus_style Колір ніку, рамка, акцент профілю
 * @property array<string, string>|null $cosmetics Вдягнута косметика сезонного пропуску (тип → ключ)
 * @property array<string, int>|null $character Персонаж-аватар (частини → номер варіанта)
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable([
    'username', 'first_name', 'last_name', 'email', 'password',
    'status', 'about', 'city', 'country', 'birthday', 'gender', 'website', 'is_private', 'message_privacy', 'email_social',
])]
#[Hidden(['password', 'two_factor_secret', 'two_factor_recovery_codes', 'remember_token', 'email', 'ban_reason', 'google_email', 'telegram_id', 'invite_code', 'invited_by', 'balance', 'timezone', 'avatar_hash'])]
class User extends Authenticatable implements HasLocalePreference, MustVerifyEmail, PasskeyUser
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable, PasskeyAuthenticatable, TwoFactorAuthenticatable;

    public const ROLE_USER = 'user';

    public const ROLE_MODERATOR = 'moderator';

    public const ROLE_ADMIN = 'admin';

    public const ROLES = [self::ROLE_USER, self::ROLE_MODERATOR, self::ROLE_ADMIN];

    /** Розділи нижньої панелі на телефоні, якщо користувач нічого не обрав. */
    public const DEFAULT_NAV = ['profile', 'feed', 'messages', 'friends'];

    /** Скільки розділів поміщається в панелі поруч із «Меню». */
    public const MAX_NAV = 4;

    public const MESSAGES_EVERYONE = 'everyone';

    public const MESSAGES_FRIENDS = 'friends';

    /** Перші повідомлення незнайомих — у «Запити» (Chat\MessageRequests). */
    public const MESSAGES_REQUEST = 'request';

    public const MESSAGE_PRIVACY = [self::MESSAGES_EVERYONE, self::MESSAGES_REQUEST, self::MESSAGES_FRIENDS];

    protected $appends = ['avatar_url', 'cover_url', 'is_online'];

    /** @var array<string, mixed> */
    protected $attributes = ['account_type' => 'personal'];

    protected static function booted(): void
    {
        // Значки біля ніка збираються одним запитом на всіх, кого щойно завантажили списком.
        static::retrieved(fn (User $user) => app(Affiliations::class)->remember($user));
        static::saving(function (User $user) {
            $user->name = trim($user->first_name.' '.$user->last_name);
        });
        // Відбиток аватара (попередження про двійників) рахує черга; старий одразу недійсний.
        static::saving(function (User $user) {
            if ($user->isDirty('avatar_path')) {
                $user->avatar_hash = null;
            }
        });
        static::saved(function (User $user) {
            if ($user->avatar_path !== null && ($user->wasRecentlyCreated || $user->wasChanged('avatar_path'))) {
                HashAvatar::dispatch($user->id)->afterCommit();
            }
        });
        // Верифікація 2.0 підтверджує саме це ім’я й адресу: змінили — позначку знято, подайте заново.
        static::updating(function (User $user) {
            if ($user->is_verified && $user->verification_kind !== null && ! $user->isDirty('is_verified') && $user->isDirty(['first_name', 'last_name', 'username'])) {
                $user->is_verified = false;
                $user->verification_kind = null;
                $user->verified_at = null;
                Log::info('verification: revoked after rename', ['user' => $user->id]);
            }
        });
        // Новий акаунт підлітка — одразу із закритим профілем; відкрити його можна в налаштуваннях.
        static::saving(function (User $user) {
            if ($user->isDirty('birthday') && $user->getOriginal('birthday') === null && ! $user->isDirty('is_private')
                && ($user->created_at === null || $user->created_at->gt(now()->subDay())) && TeenMode::locked($user)) {
                $user->is_private = true;
            }
        });
        // Батьківський PIN: без нього підліток не послабить безпечний режим (дата народження, вимкнення режиму).
        static::updating(function (User $user) {
            if (! $user->isDirty(['birthday', 'preferences'])) {
                return;
            }
            $was = $user->getOriginal('birthday');
            $wasLocked = $was !== null && Carbon::parse($was)->age < TeenMode::AGE;
            $birthdayLoosened = $user->isDirty('birthday') && $wasLocked && ! TeenMode::locked($user);
            $oldPrefs = $user->getOriginal('preferences');
            $teenOff = $user->isDirty('preferences') && (bool) (is_array($oldPrefs) ? ($oldPrefs['teen_mode'] ?? false) : false) && ! $user->pref('teen_mode', false);
            // Підліток не «дорослішає» сам: дату виправляє підтримка або батьки з PIN-кодом.
            if ($birthdayLoosened && auth()->id() === $user->id && ! app(ParentalControl::class)->hasPin($user)) {
                throw ValidationException::withMessages(['birthday' => 'Якщо дата помилкова, напишіть у підтримку — змінимо після перевірки.']);
            }
            if ($birthdayLoosened && auth()->id() !== $user->id && auth()->user()?->isStaff()) {
                return;
            }
            if ($birthdayLoosened || $teenOff) {
                app(ParentalControl::class)->guard($user, request()->string('parent_pin')->toString());
            }
        });
        // Історія ніків: стара адреса лишається в журналі (і 30 днів не віддається іншим).
        static::updated(function (User $user) {
            $old = (string) $user->getOriginal('username');
            if ($user->wasChanged('username') && $old !== '' && mb_strtolower($old) !== mb_strtolower((string) $user->username)) {
                UsernameChange::query()->create(['user_id' => $user->id, 'old_username' => mb_strtolower($old), 'new_username' => mb_strtolower((string) $user->username)]);
            }
        });
    }

    protected function casts(): array
    {
        return [
            'staff_sections' => 'array',
            'plus_title_at' => 'datetime',
            'streak_on' => 'date',
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'two_factor_confirmed_at' => 'datetime',
            'birthday' => 'date',
            'last_seen_at' => 'datetime',
            'activity_mailed_at' => 'datetime',
            'playing_until' => 'datetime',
            'playing_since' => 'datetime',
            'status_until' => 'datetime',
            'playing_auto' => 'boolean',
            'muted_until' => 'datetime',
            'frozen_at' => 'datetime',
            'delete_at' => 'datetime',
            'delete_messages' => 'boolean',
            'banned_at' => 'datetime',
            'is_verified' => 'boolean',
            'account_details' => 'array',
            'verified_at' => 'datetime',
            'is_private' => 'boolean',
            'email_social' => 'boolean',
            'nav_tabs' => 'array',
            'preferences' => 'array',
            'character' => 'array',
            'plus_until' => 'datetime',
            'plus_trial_at' => 'datetime',
            'plus_trial_reminded_at' => 'datetime',
            'plus_style' => 'array',
            'cosmetics' => 'array',
            'balance' => 'integer',
        ];
    }

    public function getRouteKeyName(): string
    {
        return 'username';
    }

    /**
     * @return BelongsToMany<Track, $this>
     */
    public function library(): BelongsToMany
    {
        return $this->belongsToMany(Track::class, 'music_library')->withPivot('created_at');
    }

    /**
     * @return HasMany<Playlist, $this>
     */
    public function playlists(): HasMany
    {
        return $this->hasMany(Playlist::class);
    }

    /**
     * @return BelongsToMany<Movie, $this>
     */
    public function movies(): BelongsToMany
    {
        return $this->belongsToMany(Movie::class)->withPivot(['status', 'rating', 'watched_at'])->withTimestamps();
    }

    /**
     * @return HasOne<SpotifyAccount, $this>
     */
    public function spotifyAccount(): HasOne
    {
        return $this->hasOne(SpotifyAccount::class);
    }

    /**
     * @return HasOne<MusicStatus, $this>
     */
    public function musicStatus(): HasOne
    {
        return $this->hasOne(MusicStatus::class);
    }

    /**
     * @return HasMany<Post, $this>
     */
    public function posts(): HasMany
    {
        return $this->hasMany(Post::class, 'author_id');
    }

    /**
     * «Граю в…»: ігри й сервери, які людина позначила.
     *
     * @return HasMany<PlayedPlace, $this>
     */
    public function playedPlaces(): HasMany
    {
        return $this->hasMany(PlayedPlace::class);
    }

    /**
     * @return MorphMany<Post, $this>
     */
    public function wallPosts(): MorphMany
    {
        return $this->morphMany(Post::class, 'wall');
    }

    /**
     * @return HasMany<Friendship, $this>
     */
    public function sentFriendRequests(): HasMany
    {
        return $this->hasMany(Friendship::class, 'requester_id');
    }

    /**
     * @return HasMany<Friendship, $this>
     */
    public function receivedFriendRequests(): HasMany
    {
        return $this->hasMany(Friendship::class, 'addressee_id');
    }

    /**
     * @return HasMany<ConversationParticipant, $this>
     */
    public function conversationParticipants(): HasMany
    {
        return $this->hasMany(ConversationParticipant::class);
    }

    /**
     * @return HasMany<FamilyMember, $this>
     */
    public function familyMemberships(): HasMany
    {
        return $this->hasMany(FamilyMember::class);
    }

    public function isAdmin(): bool
    {
        return $this->role === self::ROLE_ADMIN;
    }

    /**
     * @return BelongsTo<StaffRole, $this>
     */
    public function staffRole(): BelongsTo
    {
        return $this->belongsTo(StaffRole::class);
    }

    public function isStaff(): bool
    {
        return in_array($this->role, [self::ROLE_ADMIN, self::ROLE_MODERATOR], true);
    }

    public function isFrozen(): bool
    {
        return $this->frozen_at !== null;
    }

    public function isBanned(): bool
    {
        return $this->banned_at !== null;
    }

    /**
     * @return Attribute<string|null, never>
     */
    protected function avatarUrl(): Attribute
    {
        return Attribute::get(fn () => $this->avatar_path ? Storage::disk('public')->url($this->avatar_path) : null);
    }

    /**
     * @return Attribute<string|null, never>
     */
    protected function coverUrl(): Attribute
    {
        return Attribute::get(fn () => $this->cover_path ? Storage::disk('public')->url($this->cover_path) : null);
    }

    /**
     * Хто в мережі для всіх: «невидимих» у вибірку не беремо.
     *
     * @param  Builder<User>  $query
     */
    public function scopeSeenOnline(Builder $query): void
    {
        $query->where('last_seen_at', '>=', now()->subMinutes(5))
            ->where(fn (Builder $q) => $q->whereNull('preferences->presence')->orWhere('preferences->presence', '!=', 'invisible'));
    }

    /**
     * @return Attribute<bool, never>
     */
    protected function isOnline(): Attribute
    {
        // «Невидимий» — для інших не в мережі.
        return Attribute::get(fn () => $this->hiddenFrom(auth()->user()) === false && $this->last_seen_at !== null && $this->last_seen_at->gt(now()->subMinutes(5)));
    }

    /**
     * Назва й колір ролі команди. Явний запит, якщо зв’язок не завантажено: картки збирають пачками,
     * а ролі мають лише кілька людей із команди.
     *
     * @return array{name: string, color: string}|null
     */
    private function staffTitle(): ?array
    {
        if (! $this->isStaff() || $this->staff_role_id === null) {
            return null;
        }
        $role = $this->relationLoaded('staffRole') ? $this->staffRole : StaffRole::query()->find($this->staff_role_id);

        return $role ? ['name' => $role->name, 'color' => $role->color] : null;
    }

    /** Форма залежить від автора дії, а не від одержувача повідомлення. */
    public function genderForm(string $male, string $female, string $neutral): string
    {
        return match ($this->gender) {
            'male' => $male,
            'female' => $female,
            default => $neutral,
        };
    }

    /**
     * Компактне представлення для карток, коментарів і автора запису.
     *
     * @return array<string, mixed>
     */
    public function toCard(): array
    {
        return [
            'id' => $this->id,
            'username' => $this->username,
            'name' => $this->name,
            'first_name' => $this->first_name,
            'avatar_url' => $this->avatar_url,
            'is_online' => $this->is_online,
            'presence' => $this->presence(),
            // Персонаж-аватар (конструктор у налаштуваннях) — у шоу говорить замість фото.
            'character' => $this->character,
            'is_verified' => $this->is_verified,
            // Команда сайту (адміністратор чи модератор) — значок біля імені.
            'staff' => $this->isStaff() ? $this->role : null,
            // Назва й колір ролі команди, створеної адміністратором («Модератор чатів»).
            'staff_title' => $this->staffTitle(),
            // Власна роль-підпис підписника GameCon+ (змінюється раз на тиждень).
            'title' => $this->isPlus() && $this->plus_title !== null ? ['name' => $this->plus_title, 'color' => $this->plus_title_color ?? 'sky'] : null,
            'verified_kind' => $this->is_verified ? $this->verification_kind : null,
            'account_type' => $this->account_type !== 'personal' ? $this->account_type : null,
            'status' => $this->statusExpired() ? null : $this->status,
            'status_emoji' => $this->statusExpired() ? null : $this->status_emoji,
            'status_until' => $this->statusExpired() ? null : $this->status_until?->toIso8601String(),
            // «Невидимий» ховає й гру: інакше вона видала б, що людина тут.
            'playing' => $this->hiddenFrom(auth()->user()) ? null : $this->playing(),
            // Зараз у стрімі (Twitch / YouTube) — червона позначка LIVE на аватарі.
            'live' => isset(LiveStreams::liveIds()[$this->id]),
            'plus' => $this->plusCard(),
            'cosmetics' => SeasonPass::card($this->cosmetics),
            'event_frame' => $this->eventFrame(),
            // Логотипи сім'ї, клану, сервера й гри біля ніка (з підказкою при наведенні).
            'badges' => app(Affiliations::class)->of($this),
            // Ролі-плашки з титулами («old», «Big Sponsor»): видані адміністратором або за правилом.
            'roles' => app(UserRoles::class)->of($this),
        ];
    }

    /** Рамка аватара свята (Хелловін, Новий рік…): лише якщо людина її ввімкнула й свято триває. */
    public function eventFrame(): ?string
    {
        if ($this->pref('event_frame') !== true) {
            return null;
        }
        // Свято одне на весь запит — рахуємо раз. Загортаємо в масив: «немає свята» (null) контейнер
        // не вважає зареєстрованим і намагався б створити клас з такою назвою.
        if (! app()->bound('event-frame.season')) {
            app()->instance('event-frame.season', ['season' => app(Plugins::class)->on('event_frames') ? app(Seasons::class)->for(null) : null]);
        }
        $season = app('event-frame.season')['season'] ?? null;

        return is_string($season) ? $season : null;
    }

    /** Статус із таймером, час якого минув, — більше не показується (текст і емодзі). */
    public function statusExpired(): bool
    {
        return $this->status_until !== null && $this->status_until->isPast();
    }

    public function isPlus(): bool
    {
        return $this->hasPaidPlus() || Partners::has($this, 'personal');
    }

    /** Оплачений GameCon+ (без партнерської програми) — для оплат і продовжень. */
    public function hasPaidPlus(): bool
    {
        return $this->plus_until !== null && $this->plus_until->isFuture();
    }

    /**
     * До коли справді діє GameCon+: дату давно скінченої покупки не показуємо, коли доступ дає партнерська програма.
     * null — не діє або діє без строку.
     */
    public function plusEndsAt(): ?CarbonInterface
    {
        $paid = $this->hasPaidPlus() ? $this->plus_until : null;
        if (! Partners::has($this, 'personal')) {
            return $paid;
        }
        $partner = Partners::until($this, 'personal');

        return $partner === null || $paid === null ? $partner : $partner->max($paid);
    }

    /**
     * is_premium / premium_until — синоніми GameCon+ (джерело — plus_until, яке ведуть оплачені замовлення,
     * Google Play, подарунки, промокоди й видача адміністратором).
     *
     * @return Attribute<bool, never>
     */
    protected function isPremium(): Attribute
    {
        return Attribute::get(fn () => $this->isPlus());
    }

    /**
     * @return Attribute<Carbon|null, never>
     */
    protected function premiumUntil(): Attribute
    {
        return Attribute::get(fn () => $this->plus_until);
    }

    /**
     * Позначка й оформлення GameCon+ для карток (null — без підписки).
     *
     * @return array{name: list<string>|null, frame: list<string>|null}|null
     */
    public function plusCard(): ?array
    {
        return $this->isPlus() ? PlusStyle::card($this->plus_style) : null;
    }

    /** Мова листів і сповіщень (Laravel бере її автоматично). */
    public function preferredLocale(): ?string
    {
        return $this->locale;
    }

    public function isMuted(): bool
    {
        return $this->muted_until !== null && $this->muted_until->isFuture();
    }

    /**
     * «Граю в…»: де людина зараз, поки статус не сплив.
     *
     * @return array{kind: string, id: int|null, label: string, icon: string|null, url: string|null, join: string|null, note: string|null, until: string, auto: bool, source: string|null, since: string|null}|null
     */
    public function playing(): ?array
    {
        if ($this->playing_kind === null || $this->playing_label === null || $this->playing_until === null || $this->playing_until->isPast()) {
            return null;
        }

        return [
            'kind' => $this->playing_kind,
            'id' => $this->playing_ref_id,
            'label' => $this->playing_label,
            'icon' => $this->playing_icon,
            'url' => $this->playing_url,
            // «Приєднатися»: steam://, fivem://… чи адреса сервера для копіювання.
            'join' => $this->playing_join,
            'note' => $this->playing_note,
            'until' => $this->playing_until->toIso8601String(),
            'auto' => $this->playing_source !== null && $this->playing_source !== 'manual',
            'source' => $this->playing_source,
            'since' => $this->playing_since?->toIso8601String(),
        ];
    }

    /** Мережевий статус, який обирає людина (як у Discord). */
    public const PRESENCES = ['online', 'idle', 'dnd', 'invisible'];

    /** Кому «Невидимий» однаково показує онлайн: нікому, близьким друзям, сім’ї чи обом. */
    public const INVISIBLE_EXCEPT = ['nobody', 'close', 'family', 'close_family'];

    /** Лише для «Як мене бачать»: чиїм другом є вигаданий глядач і чи він близький (App\Services\Profile\ProfilePreview). */
    public ?int $previewOwnerId = null;

    public bool $previewClose = false;

    /** Чи є глядач у моєму списку близьких друзів. */
    public function closeWith(User $viewer): bool
    {
        return ($viewer->previewClose && $viewer->previewOwnerId === $this->id)
            || in_array($viewer->id, array_map('intval', (array) $this->pref('close_friends', [])), true);
    }

    /** @var array<string, bool> хто бачить цю людину крізь «Невидимку» (кеш на час запиту) */
    private array $seesThrough = [];

    /**
     * «Невидимий» ховає людину від усіх, крім винятків: близьких друзів (список зі сторіз) і/або
     * учасників спільної сім’ї. Сам себе людина бачить завжди.
     */
    public function hiddenFrom(?User $viewer): bool
    {
        if ($this->pref('presence') !== 'invisible') {
            return false;
        }
        if ($viewer === null) {
            return true;
        }
        if ($viewer->id === $this->id) {
            return false;
        }
        $except = (string) $this->pref('invisible_except', 'nobody');
        if ($except === 'nobody') {
            return true;
        }
        $key = "{$viewer->id}:{$except}";

        return ! ($this->seesThrough[$key] ??= $this->invisibleExceptionFor($viewer, $except));
    }

    private function invisibleExceptionFor(User $viewer, string $except): bool
    {
        if (in_array($except, ['close', 'close_family'], true)
            && $this->closeWith($viewer)) {
            return true;
        }
        if (in_array($except, ['family', 'close_family'], true)) {
            return FamilyMember::query()->where('status', FamilyMember::STATUS_ACTIVE)
                ->whereIn('user_id', [$this->id, $viewer->id])
                ->select('family_id')->groupBy('family_id')
                ->havingRaw('COUNT(DISTINCT user_id) = 2')->exists();
        }

        return false;
    }

    /** Хто може дзвонити: усі, кому можна писати, лише друзі чи ніхто. */
    public const CALL_PRIVACY = ['everyone', 'friends', 'nobody'];

    /** Хто може додавати в групові бесіди: друзі (типово) чи ніхто — тоді лише за посиланням. */
    public const GROUP_ADD_PRIVACY = ['friends', 'nobody'];

    /**
     * Зберегти налаштування приватності дзвінків і бесід у preferences (поруч із message_privacy).
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed> решта полів без цих двох
     */
    public function applyContactPrivacy(array $data): array
    {
        $prefs = $this->preferences ?? [];
        foreach (['call_privacy', 'group_add'] as $key) {
            if (array_key_exists($key, $data)) {
                $prefs[$key] = $data[$key];
                unset($data[$key]);
            }
        }
        $this->preferences = $prefs;

        return $data;
    }

    /**
     * Що бачать інші: online, idle («Неактивний» — сам після 10 хв без дій), dnd («Не турбувати») чи offline
     * («Невидимий» або давно не заходив).
     */
    public function presence(?User $viewer = null): string
    {
        $chosen = $this->pref('presence', 'online');
        if ($this->hiddenFrom($viewer ?? auth()->user()) || $this->last_seen_at === null || $this->last_seen_at->lt(now()->subMinutes(15))) {
            return 'offline';
        }
        // «Не турбувати» вручну або поки людина в повноекранній грі (ПК-програма).
        if ($this->silenced() || app(GameFocus::class)->active($this)) {
            return 'dnd';
        }

        return $chosen === 'idle' || $this->last_seen_at->lt(now()->subMinutes(10)) ? 'idle' : 'online';
    }

    /** «Не турбувати»: пуш-сповіщення не надсилаються (у самому сайті й застосунку все видно). */
    public function doNotDisturb(): bool
    {
        return $this->silenced() || app(GameFocus::class)->mutesPhone($this);
    }

    /** Людина сама ввімкнула тишу: статус «Не турбувати» або пауза сповіщень. Гра на ПК сюди не входить. */
    public function silenced(): bool
    {
        return $this->pref('presence') === 'dnd' || $this->pausedUntil() !== null;
    }

    /** До якого часу сповіщення на паузі: ISO-час, «on» — доки не вимкне, null — паузи немає. */
    public function pausedUntil(): ?string
    {
        return app(Plugins::class)->on('notify_pause') ? Pause::current($this->pref('pause_until')) : null;
    }

    public function pref(string $key, mixed $default = null): mixed
    {
        $all = $this->preferences ?? [];

        return $all[$key] ?? $default;
    }

    /**
     * @param  array<string, mixed>  $patch
     */
    public function mergePref(array $patch): void
    {
        $this->preferences = array_merge($this->preferences ?? [], $patch);
        $this->save();
    }

    /**
     * «Показувати, що я слухаю»: чи бачать інші, що грає в людини (треки GameCon, радіо, Spotify).
     * Типово ввімкнено; Spotify додатково вимикається своїм перемикачем show_now_playing.
     */
    public function showsListening(): bool
    {
        return $this->pref('show_listening', true) !== false;
    }

    /** Ранковий дайджест (одне сповіщення о 9:00): увімкнено, доки людина не вимкне. */
    public function wantsDigest(): bool
    {
        return $this->pref('morning_digest', true) !== false;
    }

    public function palette(): string
    {
        if (! app(Plugins::class)->on('palettes')) {
            return Palette::DEFAULT;
        }
        $id = (string) $this->pref('palette', Palette::DEFAULT);

        return Palette::exists($id) ? $id : Palette::DEFAULT;
    }

    /** Соціальні сповіщення мовчать у цьому вікні (може переходити через північ). */
    public function inQuietHours(?CarbonInterface $at = null): bool
    {
        if (! app(Plugins::class)->on('quiet_hours') || ! $this->pref('quiet_enabled')) {
            return false;
        }
        $from = (string) $this->pref('quiet_from', '23:00');
        $to = (string) $this->pref('quiet_to', '08:00');
        // Години — за годинником людини, сервер живе за UTC.
        $now = ($at ?? now())->copy()->setTimezone(UserTime::zone($this))->format('H:i');
        if ($from === $to) {
            return true;
        }

        return $from < $to
            ? $now >= $from && $now < $to
            : $now >= $from || $now < $to;
    }
}
