<?php

namespace App\Services\Push;

use App\Jobs\SendPushNotification;
use App\Models\AppLoginRequest;
use App\Models\Community;
use App\Models\Conversation;
use App\Models\Family;
use App\Models\FamilyRally;
use App\Models\Message;
use App\Models\PushDevice;
use App\Models\User;
use App\Models\WebPushSubscription;
use App\Services\Alerts\AlertWatcher;
use App\Services\Auth\AccountSecurity;
use App\Services\Chat\ChatSounds;
use App\Services\Chat\FolderMutes;
use App\Services\Notify\NotifyActions;
use App\Services\Notify\NotifyGroups;
use App\Services\Notify\NotifySounds;
use App\Services\Notify\SnoozedNotifications;
use App\Services\Pc\GameFocus;
use App\Support\I18n\Locales;
use App\Support\I18n\Translations;
use App\Support\LiveCast\StreamerMode;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

/**
 * Дублює сповіщення сайту (дзвіночок) і нові повідомлення чату в push застосунку.
 * Текст той самий, що на сайті, — окремої логіки сповіщень немає.
 */
class PushNotifier
{
    public const CHANNEL_MESSAGES = 'messages';

    public const CHANNEL_ACTIVITY = 'activity';

    /** Тривога й відбій в обраній області: окремий гучний канал. */
    public const CHANNEL_ALERTS = 'air_alerts';

    /** Пуш про тривогу актуальний 60 с: пізніше FCM його не доставляє. */
    public const ALERT_TTL = 60;

    /** Що пушимо навіть у «Тишу під час тривоги»: безпека акаунта й оголошення адміністрації. */
    public const URGENT = ['new_login', 'broadcast'];

    /** Скільки секунд push чекає, поки людина за комп’ютером. */
    public const DESK_PAUSE = 45;

    /** Вхідні дзвінки: окремий канал із мелодією й показом поверх екрана. */
    public const CHANNEL_CALLS = 'calls';

    public function __construct(private readonly FcmClient $fcm) {}

