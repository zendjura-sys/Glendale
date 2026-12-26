<?php

namespace App\Services\Account;

use App\Models\ApiToken;
use App\Models\BotInstall;
use App\Models\NearbyProfile;
use App\Models\User;
use App\Models\UserSession;
use App\Services\Auth\SecurityCheck;
use App\Services\Developer\OAuthServer;
use App\Services\ParentalControl;
use App\Services\Party\PlayersNearby;
use App\Services\Phones\PhoneNumbers;
use App\Services\Servers\ServerOAuth;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use App\Support\TeenMode;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * «Перевірка приватності»: усе, що бачать інші, одним списком (сайт і застосунок).
 *
 * Свого сховища тут немає: картки читають і пишуть ті самі налаштування, що й решта сторінок
 * (users.is_private, message_privacy, preferences, NearbyProfile). Порада є лише там, де справді варто щось змінити.
 *
 * @phpstan-type Control array{type: 'switch'|'choice', field: string, label: string, value: bool|string, options?: list<array{value: string, label: string}>}
 * @phpstan-type Card array{key: string, title: string, state: string, tip: string|null, controls: list<Control>, link: array{href: string, label: string}|null}
 */
class PrivacyCheck
{
    /** Стільки входів — ще звично; далі радимо переглянути список (як у SecurityCheck). */
    private const MANY_SESSIONS = 5;

    /** Застосунок не користувався доступом стільки днів — радимо відключити. */
    private const UNUSED_DAYS = 90;

    private const WHO = ['everyone' => 'Усі', 'request' => 'Через запит', 'friends' => 'Лише друзі', 'nobody' => 'Ніхто'];

    public function __construct(
        private readonly ModuleManager $modules,
        private readonly Plugins $plugins,
        private readonly PhoneNumbers $phones,
        private readonly PlayersNearby $nearby,
        private readonly ParentalControl $parental,
        private readonly OAuthServer $apps,
        private readonly ServerOAuth $serverApps,
    ) {}

    /** @return array{tips: int, groups: list<array{key: string, title: string, cards: list<Card>}>} */
    public function for(User $user): array
    {
        $groups = [
            ['key' => 'page', 'title' => 'Ваша сторінка', 'cards' => $this->page($user)],
            ['key' => 'contact', 'title' => 'Зв’язок з вами', 'cards' => $this->contact($user)],
            ['key' => 'account', 'title' => 'Доступ до акаунта', 'cards' => $this->account($user)],
        ];

        return [
            'tips' => count(array_filter(array_merge(...array_column($groups, 'cards')), fn (array $card) => $card['tip'] !== null)),
            'groups' => $groups,
        ];
    }

    /**
     * Які поля людина зараз може змінити (розділ вимкнено чи режим його ховає — поля немає).
     *
     * @return array<string, list<mixed>>
     */
    public function rules(User $user): array
    {
        $rules = ['private' => ['sometimes', 'boolean'], 'online' => ['sometimes', 'boolean']];
        if ($this->modules->enabled('messages')) {
            $rules += [
                'messages' => ['sometimes', Rule::in(User::MESSAGE_PRIVACY)],
                'calls' => ['sometimes', Rule::in(User::CALL_PRIVACY)],
                'groups' => ['sometimes', Rule::in(User::GROUP_ADD_PRIVACY)],
            ];
        }
        if ($this->modules->enabled('phone')) {
            $rules += ['phone_visible' => ['sometimes', 'boolean'], 'phone_calls' => ['sometimes', Rule::in(PhoneNumbers::PRIVACY)]];
        }
        if ($this->modules->enabled('music')) {
            $rules['listening'] = ['sometimes', 'boolean'];
        }
        if ($this->plugins->on('players_nearby')) {
            // Увімкнути можна лише там, де людина вказує місто.
            $rules['nearby'] = ['sometimes', 'declined'];
        }

        return $rules;
    }

