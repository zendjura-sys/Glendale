<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\GtaServer;
use App\Models\Post;
use App\Models\User;
use App\Notifications\Mention;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyService;
use App\Services\FriendshipService;
use App\Services\Messenger;
use App\Services\Notify\DayRecap;
use App\Services\Notify\Recaps;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** «Підсумок дня»: з 19:00 за часом людини, лише справжні події, перемикач, режими й батьківський контроль. */
class DayRecapTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    /** @param array<string, mixed> $day @return list<string> */
    private function kinds(array $day): array
    {
        return array_merge(...array_map(fn (array $s) => array_column($s['rows'], 'kind'), $day['sections']) ?: [[]]);
    }

    private function befriend(User $a, User $b): void
    {
        $friends = app(FriendshipService::class);
        $friends->request($a, $b);
        $friends->accept($b, $a);
    }

    public function test_recap_tells_what_happened_today_and_only_from_evening(): void
    {
        $this->travelTo(Carbon::parse('2026-12-23 18:30', DayRecap::TZ));
        [$me, $friend, $old] = User::factory()->count(3)->create();
        $this->befriend($me, $friend);
        $this->befriend($me, $old);
        Friendship::query()->where('addressee_id', $old->id)->update(['accepted_at' => now()->subDays(3)]);
        $old->forceFill(['birthday' => '2000-12-24', 'first_name' => 'Тарас'])->save();
        Post::factory()->create(['author_id' => $friend->id]);
        $chat = app(Messenger::class)->direct($me, $friend);
        app(Messenger::class)->send($chat, $friend, 'секретний текст');
        DB::table('achievement_unlocks')->insert(['user_id' => $me->id, 'badge' => 'clip_of_week', 'silent' => false, 'unlocked_at' => now()]);

        $this->actingAs($me)->getJson('/day-recap')->assertOk()->assertJsonPath('ready', false)->assertJsonPath('sections', []);

        $this->travelTo(Carbon::parse('2026-12-23 19:05', DayRecap::TZ));
        $day = $this->getJson('/day-recap')->assertOk()->assertJsonPath('ready', true)->assertDontSee('секретний')->json();
        $this->assertEqualsCanonicalizing(['new_friends', 'friend_posts', 'messages', 'unread', 'achievements', 'birthdays'], array_values(array_intersect($this->kinds($day), ['new_friends', 'friend_posts', 'messages', 'unread', 'achievements', 'birthdays', 'streak'])));
        $friends = collect($day['sections'])->firstWhere('key', 'friends')['rows'];
        $this->assertSame(1, $friends[0]['n']);
        $this->assertSame(['Тарас'], collect($day['sections'])->firstWhere('key', 'tomorrow')['rows'][0]['names']);

        $this->get('/day-recap')->assertInertia(fn (Assert $page) => $page->component('recaps/day')->where('day.ready', true));
    }

    public function test_evening_is_counted_in_the_persons_time_zone_and_remembered(): void
    {
        $this->travelTo(Carbon::parse('2026-12-23 19:05', 'America/New_York'));
        [$me, $friend] = User::factory()->count(2)->create();
        $this->befriend($me, $friend);

        // За Києвом уже 2:05 наступного дня, у Нью-Йорку вечір.
        $this->actingAs($me)->getJson('/day-recap')->assertJsonPath('ready', false);
        $this->getJson('/day-recap?tz=America/New_York')->assertJsonPath('ready', true)->assertJsonPath('date', '2026-12-23');
        $this->assertSame('America/New_York', $me->fresh()->pref('tz'));
        $this->getJson('/day-recap?tz=Nowhere/Town')->assertOk()->assertJsonPath('tz', 'America/New_York');
    }

    public function test_app_sends_only_the_clock_offset(): void
    {
        $this->travelTo(Carbon::parse('2026-12-23 19:05', 'America/New_York'));
        $me = User::factory()->create();
        $this->actingAs($me);

        // Невідомий пояс: перший зі зсувом пристрою, і день рахується за ним.
        $tz = $this->getJson('/day-recap?offset=-300')->assertOk()->assertJsonPath('date', '2026-12-23')->json('tz');
        $this->assertSame(-300, now($tz)->utcOffset());
        // Київський зсув — Київ; відомий точний пояс із тим самим зсувом не губиться.
        $this->getJson('/day-recap?offset=120')->assertJsonPath('tz', DayRecap::TZ);
        $this->getJson('/day-recap?tz=Europe/Helsinki')->assertJsonPath('tz', 'Europe/Helsinki');
        $this->getJson('/day-recap?offset=120')->assertJsonPath('tz', 'Europe/Helsinki');
        $this->getJson('/day-recap?offset=9999')->assertStatus(422);
    }

    public function test_quiet_day_shows_nothing(): void
    {
        $this->travelTo(Carbon::parse('2026-12-23 20:00', DayRecap::TZ));
        $me = User::factory()->create(['streak_days' => 9, 'streak_best' => 9, 'streak_on' => '2026-12-23']);
        // Серія є щодня: сама вона не привід.
        $this->actingAs($me)->getJson('/day-recap')->assertOk()->assertJsonPath('ready', false)->assertJsonPath('sections', []);
    }

    public function test_person_can_hide_for_today_or_turn_off_and_plugin_closes_it(): void
    {
        $this->travelTo(Carbon::parse('2026-12-23 20:00', DayRecap::TZ));
        [$me, $friend] = User::factory()->count(2)->create();
        $this->befriend($me, $friend);

        $this->actingAs($me)->postJson('/day-recap/hide')->assertOk();
        $this->getJson('/day-recap')->assertJsonPath('hidden', true)->assertJsonPath('ready', true);

        $this->patchJson('/settings/notify-smart', ['day_recap' => false])->assertOk()->assertJsonPath('day_recap', false);
        $this->getJson('/day-recap')->assertJsonPath('enabled', false)->assertJsonPath('ready', false);

        app(Plugins::class)->set('day_recap', false);
        $this->getJson('/day-recap')->assertNotFound();
        $this->postJson('/day-recap/hide')->assertNotFound();
        auth()->logout();
        $this->getJson('/day-recap')->assertUnauthorized();
    }

    public function test_closed_modules_and_parental_rest_are_respected(): void
    {
        $this->travelTo(Carbon::parse('2026-12-23 20:00', DayRecap::TZ));
        [$me, $friend, $parent] = User::factory()->count(3)->create();
        $this->befriend($me, $friend);
        app(Messenger::class)->send(app(Messenger::class)->direct($me, $friend), $friend, 'привіт');
        app(ModuleManager::class)->set('messages', false);
        $this->assertNotContains('messages', $this->kinds(app(DayRecap::class)->for($me)));

        DB::table('parent_links')->insert(['parent_id' => $parent->id, 'teen_id' => $me->id, 'status' => 'active',
            'rules' => json_encode(['night_from' => '19:30', 'night_to' => '07:00', 'friends_of_friends' => true]), 'created_at' => now(), 'updated_at' => now()]);
        $this->assertFalse(app(DayRecap::class)->for($me)['ready']);
        $this->actingAs($me)->getJson('/day-recap')->assertStatus(423);
    }

    public function test_family_news_counts_only_my_family(): void
    {
        $this->travelTo(Carbon::parse('2026-12-23 20:00', DayRecap::TZ));
        [$me, $other] = User::factory()->count(2)->create();
        $server = GtaServer::query()->create(['slug' => 'quant', 'name' => 'Quant', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $create = fn (User $u, string $name, string $tag) => app(FamilyService::class)->create($u, ['server_id' => $server->id, 'name' => $name, 'tag' => $tag, 'rp_nickname' => 'Nick_'.$tag, 'static_id' => (string) $u->id]);
        $mine = $create($me, 'Мої', 'MY');
        $create($other, 'Чужі', 'NOT');
        $mine->members()->create(['user_id' => $other->id, 'rp_nickname' => 'New_One', 'static_id' => '99', 'rank' => 1, 'status' => 'active', 'joined_at' => now()]);

        $groups = collect(app(DayRecap::class)->for($me)['sections'])->firstWhere('key', 'groups')['rows'];
        $this->assertCount(1, $groups);
        $this->assertSame(['group_members', 1, 'Мої'], [$groups[0]['kind'], $groups[0]['n'], $groups[0]['name']]);
    }

    public function test_evening_digest_leads_to_the_recap(): void
    {
        $this->travelTo(Carbon::parse('2026-12-23 19:07', DayRecap::TZ));
        [$me, $other] = User::factory()->count(2)->create();
        $me->mergePref(['notify_digest' => true]);
        $me->notify(new Mention($other, '/feed', 'раз'));
        $this->assertSame(1, app(Recaps::class)->digest());
        $this->assertSame('/day-recap', $me->notifications()->where('data->kind', 'daily_digest')->first()->data['url']);
    }

    public function test_app_reaches_recap_through_bridge(): void
    {
        $token = app(ApiTokens::class)->issue(User::factory()->create(), 'android');
        $this->withToken($token)->getJson('/api/v1/site/day-recap?tz=Europe/Kyiv')->assertOk()->assertJsonStructure(['enabled', 'ready', 'hidden', 'sections']);
        $this->withToken($token)->postJson('/api/v1/site/day-recap/hide')->assertOk();
    }
}
