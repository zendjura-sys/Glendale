<?php

namespace Database\Seeders;

use App\Models\ApiToken;
use App\Models\Friendship;
use App\Models\GtaServer;
use App\Models\Track;
use App\Models\User;
use App\Services\Messenger;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

/**
 * Мінімальні дані для e2e-тестів сайту (tests/e2e, CI): дві людини-друзі й розмова між ними.
 * Без мережі (на відміну від DemoSeeder, що качає фото). Пароль — лише для тестової бази CI.
 */
class E2eSeeder extends Seeder
{
    public const EMAIL = 'e2e@gamecon.test';

    public const PASSWORD = 'e2e-password';

    public function run(Messenger $messenger): void
    {
        $this->call(DatabaseSeeder::class);

        $make = fn (string $username, string $first, string $last) => User::query()->updateOrCreate(['username' => $username], [
            'first_name' => $first,
            'last_name' => $last,
            'name' => $first.' '.$last,
            'email' => $username === 'e2e' ? self::EMAIL : $username.'@gamecon.test',
            'password' => Hash::make(self::PASSWORD),
            'email_verified_at' => now(),
            'last_seen_at' => now(),
        ]);

        $me = $make('e2e', 'Тест', 'Гравець');
        $friend = $make('olena.e2e', 'Олена', 'Коваленко');
        // Лише для сторінки-зразка /admin/ui (a11y.spec.mjs).
        $make('admin.e2e', 'Марк', 'Шевченко')->forceFill(['role' => User::ROLE_ADMIN])->save();
        // Вікно «Отримайте свій номер» і тур новачка вже закриті — не перекривають сторінки в тестах.
        $me->mergePref(['phone_prompt' => false, 'tour_done' => true]);
        $friend->mergePref(['phone_prompt' => false]);

        Friendship::query()->firstOrCreate(
            ['requester_id' => $me->id, 'addressee_id' => $friend->id],
            ['status' => Friendship::ACCEPTED, 'accepted_at' => now()],
        );

        // Сервер для сім'ї та ключ «ведучого в застосунку» (хеш рядка e2e-host-token) — для flows.spec.mjs.
        GtaServer::query()->firstOrCreate(['slug' => 'e2e-rp'], ['name' => 'E2E RP', 'status' => GtaServer::STATUS_PUBLISHED, 'platform' => 'ragemp']);
        ApiToken::query()->firstOrCreate(['token' => hash('sha256', 'e2e-host-token')], ['user_id' => $friend->id, 'name' => 'GameCon Flutter']);

        // Трек із найдовшим меню «⋯» (свій, з альбомом і без тексту) — для smoke.spec.mjs.
        Track::query()->firstOrCreate(
            ['user_id' => $me->id, 'title' => 'Тестовий трек'],
            ['artist' => 'E2E', 'album' => 'Альбом', 'duration' => 60, 'path' => 'e2e/track.mp3', 'mime' => 'audio/mpeg', 'size' => 1000],
        );

        $chat = $messenger->direct($me, $friend);
        if (! $chat->messages()->exists()) {
            $messenger->send($chat, $friend, 'Привіт! Зайдеш сьогодні на катку?');
        }
    }
}