    /** @param  array<string, mixed>  $data  перевірене за rules() */
    public function update(User $user, array $data): void
    {
        if (isset($data['messages']) && $data['messages'] !== User::MESSAGES_FRIENDS && TeenMode::on($user)) {
            throw ValidationException::withMessages(['messages' => 'У безпечному режимі писати можуть лише друзі.']);
        }
        $fill = [
            ...(array_key_exists('private', $data) ? ['is_private' => (bool) $data['private']] : []),
            ...(isset($data['messages']) ? ['message_privacy' => $data['messages']] : []),
            ...(isset($data['calls']) ? ['call_privacy' => $data['calls']] : []),
            ...(isset($data['groups']) ? ['group_add' => $data['groups']] : []),
        ];
        if ($fill !== []) {
            $user->fill($user->applyContactPrivacy($fill))->save();
        }

        $prefs = [
            ...(isset($data['phone_calls']) ? ['phone_privacy' => $data['phone_calls']] : []),
            ...(array_key_exists('phone_visible', $data) ? ['phone_visible' => (bool) $data['phone_visible']] : []),
            ...(array_key_exists('listening', $data) ? ['show_listening' => (bool) $data['listening']] : []),
        ];
        if (array_key_exists('online', $data) && (bool) $data['online'] === ($user->pref('presence') === 'invisible')) {
            $prefs['presence'] = $data['online'] ? 'online' : 'invisible';
        }
        if ($prefs !== []) {
            $user->mergePref($prefs);
        }
        if (array_key_exists('listening', $data)) {
            Cache::forget('music.now.'.$user->id);
        }
        if (array_key_exists('nearby', $data)) {
            $this->nearby->disable($user);
        }
    }

    /** @return list<Card> */
    private function page(User $user): array
    {
        $private = (bool) $user->is_private;
        $teen = TeenMode::on($user);
        $city = trim((string) $user->city);
        $cards = [
            $this->card('profile', 'Хто бачить профіль',
                $private ? 'Записи, друзів і фото на вашій сторінці бачать лише друзі.' : 'Сторінку бачать усі, навіть без входу в GameCon.',
                $teen && ! $private ? 'Вам ще немає 18 або увімкнено безпечний режим. Із закритим профілем спокійніше.' : null,
                [$this->switch('private', 'Закритий профіль', $private)]),
            $this->card('posts', 'Хто бачить записи',
                $private ? 'Вашу стіну бачать друзі. Окремий запис «Усім» може траплятися іншим у стрічці.' : 'Кожен запис бачать ті, кого ви вибрали: усі, друзі чи тільки ви.',
                null, [], ['/'.$user->username, 'Переглянути записи']),
            $this->card('city', 'Місто',
                $city === '' ? 'Місто не вказано, тож його ніхто не бачить.' : "У профілі й пошуку людей видно: {$city}.",
                $private && $city !== '' ? 'Закритий профіль не ховає місто. Якщо не хочете його показувати, приберіть у налаштуваннях профілю.' : null,
                [], ['/settings/profile', $city === '' ? 'Налаштування профілю' : 'Змінити місто']),
        ];
        if ($this->plugins->on('players_nearby')) {
            $mine = NearbyProfile::query()->where('user_id', $user->id)->first();
            $place = $mine === null ? '' : implode(', ', array_filter([$mine->city, $mine->district]));
            $cards[] = $this->card('nearby', 'Гравці поруч',
                $mine === null ? 'Вас немає серед гравців поруч.' : "Гравці з вашого міста бачать: {$place}. Точного місця не видно нікому.",
                null, $mine === null ? [] : [$this->switch('nearby', 'Показувати мене поруч', true)],
                $mine === null ? ['/party/hub', 'Відкрити «Хто поруч»'] : null);
        }
        $cards[] = $this->card('search', 'Пошук',
            ($teen ? 'Дорослі, з якими ви не дружите, не знаходять вас у пошуку GameCon.' : 'Люди знаходять вас у GameCon за іменем і ніком.')
                .($private ? ' У Google та інших пошуковиках сторінки немає.' : ' Сторінка може бути в Google та інших пошуковиках.'));
        if ($this->modules->enabled('music')) {
            $on = $user->showsListening();
            $cards[] = $this->card('listening', 'Що ви слухаєте',
                $on ? 'Інші бачать, яка музика у вас грає.' : 'Ніхто не бачить, що у вас грає.',
                null, [$this->switch('listening', 'Показувати, що я слухаю', $on)]);
        }

        return $cards;
    }

