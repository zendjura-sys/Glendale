<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Notifications\AccountNotice;
use App\Services\FriendshipService;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Відновлення акаунта через довірених друзів: людина обирає 3–5 друзів; коли не може увійти,
 * кожен із них отримує запит і особистий код. Людина збирає коди (дзвінком, наживо) — і з
 * достатньою кількістю отримує посилання на новий пароль. Друзі акаунта не бачать і не входять у нього.
 */
class FriendRecovery
{
    public const MIN = 3;

    public const MAX = 5;

    public const TTL_MINUTES = 60;

    /** Стільки разів можна помилитися з кодами одного запиту. */
    public const MAX_TRIES = 8;

    /** Стільки запитів на акаунт за добу: друзів не засипають сповіщеннями. */
    public const PER_DAY = 3;

    public function __construct(private readonly FriendshipService $friends) {}

    /** @return list<int> */
    public function contactIds(User $user): array
    {
        return array_values(DB::table('trusted_contacts')->where('user_id', $user->id)->orderBy('id')->pluck('contact_id')->map(fn ($id) => (int) $id)->all());
    }

    /**
     * @return array{contacts: list<array<string, mixed>>, friends: list<array<string, mixed>>, min: int, max: int, ready: bool}
     */
    public function state(User $user): array
    {
        $ids = $this->contactIds($user);
        $friendIds = $this->friends->friendIds($user);
        $cards = User::query()->whereIn('id', array_unique([...$ids, ...array_slice($friendIds, 0, 200)]))->get()->keyBy('id');

        return [
            'contacts' => array_values(array_filter(array_map(fn (int $id) => $cards->get($id)?->toCard(), $ids))),
            'friends' => array_values(array_filter(array_map(fn (int $id) => $cards->get($id)?->toCard(), array_slice($friendIds, 0, 200)))),
            'min' => self::MIN,
            'max' => self::MAX,
            'ready' => count($ids) >= self::MIN,
        ];
    }

    /**
     * @param  list<int>  $ids
     */
    public function setContacts(User $user, array $ids): void
    {
        app(Plugins::class)->ensure('friend_recovery');
        $ids = array_values(array_unique(array_map('intval', $ids)));
        if ($ids !== [] && (count($ids) < self::MIN || count($ids) > self::MAX)) {
            throw ValidationException::withMessages(['contacts' => 'Оберіть від 3 до 5 довірених друзів.']);
        }
        $friendIds = $this->friends->friendIds($user);
        if (array_diff($ids, $friendIds) !== []) {
            throw ValidationException::withMessages(['contacts' => 'Довіреними можуть бути лише ваші друзі.']);
        }
        DB::transaction(function () use ($user, $ids) {
            DB::table('trusted_contacts')->where('user_id', $user->id)->delete();
            foreach ($ids as $id) {
                DB::table('trusted_contacts')->insertOrIgnore(['user_id' => $user->id, 'contact_id' => $id, 'created_at' => now(), 'updated_at' => now()]);
            }
        });
        Log::info('security: trusted contacts set', ['user' => $user->id, 'count' => count($ids)]);
    }

