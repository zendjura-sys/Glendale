<?php

namespace App\Support;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

/**
 * Зразкові глядачі для «Сайт чужими очима»: гість, новачок, людина в кожному режимі, учасник і лідер сім’ї.
 *
 * Людину складаємо в базі, але лише всередині транзакції, яку ViewAsSample завжди скасовує: сторінку збирають
 * ті самі правила, що й для справжньої людини, а після відповіді від зразка не лишається нічого.
 */
class SampleViewer
{
    /** Перегляд завершується сам: забутий режим не здивує завтра. */
    private const HOURS = 2;

    public const GUEST = 'guest';

    public const NEWCOMER = 'newcomer';

    public const FAMILY_MEMBER = 'family-member';

    public const FAMILY_LEADER = 'family-leader';

    private const MODE = 'mode:';

    /** Що вибрано в цьому вході. Не в сесії: одночасний фоновий запит міг би записати її старою копією. */
    public static function chosen(string $session): ?string
    {
        $kind = Cache::get(self::key($session));

        return is_string($kind) ? $kind : null;
    }

    public static function choose(string $session, ?string $kind): void
    {
        $kind === null ? Cache::forget(self::key($session)) : Cache::put(self::key($session), $kind, now()->addHours(self::HOURS));
    }

    private static function key(string $session): string
    {
        return 'view-as-sample:'.sha1($session);
    }

    public function __construct(private readonly NetworkModes $modes) {}

    /** @return list<array{id: string, name: string, description: string, icon: string}> */
    public function options(User $admin): array
    {
        $own = $this->ownFamily($admin);
        $family = $own ? "Ваша сім’я «{$own->name}»." : 'Зразкова сім’я: лише тут, у базі її немає.';
        $modes = array_map(fn (array $mode) => [
            'id' => self::MODE.$mode['id'], 'name' => $mode['name'], 'description' => $mode['description'], 'icon' => $mode['icon'],
        ], $this->modes->available());

        return [
            ['id' => self::GUEST, 'name' => 'Гість', 'description' => 'Людина без акаунта: що видно до входу.', 'icon' => 'globe'],
            ['id' => self::NEWCOMER, 'name' => 'Новачок', 'description' => 'Щойно зареєстрований акаунт: без друзів і записів.', 'icon' => 'user-plus'],
            ...$modes,
            ['id' => self::FAMILY_MEMBER, 'name' => 'Учасник сім’ї', 'description' => $family.' Найнижчий ранг.', 'icon' => 'users-round'],
            ['id' => self::FAMILY_LEADER, 'name' => 'Лідер сім’ї', 'description' => $family.' Усі права лідера.', 'icon' => 'crown'],
        ];
    }

    /** Назва для смуги «Ви дивитесь як…»; null — такого вибору немає (режим вимкнули). */
    public function name(string $kind, User $admin): ?string
    {
        foreach ($this->options($admin) as $option) {
            if ($option['id'] === $kind) {
                return $option['name'];
            }
        }

        return null;
    }

    /** Створює зразок. Викликати лише в транзакції, яку буде скасовано. */
    public function make(string $kind, User $admin, string $path = ''): ?User
    {
        if ($kind === self::GUEST) {
            return null;
        }
        // Нік щоразу інший: сталий змусив би одночасні запити чекати одне на одного (унікальний стовпець).
        // Прийшли за посиланням на зразок — беремо нік із нього, інакше його сторінка не знайшлася б.
        $key = preg_match('~\\bzrazok_([a-z0-9]{10})\\b~', $path, $m) === 1 ? $m[1] : Str::lower(Str::random(10));
        $username = 'zrazok_'.$key;
        $new = $kind === self::NEWCOMER;
        $viewer = new User;
        $viewer->forceFill([
            'name' => 'Зразок',
            'first_name' => 'Зразок',
            'last_name' => '',
            'username' => $username,
            'email' => $username.'@preview.invalid',
            'password' => Str::random(40),
            'email_verified_at' => now(),
            'role' => User::ROLE_USER,
            'locale' => $admin->locale,
            'birthday' => now()->subYears(25)->toDateString(),
            'created_at' => $new ? now() : now()->subDays(90),
            'preferences' => str_starts_with($kind, self::MODE) ? ['network_mode' => substr($kind, strlen(self::MODE))] : [],
        ])->saveQuietly();
        if (in_array($kind, [self::FAMILY_MEMBER, self::FAMILY_LEADER], true)) {
            $this->joinFamily($viewer, $admin, $kind === self::FAMILY_LEADER, preg_match('~\\bzrazkova-simia-([a-z0-9]{10})\\b~', $path, $m) === 1 ? $m[1] : $key);
        }

        return $viewer->refresh();
    }

    private function ownFamily(User $admin): ?Family
    {
        return Family::query()->where('status', Family::STATUS_ACTIVE)
            ->whereHas('members', fn ($q) => $q->where('user_id', $admin->id)->where('status', FamilyMember::STATUS_ACTIVE))
            ->orderBy('id')->first();
    }

    private function joinFamily(User $viewer, User $admin, bool $leader, string $key): void
    {
        $family = $this->ownFamily($admin);
        if ($family === null) {
            $server = GtaServer::query()->orderBy('id')->first()
                ?? GtaServer::query()->create(['name' => 'Зразковий сервер', 'slug' => 'zrazkovyi-server', 'is_active' => true]);
            $family = Family::withoutEvents(fn () => Family::query()->create([
                'server_id' => $server->id,
                'owner_id' => $leader ? $viewer->id : $admin->id,
                'slug' => 'zrazkova-simia-'.$key,
                'name' => 'Зразкова сім’я',
                'tag' => 'ZRZ',
                'status' => Family::STATUS_ACTIVE,
                'rank_titles' => Family::DEFAULT_RANKS,
                'permissions' => Family::DEFAULT_PERMISSIONS,
                'members_count' => 1,
            ]));
        }
        // Власник — перед записом учасника: інакше два одночасні запити заблокували б одне одного.
        if ($leader && $family->owner_id !== $viewer->id) {
            $family->forceFill(['owner_id' => $viewer->id])->saveQuietly();
        }
        FamilyMember::withoutEvents(fn () => $family->members()->create([
            'user_id' => $viewer->id,
            'rp_nickname' => 'Zrazok_Viewer',
            'static_id' => (string) random_int(90000000, 99999999),
            'rank' => $leader ? Family::LEADER_RANK : 1,
            'status' => FamilyMember::STATUS_ACTIVE,
            'joined_at' => now()->subDays(30),
        ]));
    }
}