    /** @return list<Card> */
    private function contact(User $user): array
    {
        $teen = TeenMode::on($user);
        $invisible = $user->pref('presence') === 'invisible';
        $except = ['close' => ' Близькі друзі однаково бачать.', 'family' => ' Сім’я однаково бачить.', 'close_family' => ' Близькі друзі й сім’я однаково бачать.'];
        $cards = [
            $this->card('online', 'Коли ви в мережі',
                $invisible ? 'Ви невидимі: для інших ви не в мережі.'.($except[(string) $user->pref('invisible_except', 'nobody')] ?? '') : 'Усі бачать, що ви в мережі.',
                null, [$this->switch('online', 'Показувати, що я в мережі', ! $invisible)]),
        ];
        if ($this->modules->enabled('messages')) {
            $messages = $teen ? User::MESSAGES_FRIENDS : (string) $user->message_privacy;
            $calls = (string) $user->pref('call_privacy', 'everyone');
            $groups = (string) $user->pref('group_add', 'friends');
            $cards[] = $this->card('messages', 'Хто може писати вам',
                $teen ? 'У безпечному режимі писати можуть лише друзі.' : match ($messages) {
                    User::MESSAGES_FRIENDS => 'Писати можуть лише друзі.',
                    User::MESSAGES_REQUEST => 'Друзі, сім’я і клан пишуть одразу. Повідомлення інших чекають у «Запитах» без сповіщень.',
                    default => 'Писати може кожен, кого ви не заблокували.',
                },
                null, $teen ? [] : [$this->choice('messages', 'Хто може писати вам', $messages, User::MESSAGE_PRIVACY)]);
            $cards[] = $this->card('calls', 'Хто може дзвонити вам',
                ['friends' => 'Дзвонити можуть лише друзі.', 'nobody' => 'Особисті дзвінки вимкнено.'][$calls] ?? 'Дзвонити можуть усі, хто може вам писати.',
                null, [$this->choice('calls', 'Хто може дзвонити вам', $calls, User::CALL_PRIVACY)]);
            $cards[] = $this->card('groups', 'Групові бесіди',
                $groups === 'nobody' ? 'Додати вас не може ніхто. Ви входите самі за запрошенням.' : 'Додавати вас у бесіди можуть друзі.',
                null, [$this->choice('groups', 'Хто може додавати вас у бесіди', $groups, User::GROUP_ADD_PRIVACY)]);
        }
        if ($this->modules->enabled('phone') && ($number = $this->phones->current($user)) !== null) {
            $visible = $this->phones->visibleOnProfile($user);
            $who = (string) $user->pref('phone_privacy', 'everyone');
            $cards[] = $this->card('phone', 'Номер GameCon',
                ($visible ? 'Номер видно у вашому профілі.' : 'Номера у профілі немає.')
                    .(['friends' => ' Дзвонити за ним можуть лише друзі.', 'nobody' => ' Дзвінки за ним вимкнено.'][$who] ?? ' Дзвонити за ним може кожен, хто його знає.'),
                $user->is_private && $visible && $who === 'everyone' ? 'Профіль закритий, але номер бачать усі. Його можна сховати.' : null,
                [$this->switch('phone_visible', 'Показувати номер у профілі', $visible), $this->choice('phone_calls', 'Хто може дзвонити за номером', $who, PhoneNumbers::PRIVACY)]);
        }

        return $cards;
    }