    /**
     * Нове сповіщення в базі (лайк, коментар, заявка в друзі, події сім’ї…).
     */
    public function notification(object $notifiable, DatabaseNotification $notification): void
    {
        if (! $notifiable instanceof User || ! $this->reachable($notifiable->id)) {
            return;
        }

        $data = $notification->data;
        // Терміновий збір — саме для тих, хто в грі: автоматична тиша на час гри його не спиняє, ручна — спиняє.
        $rally = ($data['kind'] ?? null) === 'family_rally';
        // Тривога й новий вхід в акаунт проходять завжди: на них не можна чекати до завтра.
        $safety = str_starts_with((string) ($data['kind'] ?? ''), 'air_alert') || ($data['kind'] ?? null) === 'new_login';
        if (! $safety && ($rally ? $notifiable->silenced() : $notifiable->doNotDisturb())) {
            return;
        }
        // Беззвучний режим тривог: лише рядок у дзвіночку.
        if (($data['silent'] ?? false) === true) {
            return;
        }
        $title = $this->sender($data);
        // Текст сповіщення — мовою отримувача.
        $text = app(Translations::class)->line(trim((string) ($data['text'] ?? '')), app(Locales::class)->forUser($notifiable));
        $excerpt = trim((string) ($data['excerpt'] ?? ''));
        $body = Str::limit($excerpt !== '' ? "{$text}: «{$excerpt}»" : $text, 180);

        if ($body === '') {
            return;
        }

        $alert = str_starts_with((string) ($data['kind'] ?? ''), 'air_alert');
        // Режим стримера: на шторці без імені того, хто діяв, і без цитати (тривоги — як є).
        if (! $alert && StreamerMode::active($notifiable)) {
            $title = 'GameCon';
            $body = $text;
        }
        // Тривога в місці людини й «Тиша під час тривоги» — несрочне лише в дзвіночку.
        if (! $alert && ! in_array($data['kind'] ?? null, self::URGENT, true) && app(AlertWatcher::class)->hushed($notifiable)) {
            return;
        }
        $actions = $alert || StreamerMode::active($notifiable) ? [] : NotifyActions::for($data);
        // Кнопки вже є — додаємо й «Через годину», поки є місце (Android показує до трьох).
        if ($actions !== [] && count($actions) < 3 && app(SnoozedNotifications::class)->on() && SnoozedNotifications::allowed((string) ($data['kind'] ?? ''))) {
            $actions[] = ['key' => 'snooze', 'label' => 'Через годину', 'method' => 'POST', 'path' => "/notifications/{$notification->id}/snooze", 'body' => ['preset' => 'hour'], 'done' => 'Нагадаємо за годину.'];
        }
        $sound = NotifySounds::category((string) ($data['kind'] ?? ''));
        $job = new SendPushNotification(
            $notifiable->id,
            $title,
            Str::ucfirst($body),
            array_filter([
                'type' => 'notification',
                'id' => (string) $notification->id,
                'kind' => (string) ($data['kind'] ?? 'generic'),
                'url' => (string) ($data['url'] ?? '/notifications'),
                'severity' => isset($data['severity']) ? (string) $data['severity'] : null,
                'alert_type' => isset($data['alert_type']) ? (string) $data['alert_type'] : null,
                'accent' => isset($data['accent']) ? (string) $data['accent'] : null,
                'expires_at' => $alert ? (string) (now()->getTimestamp() + self::ALERT_TTL) : null,
                'actions' => $actions !== [] ? (string) json_encode($actions, JSON_UNESCAPED_UNICODE) : null,
                'sound' => $sound,
                'shade' => $alert ? null : NotifyGroups::shade((string) ($data['kind'] ?? '')),
                'tag' => $alert ? null : NotifyGroups::tag($data, (string) $notification->id),
            ], fn ($v) => $v !== null),
            $alert ? self::CHANNEL_ALERTS : ($sound !== null ? NotifySounds::CHANNELS[$sound] : self::CHANNEL_ACTIVITY),
            // Тривога регіону — один «слот»: новий пуш замінює попередній, а не складається в пачку.
            // Решта — за змістом (NotifyGroups::tag): те саме вдруге замінює попереднє.
            $alert ? 'air-alert' : NotifyGroups::tag($data, (string) $notification->id),
            // Тривога в застосунок — data-повідомленням: застосунок сам малює сповіщення з кнопкою «Я в укритті».
            // Тривога й сповіщення з кнопками дій — data-повідомленням: застосунок малює їх сам.
            dataOnly: $alert || $actions !== [],
            ttl: match (true) {
                $alert => self::ALERT_TTL,
                $rally => FamilyRally::MINUTES * 60,
                default => null,
            },
        );
        // Тривогу — одразу, повз загальну чергу: черга може стояти за важкими задачами хвилинами.
        $alert ? dispatch_sync($job) : dispatch($job)->delay($rally ? 0 : $this->pause($notifiable->id));
    }

    /**
     * Нове повідомлення в чаті: усім учасникам, крім автора й тих, хто вимкнув звук.
     *
     * @param  array<string, mixed>  $payload  повідомлення у форматі MessengerPresenter::message
     */
    public function message(Conversation $conversation, Message $message, array $payload): void
    {
        if ($message->user_id === null) {
            $this->botMessage($conversation, $message, $payload);

            return;
        }

        $folders = $conversation->activeParticipants()
            ->where('user_id', '!=', $message->user_id)
            ->whereNull('request')
            ->where('is_muted', false)
            ->pluck('folder', 'user_id')
            ->all();
        // «Не турбувати» — без пушів.
        $recipients = User::query()->whereIn('id', array_keys($folders))->get(['id', 'preferences'])
            ->reject(fn (User $u) => app(FolderMutes::class)->covers($u, $folders[$u->id] ?? null))
            // Гра на ПК: близькі друзі проходять крізь «Не турбувати».
            ->reject(fn (User $u) => $u->doNotDisturb() && ! (! $u->silenced() && app(GameFocus::class)->isClose($u, $message->user_id)))->pluck('id')->all();
        $this->sendMessagePush($conversation, $message, $payload, $recipients, (string) ($payload['user']['name'] ?? 'GameCon'), $payload['user']['first_name'] ?? null, avatar: $payload['user']['avatar_url'] ?? null);
    }