    /**
     * Почати відновлення за ніком чи поштою. Повертає токен сторінки введення кодів
     * або null, якщо в акаунта немає довірених друзів (відповідь для людини та сама).
     */
    public function start(string $login, ?string $ip = null): ?string
    {
        if (! app(Plugins::class)->on('friend_recovery')) {
            return null;
        }
        $login = trim($login);
        $user = User::query()->where('email', mb_strtolower($login))->orWhere('username', ltrim(mb_strtolower($login), '@'))->first();
        if ($user === null || $user->isBanned() || $user->email === null) {
            return null;
        }
        $ids = $this->contactIds($user);
        if (count($ids) < self::MIN) {
            return null;
        }
        if (DB::table('recovery_requests')->where('user_id', $user->id)->where('created_at', '>=', now()->subDay())->count() >= self::PER_DAY) {
            return null;
        }
        DB::table('recovery_requests')->where('user_id', $user->id)->where('status', 'pending')->update(['status' => 'replaced', 'updated_at' => now()]);
        $codes = [];
        foreach ($ids as $id) {
            $codes[$id] = (string) random_int(100000, 999999);
        }
        $token = Str::random(48);
        $requestId = DB::table('recovery_requests')->insertGetId([
            'user_id' => $user->id,
            'token' => hash('sha256', $token),
            'status' => 'pending',
            'codes' => Crypt::encryptString((string) json_encode($codes)),
            'revealed' => json_encode([]),
            'ip' => $ip,
            'expires_at' => now()->addMinutes(self::TTL_MINUTES),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        foreach (User::query()->whereIn('id', $ids)->get() as $contact) {
            $contact->notify(new AccountNotice('recovery_vouch', $user, 'просить допомогти відновити акаунт',
                'Спершу переконайтеся, що це справді ваш друг (зателефонуйте), і лише тоді передайте код.', "/recovery/vouch/{$requestId}"));
        }
        $user->notify(new AccountNotice('recovery_started', null, 'Почато відновлення акаунта через друзів',
            'Якщо це не ви — просто нічого не робіть: без кодів від друзів ніхто не увійде. Змініть пароль, якщо маєте доступ.', '/settings/security'));
        Log::info('security: friend recovery started', ['user' => $user->id, 'request' => $requestId]);

        return $token;
    }

    /**
     * Запит для друга: хто просить і чи вже показано код.
     *
     * @return array{id: int, user: array<string, mixed>|null, revealed: bool, code: string|null, expires_at: string, active: bool}
     */
    public function vouchState(User $contact, int $requestId, bool $reveal = false): array
    {
        $row = DB::table('recovery_requests')->where('id', $requestId)->first();
        $codes = $row ? (array) json_decode(Crypt::decryptString((string) $row->codes), true) : [];
        if ($row === null || ! array_key_exists((string) $contact->id, $codes) && ! array_key_exists($contact->id, $codes)) {
            throw ValidationException::withMessages(['request' => 'Запит не знайдено.']);
        }
        $active = $row->status === 'pending' && now()->lt($row->expires_at);
        $revealed = (array) json_decode((string) $row->revealed, true);
        if ($reveal && $active && ! in_array($contact->id, $revealed, true)) {
            $revealed[] = $contact->id;
            DB::table('recovery_requests')->where('id', $requestId)->update(['revealed' => json_encode($revealed), 'updated_at' => now()]);
            Log::info('security: recovery code revealed', ['request' => $requestId, 'contact' => $contact->id]);
        }
        $shown = in_array($contact->id, $revealed, true);

        return [
            'id' => (int) $row->id,
            'user' => User::query()->find((int) $row->user_id)?->toCard(),
            'revealed' => $shown,
            'code' => $shown && $active ? (string) ($codes[$contact->id] ?? $codes[(string) $contact->id] ?? '') : null,
            'expires_at' => (string) $row->expires_at,
            'active' => $active,
        ];
    }

    /**
     * Перевірка зібраних кодів: достатньо — посилання на новий пароль.
     *
     * @param  list<string>  $codes
     */
    public function verify(string $token, array $codes): string
    {
        $row = DB::table('recovery_requests')->where('token', hash('sha256', $token))->first();
        if ($row === null || $row->status !== 'pending' || now()->gte($row->expires_at)) {
            // Невідомий запит відповідає так само: чи є в акаунта довірені друзі, не розкриваємо.
            throw ValidationException::withMessages(['codes' => 'Коди не підходять або запит застарів. Перевірте їх чи почніть спочатку.']);
        }
        $tries = 'recovery-tries:'.$row->id;
        if (RateLimiter::tooManyAttempts($tries, self::MAX_TRIES)) {
            DB::table('recovery_requests')->where('id', $row->id)->update(['status' => 'blocked', 'updated_at' => now()]);
            throw ValidationException::withMessages(['codes' => 'Забагато помилок. Почніть відновлення спочатку.']);
        }
        $expected = array_map('strval', array_values((array) json_decode(Crypt::decryptString((string) $row->codes), true)));
        $given = array_values(array_unique(array_filter(array_map(fn ($c) => preg_replace('/\D/', '', (string) $c), $codes))));
        $matched = count(array_intersect($given, $expected));
        $needed = min(self::MIN, count($expected));
        if ($matched < $needed) {
            // Скільки саме кодів збіглося, не кажемо: інакше їх можна підбирати по одному.
            RateLimiter::hit($tries, self::TTL_MINUTES * 60);
            throw ValidationException::withMessages(['codes' => 'Коди не підходять або запит застарів. Перевірте їх чи почніть спочатку.']);
        }
        $user = User::query()->findOrFail((int) $row->user_id);
        DB::table('recovery_requests')->where('id', $row->id)->update(['status' => 'used', 'used_at' => now(), 'updated_at' => now()]);
        $reset = Password::broker()->createToken($user);
        Log::info('security: friend recovery completed', ['user' => $user->id, 'request' => $row->id]);
        $user->notify(new AccountNotice('recovery_done', null, 'Акаунт відновлено через друзів', 'Задайте новий пароль. Якщо це були не ви — зверніться в підтримку.', '/settings/security'));

        return url('/reset-password/'.$reset.'?email='.urlencode((string) $user->email));
    }
}