    /** @return list<Card> */
    private function account(User $user): array
    {
        $codes = $user->two_factor_confirmed_at !== null;
        $keys = $user->passkeys()->count();
        $sessions = UserSession::query()->where('user_id', $user->id)->count() + ApiToken::query()->where('user_id', $user->id)->count();
        $cards = [
            $this->card('second_factor', 'Другий крок входу',
                match (true) {
                    $codes && $keys > 0 => 'Увімкнено код підтвердження і ключ доступу.',
                    $codes => 'Увімкнено код підтвердження.',
                    $keys > 0 => 'Є ключ доступу для входу без пароля.',
                    default => 'Для входу досить пароля.',
                },
                SecurityCheck::hasSecondFactor($user) ? null : 'Додайте код підтвердження або ключ доступу. Тоді самого пароля для входу буде замало.',
                [], ['/settings/security', 'Відкрити безпеку']),
            $this->card('sessions', 'Активні входи', "Відкритих входів: {$sessions}.",
                $sessions > self::MANY_SESSIONS ? 'Перегляньте список і завершіть входи, якими вже не користуєтесь.' : null,
                [], ['/settings/account', 'Переглянути входи']),
            $this->apps($user),
        ];
        $family = $this->family($user);

        return $family === null ? $cards : [...$cards, $family];
    }

    /** @return Card */
    private function apps(User $user): array
    {
        $connected = [...$this->apps->connected($user), ...$this->serverApps->connections($user)];
        $bots = BotInstall::query()->where('target_type', 'user')->where('target_id', $user->id)->count();
        $border = now()->subDays(self::UNUSED_DAYS);
        $unused = array_filter($connected, function (array $app) use ($border) {
            $used = $app['last_used_at'] ?? $app['since'] ?? null;

            return is_string($used) && Carbon::parse($used)->lt($border);
        });
        $names = implode(', ', array_slice(array_values(array_unique(array_map(fn (array $app) => (string) $app['name'], $unused))), 0, 3));
        $count = count($connected);

        return $this->card('apps', 'Застосунки й боти',
            $count + $bots === 0 ? 'Жоден сторонній застосунок чи бот не має доступу до акаунта.' : "Мають доступ: застосунків {$count}, ботів {$bots}.",
            $names === '' ? null : "Давно не користувалися доступом: {$names}. Якщо вони не потрібні, відключіть їх.",
            [], $count + $bots === 0 ? null : ['/settings/connected-apps', 'Переглянути доступ']);
    }

    /** @return Card|null */
    private function family(User $user): ?array
    {
        $state = $this->parental->state($user);
        $active = fn (string $side) => array_values(array_filter($state[$side], fn (array $link) => $link['status'] === ParentalControl::ACTIVE));
        $children = count($active('children'));
        $parts = array_filter([
            TeenMode::on($user) ? 'Безпечний режим увімкнено.' : null,
            $active('parents') !== [] ? 'Батьки бачать загальну картину: кількість друзів і спільнот, останній вхід. Листування не бачать.' : null,
            $children > 0 ? "Підключено дітей: {$children}." : null,
        ]);

        return $parts === [] ? null : $this->card('parental', 'Батьківський контроль', implode(' ', $parts), null, [], ['/settings/parental', 'Відкрити контроль']);
    }

    /**
     * @param  list<Control>  $controls
     * @param  array{string, string}|null  $link
     * @return Card
     */
    private function card(string $key, string $title, string $state, ?string $tip = null, array $controls = [], ?array $link = null): array
    {
        return ['key' => $key, 'title' => $title, 'state' => $state, 'tip' => $tip, 'controls' => $controls,
            'link' => $link === null ? null : ['href' => $link[0], 'label' => $link[1]]];
    }

    /** @return Control */
    private function switch(string $field, string $label, bool $value): array
    {
        return ['type' => 'switch', 'field' => $field, 'label' => $label, 'value' => $value];
    }

    /**
     * @param  list<string>  $options
     * @return Control
     */
    private function choice(string $field, string $label, string $value, array $options): array
    {
        return ['type' => 'choice', 'field' => $field, 'label' => $label, 'value' => $value,
            'options' => array_map(fn (string $option) => ['value' => $option, 'label' => self::WHO[$option]], $options)];
    }
}