    /**
     * Повідомлення бота: в особистій бесіді з ботом — людині; у групі — лише тому, кому бот відповів
     * (на його повідомлення чи команду), щоб боти не засипали пушами весь чат.
     *
     * @param  array<string, mixed>  $payload
     */
    private function botMessage(Conversation $conversation, Message $message, array $payload): void
    {
        $bot = $message->meta['bot'] ?? null;
        if (! is_array($bot)) {
            return;
        }
        if ($conversation->bot_app_id !== null) {
            $targets = $conversation->activeParticipants()->pluck('user_id')->all();
        } else {
            $replyTo = $message->reply_to_id !== null ? Message::query()->whereKey($message->reply_to_id)->value('user_id') : null;
            $invoker = $message->meta['interaction']['user']['id'] ?? null;
            $targets = array_values(array_filter([$replyTo, is_numeric($invoker) ? (int) $invoker : null]));
        }
        if ($targets === []) {
            return;
        }
        $recipients = $conversation->activeParticipants()
            ->whereIn('user_id', $targets)
            ->where('is_muted', false)
            ->pluck('folder', 'user_id')
            ->all();
        $recipients = User::query()->whereIn('id', array_keys($recipients))->get(['id', 'preferences'])
            ->reject(fn (User $u) => app(FolderMutes::class)->covers($u, $recipients[$u->id] ?? null))
            ->reject(fn (User $u) => $u->doNotDisturb())->pluck('id')->all();
        $name = (string) ($bot['name'] ?? 'Бот');
        $this->sendMessagePush($conversation, $message, $payload, $recipients, $name, $name, true);
    }

