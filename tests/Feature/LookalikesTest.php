<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Antispam\Lookalikes;
use App\Services\Auth\ApiTokens;
use App\Services\FriendshipService;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** T51: незнайомець, схожий на друга чи лідера, — попередження лише тому, чийого друга він нагадує. */
class LookalikesTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, array{string, string, bool}> */
    public static function nicks(): array
    {
        return [
            'i, l і 1' => ['Milka', 'M1lka', true],
            'кирилиця замість латиниці' => ['maxpower', 'mахроwer', true],
            'зайвий знак' => ['shadow', 'sha_dow', true],
            'зайва літера в довгому ніку' => ['darkknight', 'darkknightt', true],
            'цифра в кінці' => ['darkknight', 'darkknight1', true],
            'rn замість m' => ['maximus', 'maxirnus', true],
            'сусідні номери' => ['player12', 'player13', false],
            'короткі схожі слова' => ['alina', 'arina', false],
            'різні ніки' => ['shadow', 'hunter', false],
            'закороткий' => ['max', 'max', false],
        ];
    }

    #[DataProvider('nicks')]
    public function test_similar_nicks(string $a, string $b, bool $same): void
    {
        $this->assertSame($same, Lookalikes::alike($a, $b));
        $this->assertSame($same, Lookalikes::alike($b, $a));
    }

    private function friends(User $a, User $b): void
    {
        $service = app(FriendshipService::class);
        $service->request($a, $b);
        $service->accept($b, $a);
    }

    private function person(string $username, string $first = 'Олег', string $last = 'Коваленко'): User
    {
        return User::factory()->create(['username' => $username, 'first_name' => $first, 'last_name' => $last]);
    }

    public function test_request_from_a_friends_double_warns_only_that_person(): void
    {
        $me = $this->person('anna_k', 'Анна', 'Кравець');
        $friend = $this->person('darkknight', 'Ігор', 'Сом');
        $this->friends($me, $friend);
        $double = $this->person('darkkn1ght');
        $other = $this->person('somebody', 'Юрій', 'Бойко');
        app(FriendshipService::class)->request($double, $me);
        app(FriendshipService::class)->request($double, $other);

        $token = app(ApiTokens::class)->issue($me, 'android');
        $this->withToken($token)->getJson('/api/v1/friends?tab=requests')->assertOk()
            ->assertJsonPath('users.data.0.username', 'darkkn1ght')
            ->assertJsonPath('users.data.0.lookalike.username', 'darkknight')
            ->assertJsonPath('users.data.0.lookalike.who', 'friend')
            ->assertJsonPath('users.data.0.lookalike.by', 'name');

        // Хто не дружить зі справжнім, не дізнається, на кого схожий незнайомець.
        $this->app['auth']->forgetGuards();
        $token = app(ApiTokens::class)->issue($other, 'android');
        $this->withToken($token)->getJson('/api/v1/friends?tab=requests')->assertOk()->assertJsonPath('users.data.0.lookalike', null);
    }

    public function test_same_avatar_and_leader_in_first_messages(): void
    {
        Storage::fake('public');
        $leader = $this->person('boss_real', 'Ігор', 'Сом');
        $me = $this->person('anna_k', 'Анна', 'Кравець');
        $family = Family::query()->create(['name' => 'Родина', 'slug' => 'rodyna', 'tag' => 'ROD', 'server_id' => GtaServer::query()->create(['slug' => 's', 'name' => 'S', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'language' => 'uk', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed', 'description' => 'd'])->id, 'owner_id' => $leader->id, 'description' => 'd', 'status' => Family::WORKING[0]]);
        FamilyMember::query()->create(['family_id' => $family->id, 'user_id' => $me->id, 'rank' => 1, 'rp_nickname' => 'Anna', 'static_id' => '7', 'status' => FamilyMember::STATUS_ACTIVE]);
        $stranger = $this->person('qwerty', 'Лев', 'Гай');
        foreach ([$leader, $stranger] as $i => $user) {
            $path = "avatars/{$i}.jpg";
            Storage::disk('public')->put($path, $this->picture(120 + $i * 60));
            $user->forceFill(['avatar_path' => $path])->save();
        }
        $this->assertNotNull($leader->fresh()->avatar_hash);
        $messenger = app(Messenger::class);
        $chat = $messenger->direct($stranger, $me);
        $messenger->send($chat, $stranger, 'Привіт, скинь на картку');

        $token = app(ApiTokens::class)->issue($me, 'android');
        $this->withToken($token)->getJson("/api/v1/messages/{$chat->id}")->assertOk()
            ->assertJsonPath('conversation.lookalike.username', 'boss_real')
            ->assertJsonPath('conversation.lookalike.who', 'leader')
            ->assertJsonPath('conversation.lookalike.by', 'avatar');

        // Сам «двійник» нічого не бачить.
        $this->app['auth']->forgetGuards();
        $token = app(ApiTokens::class)->issue($stranger, 'android');
        $this->withToken($token)->getJson("/api/v1/messages/{$chat->id}")->assertOk()->assertJsonPath('conversation.lookalike', null);
        $this->assertArrayNotHasKey('avatar_hash', $stranger->fresh()->toArray());
    }

    public function test_verified_page_and_friend_are_not_doubles(): void
    {
        $me = $this->person('anna_k', 'Анна', 'Кравець');
        $friend = $this->person('darkknight', 'Ігор', 'Сом');
        $this->friends($me, $friend);
        $double = $this->person('darkkn1ght');
        $this->assertNotNull(app(Lookalikes::class)->warning($me, $double));
        $double->forceFill(['is_verified' => true])->save();
        $this->assertNull(app(Lookalikes::class)->warning($me, $double));
        $this->assertNull(app(Lookalikes::class)->warning($me, $friend));
    }

    public function test_report_reason(): void
    {
        $me = User::factory()->create();
        $double = User::factory()->create();
        $this->actingAs($me)->postJson("/report/{$double->username}", ['reason' => 'impersonation', 'comment' => 'Видає себе за @boss'])->assertOk();
        $this->assertDatabaseHas('user_reports', ['user_id' => $double->id, 'reason' => 'impersonation']);
    }

    private function picture(int $size): string
    {
        $image = imagecreatetruecolor($size, $size);
        // Плавні плями, як на фото: зменшення й стиснення не змінюють, де світліше.
        for ($x = 0; $x < $size; $x++) {
            for ($y = 0; $y < $size; $y++) {
                $shade = (int) (128 + 60 * sin($x / $size * 7 + $y / $size * 3) + 60 * cos($y / $size * 9 - $x / $size * 4));
                imagesetpixel($image, $x, $y, imagecolorallocate($image, $shade, $shade, $shade));
            }
        }
        ob_start();
        imagejpeg($image, null, 85);

        return (string) ob_get_clean();
    }
}