    /** Голосове одразу після власного дзвінка без відповіді — тривалість; інакше null. */
    private function afterMissedCall(Message $message): ?int
    {
        if ($message->type !== Message::TYPE_VOICE) {
            return null;
        }
        $before = Message::query()->where('conversation_id', $message->conversation_id)->where('id', '<', $message->id)->latest('id')->first();
        $call = $before?->type === Message::TYPE_SYSTEM ? ($before->meta['call'] ?? null) : null;
        if (! is_array($call) || ($call['missed'] ?? false) !== true || (int) $call['started_by'] !== $message->user_id || $before->created_at?->lt(now()->subMinutes(15))) {
            return null;
        }

        return (int) $message->attachments()->value('duration');
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<int, int|string>  $recipients
     */
    private function sendMessagePush(Conversation $conversation, Message $message, array $payload, array $recipients, string $author, ?string $firstName, bool $bot = false, ?string $avatar = null): void
    {
        $recipients = array_values(array_unique([
            ...($this->fcm->configured() ? PushDevice::query()->whereIn('user_id', $recipients)->distinct()->pluck('user_id')->all() : []),
            ...WebPushSubscription::query()->whereIn('user_id', $recipients)->distinct()->pluck('user_id')->all(),
        ]));
        if ($recipients === []) {
            return;
        }

        $preview = Str::limit((string) ($payload['preview'] ?? 'Повідомлення'), 180);
        // Особиста бесіда з ботом технічно групова, але показуємо її як діалог: заголовок — ім’я бота.
        $group = $conversation->isGroup() && $conversation->bot_app_id === null;
        $title = $group ? (string) ($conversation->title ?: 'Чат') : $author;
        if (! $group && ($seconds = $this->afterMissedCall($message)) !== null) {
            $preview = 'Пропущений дзвінок · голосове '.sprintf('%d:%02d', intdiv($seconds, 60), $seconds % 60);
        }
        $body = $group ? ($firstName ?? $author).': '.$preview : $preview;

        // Режим стримера (вручну чи сам під час ефіру): на екрані не має бути імен і текстів листування.
        $users = User::query()->whereIn('id', $recipients)->get();
        $streamers = array_flip($users->filter(fn (User $u) => StreamerMode::active($u))->pluck('id')->all());
        $sounds = $users->mapWithKeys(fn (User $u) => [$u->id => app(ChatSounds::class)->for($u, $conversation->id)])->all();

        foreach ($recipients as $userId) {
            $hide = isset($streamers[$userId]);
            SendPushNotification::dispatch(
                (int) $userId,
                $hide ? 'GameCon' : $title,
                $hide ? 'Нове повідомлення' : $body,
                [
                    'type' => 'message',
                    'conversation_id' => (string) $conversation->id,
                    'message_id' => (string) $message->id,
                    'author' => $hide ? 'GameCon' : $author,
                    'text' => $hide ? 'Нове повідомлення' : $preview,
                    'streamer' => $hide ? '1' : '0',
                    'group' => $group ? '1' : '0',
                    'bot' => $bot ? '1' : '0',
                    // Надіслано «без звуку»: сповіщення є, але тихе.
                    ...($message->isQuiet() || ($sounds[$userId] ?? null) === 'off' ? ['quiet' => '1'] : []),
                    // Свій звук чату: застосунок бере канал цього звуку.
                    ...(! in_array($sounds[$userId] ?? null, [null, 'off'], true) ? ['chat_sound' => $sounds[$userId]] : []),
                    // Для бульбашки чату на Android; у режимі стримера обличчя теж не показуємо.
                    ...(! $group && ! $hide && $avatar ? ['avatar' => $avatar] : []),
                    'url' => '/messages/'.$conversation->id,
                ],
                self::CHANNEL_MESSAGES,
                'chat-'.$conversation->id,
                dataOnly: true,
            )->delay($this->pause((int) $userId));
        }
    }

    /**
     * «Увійти через застосунок»: браузер просить вхід — лише в застосунок (не в браузери).
     */
    public function appLogin(User $user, AppLoginRequest $request): void
    {
        if (! $this->fcm->configured() || ! PushDevice::query()->where('user_id', $user->id)->exists()) {
            return;
        }

        SendPushNotification::dispatch(
            $user->id,
            'Запит на вхід у GameCon',
            // Видимий блок notification (не data-only): у фоні застосунок інакше push не покаже.
            implode(' · ', array_filter([AccountSecurity::device($request->user_agent), $request->city ?? $request->country])).'. Підтвердіть, якщо це ви.',
            [
                'type' => 'app_login',
                'id' => $request->id,
                'url' => '/app-login/'.$request->id,
            ],
            self::CHANNEL_ACTIVITY,
            'app-login-'.$request->id,
            appOnly: true,
        );
    }

    /** Людина щойно діяла на сайті за комп’ютером (ставить TrackUserActivity). */
    public static function deskKey(int $userId): string
    {
        return 'desk.active.'.$userId;
    }

    /** Програма для ПК працює й сама показує нові повідомлення (ставить AuthenticateApiToken). */
    public static function pcKey(int $userId): string
    {
        return 'pc.running.'.$userId;
    }

    /**
     * Поки людина за комп’ютером, телефон чекає: прочитане за цей час push не отримає (див. SendPushNotification).
     */
    private function pause(int $userId): ?int
    {
        return Cache::has(self::deskKey($userId)) ? self::DESK_PAUSE : null;
    }

    /**
     * Прочитано на іншому пристрої — прибрати зі шторки телефону. [$tag] null — усі рядки дзвіночка.
     */
    public function read(int $userId, ?string $tag = null): void
    {
        if (! $this->fcm->configured() || ! Cache::pull(self::shownKey($userId, $tag))) {
            return;
        }
        SendPushNotification::dispatch($userId, '', '', array_filter(['type' => 'read', 'tag' => $tag]), self::CHANNEL_ACTIVITY, dataOnly: true, appOnly: true);
    }

    /** Чи є що прибирати: щось показали на телефоні й відтоді не читали. */
    public static function shownKey(int $userId, ?string $tag): string
    {
        return 'push.shown.'.$userId.'.'.($tag !== null && str_starts_with($tag, 'chat-') ? $tag : 'bell');
    }

    private function reachable(int $userId): bool
    {
        return ($this->fcm->configured() && PushDevice::query()->where('user_id', $userId)->exists())
            || WebPushSubscription::query()->where('user_id', $userId)->exists();
    }

    /**
     * Заголовок як у списку сповіщень сайту: ім’я автора, [ТЕГ] сім’ї або назва спільноти.
     *
     * @param  array<string, mixed>  $data
     */
    private function sender(array $data): string
    {
        $actorId = $this->modelId($data['actor_id'] ?? null);
        if ($actorId !== null) {
            $actor = User::query()->find($actorId);
            if ($actor instanceof User) {
                return $actor->name;
            }
        }

        $familyId = $this->modelId($data['family_id'] ?? null);
        if ($familyId !== null) {
            $family = Family::query()->find($familyId);
            if ($family instanceof Family) {
                return '['.$family->tag.'] '.$family->name;
            }
        }

        $communityId = $this->modelId($data['community_id'] ?? null);
        if ($communityId !== null) {
            $community = Community::query()->find($communityId);
            if ($community instanceof Community) {
                return $community->name;
            }
        }

        return 'GameCon';
    }

    private function modelId(mixed $value): ?int
    {
        if (is_int($value)) {
            return $value;
        }

        if (is_string($value) && ctype_digit($value)) {
            return (int) $value;
        }

        return null;
    }
}
