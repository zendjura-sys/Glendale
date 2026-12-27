<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyAsset;
use App\Models\FamilyCharterVersion;
use App\Models\FamilyEvent;
use App\Models\FamilyEventAttendance;
use App\Models\FamilyMember;
use App\Models\FamilyPoll;
use App\Models\FamilyShift;
use App\Models\FamilyShiftPartner;
use App\Models\FamilyWikiPage;
use App\Models\GtaServer;
use App\Models\User;
use App\Notifications\EventReminder;
use App\Notifications\FamilyActivity;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyAudit;
use App\Services\Families\FamilyBank;
use App\Services\Families\FamilyGate;
use App\Services\Families\FamilyService;
use App\Services\Families\FamilyTemplates;
use App\Services\Families\WeeklyGoals;
use App\Services\Notify\NotifyActions;
use App\Services\Servers\ServerOAuth;
use App\Services\Shifts\ShiftReminders;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Група «Сім’ї» (грудень 2026): статут з історією, голосування, майно, обмін змінами, наставники… */
class FamilyGroupFourTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Family $family;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $server = GtaServer::query()->create(['slug' => 'g4-rp', 'name' => 'G4 RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->owner = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->owner, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Vito_Corleone', 'static_id' => '7']);
    }

    private function mate(int $rank = 1, string $nick = 'Rocco_Lampone'): FamilyMember
    {
        $user = User::factory()->create();

        return FamilyMember::query()->create(['family_id' => $this->family->id, 'user_id' => $user->id, 'rp_nickname' => $nick, 'static_id' => (string) random_int(100, 99999), 'rank' => $rank, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
    }

    private function token(User $user): string
    {
        return app(ApiTokens::class)->issue($user, 'android');
    }

    public function test_charter_keeps_versions_and_restores_one(): void
    {
        $slug = $this->family->slug;
        $put = fn (string $text) => $this->actingAs($this->owner)->put("/f/{$slug}/settings/charter", ['text' => $text, 'quiz' => [], 'pass' => 80])->assertRedirect();
        $put("1. Повага.\n2. Звіти щодня.");
        $put("1. Повага.\n2. Звіти щодня до 23:00.");
        // Той самий текст ще раз — нової версії немає.
        $put("1. Повага.\n2. Звіти щодня до 23:00.");
        $this->assertSame(2, FamilyCharterVersion::query()->where('family_id', $this->family->id)->count());

        $first = FamilyCharterVersion::query()->where('family_id', $this->family->id)->orderBy('id')->firstOrFail();
        $this->actingAs($this->owner)->get("/f/{$slug}/charter?version={$first->id}")->assertOk()
            ->assertInertia(fn ($page) => $page->where('version.text', "1. Повага.\n2. Звіти щодня.")->has('versions', 2)->where('versions.0.current', true));

        // Рядовий не бачить історії й не може відкотити.
        $mate = $this->mate();
        $this->actingAs($mate->user)->get("/f/{$slug}/charter")->assertInertia(fn ($page) => $page->has('versions', 0));
        $this->actingAs($mate->user)->post("/f/{$slug}/settings/charter/versions/{$first->id}/restore")->assertForbidden();

        // Відкат з застосунку через міст — стає новою версією, у журналі.
        $this->withToken($this->token($this->owner))->postJson("/api/v1/site/f/{$slug}/settings/charter/versions/{$first->id}/restore")->assertSuccessful();
        $this->assertSame("1. Повага.\n2. Звіти щодня.", $this->family->fresh()->settings['charter']);
        $this->assertSame(3, FamilyCharterVersion::query()->where('family_id', $this->family->id)->count());
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => 'CHARTER_RESTORE']);
    }

    public function test_family_poll_with_quorum_secret_votes_and_result_in_chat(): void
    {
        $slug = $this->family->slug;
        $a = $this->mate(1, 'Rocco_Lampone');
        $b = $this->mate(1, 'Luca_Brasi');
        $c = $this->mate(1, 'Peter_Clemenza');

        // Рядовий не створює голосувань.
        $this->actingAs($a->user)->post("/f/{$slug}/polls", ['kind' => 'decision', 'question' => 'x', 'options' => ['a', 'b'], 'quorum' => 50, 'min_rank' => 1, 'hours' => 24])->assertForbidden();

        $this->actingAs($this->owner)->post("/f/{$slug}/polls", ['kind' => 'decision', 'question' => 'Купуємо автосалон?', 'options' => ['Так', 'Ні', ''], 'secret' => true, 'quorum' => 50, 'min_rank' => 1, 'hours' => 24])->assertRedirect();
        $poll = FamilyPoll::query()->firstOrFail();
        $this->assertCount(2, $poll->options);

        $this->actingAs($a->user)->post("/f/{$slug}/polls/{$poll->id}/vote", ['option' => 0])->assertRedirect();
        // Голос можна змінити — але рахується один.
        $this->actingAs($a->user)->post("/f/{$slug}/polls/{$poll->id}/vote", ['option' => 1])->assertRedirect();
        $this->actingAs($a->user)->post("/f/{$slug}/polls/{$poll->id}/vote", ['option' => 0])->assertRedirect();
        $this->withToken($this->token($b->user))->postJson("/api/v1/site/f/{$slug}/polls/{$poll->id}/vote", ['option' => 0])->assertSuccessful();

        // Таємне й відкрите: підсумків по варіантах немає, хто голосував — не видно.
        $this->actingAs($c->user)->get("/f/{$slug}/polls")->assertOk()->assertInertia(fn ($page) => $page
            ->where('polls.0.voted', 2)->where('polls.0.options.0.count', null)->where('polls.0.options.0.voters', []));

        $this->actingAs($this->owner)->post("/f/{$slug}/polls/{$poll->id}/close")->assertRedirect();
        $poll->refresh();
        $this->assertSame(['counts' => [2, 0], 'voted' => 2, 'eligible' => 4, 'quorum_met' => true, 'winner' => 0], $poll->result);
        $this->actingAs($c->user)->post("/f/{$slug}/polls/{$poll->id}/vote", ['option' => 1])->assertSessionHasErrors('option');
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => 'POLL_CLOSE']);

        // Вибори без кворуму: 1 з 4 при кворумі 50% — рішення не прийнято.
        $this->withToken($this->token($this->owner))->postJson("/api/v1/site/f/{$slug}/polls", ['kind' => 'election', 'question' => 'Новий заступник', 'candidates' => [$a->id, $b->id], 'quorum' => 50, 'min_rank' => 1, 'hours' => 1])->assertSuccessful();
        $election = FamilyPoll::query()->where('kind', 'election')->firstOrFail();
        $this->actingAs($c->user)->post("/f/{$slug}/polls/{$election->id}/vote", ['option' => 1])->assertRedirect();
        $this->travel(2)->hours();
        $this->actingAs($c->user)->get("/f/{$slug}/polls")->assertOk();
        $election->refresh();
        $this->assertNotNull($election->closed_at);
        $this->assertFalse($election->result['quorum_met']);
        $this->assertNull($election->result['winner']);
    }

    public function test_overview_gives_hero_stats_and_section_pulse_to_site_and_app(): void
    {
        $slug = $this->family->slug;
        $rocco = $this->mate(1, 'Rocco_Lampone');

        $this->actingAs($this->owner)->get("/f/{$slug}")->assertOk()->assertInertia(fn ($page) => $page
            ->has('hero.days', 7)->where('hero.week_reports', 0)->where('hero.active', 0)
            ->where('pulse.polls', 0)->where('pulse.event', null)->where('pulse.alliances', 0));

        // Застосунок отримує ті самі цифри через міст — для обкладинки й карток розділів.
        $this->withToken($this->token($rocco->user))->getJson("/api/v1/site/f/{$slug}")->assertOk()
            ->assertJsonCount(7, 'hero.days')->assertJsonPath('pulse.warns', 0)->assertJsonPath('pulse.wiki', 0);
        // Інші розділи теж несуть «пульс» для вікна «Розділи».
        $this->withToken($this->token($rocco->user))->getJson("/api/v1/site/f/{$slug}/members")->assertOk()
            ->assertJsonStructure(['pulse' => ['event', 'shift', 'swaps', 'low_stock', 'polls', 'charter']]);
    }

    public function test_members_count_follows_active_memberships_whatever_path_changes_them(): void
    {
        $before = (int) $this->family->fresh()?->members_count;
        $rocco = $this->mate(1, 'Rocco_Lampone');
        $this->assertSame($before + 1, $this->family->fresh()?->members_count);

        // Вийшов не через сервіс (адмінка, імпорт) — лічильник усе одно в ладу.
        $rocco->update(['status' => FamilyMember::STATUS_LEFT]);
        $this->assertSame($before, $this->family->fresh()?->members_count);
    }

    public function test_family_assets_exist_only_on_connected_server_and_sync_from_it(): void
    {
        $slug = $this->family->slug;
        $rocco = $this->mate(1, 'Rocco_Lampone');
        $tom = $this->mate(1, 'Tom_Hagen');

        // Сервер не підключено — розділу немає ні на сайті, ні в мосту, ні в шапці сім’ї.
        $this->actingAs($this->owner)->get("/f/{$slug}/assets")->assertNotFound();
        $this->actingAs($this->owner)->post("/f/{$slug}/assets", ['kind' => 'car', 'name' => 'Elegy', 'condition' => 'good'])->assertNotFound();
        $this->withToken($this->token($rocco->user))->getJson("/api/v1/site/f/{$slug}/assets")->assertNotFound();
        $this->actingAs($this->owner)->get("/f/{$slug}")->assertInertia(fn ($page) => $page->where('family.assets_enabled', false));

        // Власник сервера створює застосунок «Увійти через GameCon» — сервер підключено.
        $server = GtaServer::query()->findOrFail($this->family->server_id);
        [$client, $secret] = app(ServerOAuth::class)->createClient($server, $this->owner, 'G4 RP', ['https://g4.example/cb']);

        // Сервер передає майно: сім’ю впізнаємо за тегом, людей — за user_id; чужа сім’я ігнорується.
        $this->withBasicAuth($client->client_id, $secret)->postJson('/api/oauth/server/assets', [
            'assets' => [
                ['id' => 'veh-1', 'family' => 'crl', 'kind' => 'car', 'name' => 'Elegy Retro', 'details' => 'GC 1842', 'owner_user_id' => $rocco->user_id],
                ['id' => 'house-1', 'family' => 'CRL', 'kind' => 'house', 'name' => 'Vinewood 7'],
                ['id' => 'veh-x', 'family' => 'NOPE', 'kind' => 'car', 'name' => 'Чуже'],
            ],
        ])->assertOk()->assertJson(['created' => 2, 'ignored' => 1]);
        $this->withBasicAuth($client->client_id, 'wrong')->postJson('/api/oauth/server/assets', ['assets' => []])->assertStatus(401);

        $car = FamilyAsset::query()->where('external_id', 'veh-1')->firstOrFail();
        $house = FamilyAsset::query()->where('external_id', 'house-1')->firstOrFail();
        $this->assertSame($rocco->id, $car->owner_member_id);
        $this->actingAs($this->owner)->get("/f/{$slug}/assets")->assertOk()
            ->assertInertia(fn ($page) => $page->component('families/assets')->where('family.assets_enabled', true)->has('assets', 2)->where('assets.0.from_server', true));

        // Закріплену машину Том не бере, Роко — бере; вдруге взяти не можна.
        $this->actingAs($tom->user)->post("/f/{$slug}/assets/{$car->id}/take")->assertSessionHasErrors('asset');
        $this->actingAs($rocco->user)->post("/f/{$slug}/assets/{$car->id}/take")->assertRedirect();
        $this->assertSame($rocco->id, $car->fresh()?->holder_member_id);
        // Міст застосунку: Том бере вільний будинок.
        $this->withToken($this->token($tom->user))->postJson("/api/v1/site/f/{$slug}/assets/{$house->id}/take")->assertSuccessful();
        $this->withToken($this->token($tom->user))->postJson("/api/v1/site/f/{$slug}/assets/{$house->id}/take")->assertStatus(422);
        $this->assertSame($tom->id, $house->fresh()?->holder_member_id);
        // Чуже повертати не можна, своє — можна.
        $this->actingAs($tom->user)->post("/f/{$slug}/assets/{$car->id}/return")->assertForbidden();
        $this->actingAs($rocco->user)->post("/f/{$slug}/assets/{$car->id}/return")->assertRedirect();
        $this->assertNull($car->fresh()?->holder_member_id);

        // Живий блок у лобі: майно, яке в людини зараз.
        $this->actingAs($tom->user)->getJson('/me/now')->assertOk()->assertJsonPath('assets.0.name', 'Vinewood 7');

        // Керівництво: назву майна з сервера не міняє й не списує, але закріплює за людиною (в журналі).
        $this->actingAs($this->owner)->patch("/f/{$slug}/assets/{$car->id}", ['kind' => 'house', 'name' => 'Інше', 'condition' => 'worn', 'owner_member_id' => $tom->id])->assertRedirect();
        $car->refresh();
        $this->assertSame(['Elegy Retro', 'car', 'worn', $tom->id], [$car->name, $car->kind, $car->condition, $car->owner_member_id]);
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => 'ASSET_ASSIGN']);
        $this->actingAs($this->owner)->delete("/f/{$slug}/assets/{$car->id}")->assertSessionHasErrors('asset');
        // Рядовий не додає майно; керівництво додає своє вручну й списує його.
        $this->actingAs($rocco->user)->post("/f/{$slug}/assets", ['kind' => 'business', 'name' => 'Бар', 'condition' => 'good'])->assertForbidden();
        $this->actingAs($this->owner)->post("/f/{$slug}/assets", ['kind' => 'business', 'name' => 'Бар', 'condition' => 'good'])->assertRedirect();
        $bar = FamilyAsset::query()->where('name', 'Бар')->firstOrFail();
        $this->actingAs($this->owner)->delete("/f/{$slug}/assets/{$bar->id}")->assertRedirect();
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => 'ASSET_DELETE']);

        // Сервер оновлює утримувача й списує будинок.
        $this->withBasicAuth($client->client_id, $secret)->postJson('/api/oauth/server/assets', [
            'assets' => [['id' => 'veh-1', 'family' => 'CRL', 'kind' => 'car', 'name' => 'Elegy Retro', 'holder_user_id' => $tom->user_id]],
            'removed' => [['id' => 'house-1', 'family' => 'CRL']],
        ])->assertOk()->assertJson(['updated' => 1, 'removed' => 1]);
        $this->assertSame($tom->id, $car->fresh()?->holder_member_id);
        $this->assertNull(FamilyAsset::query()->find($house->id));

        // Застосунок вимкнено — розділ знову зникає.
        app(ServerOAuth::class)->revoke($client);
        $this->actingAs($this->owner)->get("/f/{$slug}/assets")->assertNotFound();
    }

    public function test_shift_swap_needs_leader_and_shifts_remind_twice_then_summarize(): void
    {
        // Сторінка показує поточний тиждень: у неділю ввечері зміна «за 5 годин» була б уже на наступному.
        $this->travelTo(now()->startOfWeek()->addDays(2)->setTime(9, 0));
        Notification::fake();
        $slug = $this->family->slug;
        $rocco = $this->mate(1, 'Rocco_Lampone');
        $tom = $this->mate(1, 'Tom_Hagen');
        $luca = $this->mate(1, 'Luca_Brasi');
        $shift = FamilyShift::query()->create(['family_id' => $this->family->id, 'title' => 'Нічна варта', 'starts_at' => now()->addHours(5), 'ends_at' => now()->addHours(7), 'member_id' => $rocco->id]);

        // Підмінити можна лише коли бригадир шукає заміну; шукає лише бригадир.
        $this->actingAs($tom->user)->post("/f/{$slug}/shifts/{$shift->id}/swap/offer")->assertStatus(422);
        $this->actingAs($tom->user)->post("/f/{$slug}/shifts/{$shift->id}/swap")->assertForbidden();
        $this->actingAs($rocco->user)->post("/f/{$slug}/shifts/{$shift->id}/swap", ['note' => 'Іспит зранку'])->assertRedirect();
        $this->assertNotNull($shift->fresh()?->swap_requested_at);
        // Сім’я отримує сповіщення з кнопкою «Підмінити» (шторка й годинник).
        Notification::assertSentTo($tom->user, FamilyActivity::class, function (FamilyActivity $n) use ($tom, $shift, $slug) {
            $actions = NotifyActions::for($n->toArray($tom->user));

            return $n->kind === 'shift_swap' && ($actions[0]['path'] ?? null) === "/f/{$slug}/shifts/{$shift->id}/swap/offer";
        });
        Notification::assertNotSentTo($rocco->user, FamilyActivity::class, fn (FamilyActivity $n) => $n->kind === 'shift_swap');
        $this->actingAs($tom->user)->get("/f/{$slug}/shifts")->assertInertia(fn ($page) => $page
            ->where('shifts.0.swap.note', 'Іспит зранку')->where('shifts.0.swap.can_offer', true)->where('shifts.0.swap.can_decide', false));
        // Лобі: зміна, де шукають заміну, — окремий живий блок.
        $this->actingAs($tom->user)->getJson('/me/now')->assertJsonPath('shifts.0.swap', true);

        // Том зголошується через міст застосунку; Лука вже не може — перший чекає рішення.
        $this->withToken($this->token($tom->user))->postJson("/api/v1/site/f/{$slug}/shifts/{$shift->id}/swap/offer")->assertSuccessful();
        $this->actingAs($luca->user)->post("/f/{$slug}/shifts/{$shift->id}/swap/offer")->assertStatus(422);
        // Рядовий не підтверджує; лідер — підтверджує, зміна переходить до Тома.
        $this->actingAs($tom->user)->post("/f/{$slug}/shifts/{$shift->id}/swap/decide", ['accept' => true])->assertForbidden();
        $this->actingAs($this->owner)->post("/f/{$slug}/shifts/{$shift->id}/swap/decide", ['accept' => true])->assertRedirect();
        $shift->refresh();
        $this->assertSame([$tom->id, null, null], [$shift->member_id, $shift->swap_requested_at, $shift->swap_member_id]);
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => 'SHIFT_SWAP_APPROVE']);

        // Нагадування: за годину і ще раз за 10 хвилин — бригадиру й схваленому напарнику.
        FamilyShiftPartner::query()->create(['shift_id' => $shift->id, 'member_id' => $luca->id, 'status' => FamilyShiftPartner::APPROVED, 'approved_at' => now()]);
        $shift->forceFill(['starts_at' => now()->addMinutes(40), 'ends_at' => now()->addMinutes(100)])->save();
        $reminders = app(ShiftReminders::class);
        $this->assertSame(2, $reminders->remind());
        $this->assertSame(0, $reminders->remind());
        $shift->forceFill(['starts_at' => now()->addMinutes(8)])->save();
        $this->assertSame(2, $reminders->remind());
        Notification::assertSentTo($luca->user, EventReminder::class, fn (EventReminder $n) => str_contains($n->text, 'за 10 хв'));

        // Після зміни бригадир отримує підсумок — один раз.
        $shift->forceFill(['starts_at' => now()->subHours(2), 'ends_at' => now()->subMinute()])->save();
        $this->assertSame(1, $reminders->summarize());
        $this->assertSame(0, $reminders->summarize());
        Notification::assertSentTo($tom->user, EventReminder::class, fn (EventReminder $n) => str_contains($n->text, 'завершилась') && str_contains($n->text, 'Luca_Brasi'));
    }

    public function test_newbie_gets_mentor_xp_autorank_and_mentor_badge(): void
    {
        Notification::fake();
        $slug = $this->family->slug;
        $mentor = $this->mate(5, 'Peter_Clemenza');
        $newbie = $this->mate(1, 'Tom_Hagen');
        $newbie->update(['joined_at' => now()->subDays(10)]);

        // Наставника призначає офіцер; рядовий не може.
        $this->actingAs($newbie->user)->post("/f/{$slug}/members/{$newbie->id}/mentor", ['mentor_id' => $mentor->id])->assertForbidden();
        $this->withToken($this->token($this->owner))->postJson("/api/v1/site/f/{$slug}/members/{$newbie->id}/mentor", ['mentor_id' => $mentor->id])->assertSuccessful();
        $this->assertSame($mentor->id, $newbie->fresh()->mentor_id);
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => 'MENTOR_ASSIGN']);
        // Новачок не може бути наставником.
        $other = $this->mate(1, 'Luca_Brasi');
        $this->actingAs($this->owner)->post("/f/{$slug}/members/{$other->id}/mentor", ['mentor_id' => $newbie->id])->assertSessionHasErrors('mentor_id');

        // XP видно на огляді новачка: 10 днів × 2.
        $this->app->forgetInstance(FamilyGate::class);
        $this->actingAs($newbie->user)->get("/f/{$slug}")->assertInertia(fn ($page) => $page->where('newbie.xp', 20)->where('newbie.mentor.id', $mentor->id)->where('newbie.auto', false));

        // Авторанг вимкнено — ніхто не підвищується.
        $this->artisan('families:tick')->assertSuccessful();
        $this->assertSame(1, $newbie->fresh()->rank);

        // Лідер вмикає: 20 XP і 7 днів → ранг 3. Старий клієнт без «newbies» налаштувань не ламається.
        $settings = $this->family->resolvedSettings();
        unset($settings['newbies']);
        $this->actingAs($this->owner)->put("/f/{$slug}/settings", $settings)->assertSessionHasNoErrors();
        $this->actingAs($this->owner)->put("/f/{$slug}/settings", [...$settings, 'newbies' => ['enabled' => true, 'xp' => 20, 'days' => 7, 'to_rank' => 3]])->assertSessionHasNoErrors();
        $this->artisan('families:tick')->assertSuccessful();

        $newbie->refresh();
        $this->assertSame(3, $newbie->rank);
        $this->assertNotNull($newbie->graduated_at);
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => 'NEWBIE_PROMOTE']);
        // Свіжий новачок (0 днів) не підвищується.
        $this->assertSame(1, $other->fresh()->rank);

        // Бейдж наставника — у складі: один випускник.
        $this->actingAs($this->owner)->get("/f/{$slug}/members")->assertInertia(fn ($page) => $page
            ->where('members', fn ($list) => collect($list)->firstWhere('id', $mentor->id)['mentees'] === 1
                && collect($list)->firstWhere('id', $other->id)['newbie']['need_xp'] === 20
                && collect($list)->firstWhere('id', $newbie->id)['newbie'] === null));
    }

    public function test_bank_chart_by_weeks_and_csv_export(): void
    {
        $slug = $this->family->slug;
        $mate = $this->mate();
        $leader = FamilyMember::query()->where('family_id', $this->family->id)->where('user_id', $this->owner->id)->firstOrFail();
        app(FamilyBank::class)->post($this->family, $mate, 'manual_credit', 150000, 0, $leader, 'Премія');
        app(FamilyBank::class)->post($this->family, $mate, 'manual_debit', -50000, 0, $leader, 'Штраф за запізнення');

        $this->actingAs($mate->user)->get("/f/{$slug}/bank")->assertInertia(fn ($page) => $page
            ->has('chart', 8)
            ->where('chart.7.in', 150000)
            ->where('chart.7.out', 50000)
            ->where('chart.7.after', 100000));

        $csv = $this->actingAs($mate->user)->get("/f/{$slug}/bank/export")->assertOk()->streamedContent();
        $this->assertStringStartsWith("\u{FEFF}Дата;Учасник;Операція", $csv);
        $this->assertStringContainsString('1500.00', $csv);
        $this->assertStringContainsString('Штраф за запізнення', $csv);

        // Журнал усієї сім’ї — лише скарбнику, і це пишеться в журнал дій.
        $this->actingAs($mate->user)->get("/f/{$slug}/bank/export?scope=family")->assertForbidden();
        $this->withToken($this->token($this->owner))->get("/api/v1/site/f/{$slug}/bank/export?scope=family")->assertOk();
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => 'BANK_EXPORT']);
    }

    public function test_audit_filters_by_person_as_actor_or_target(): void
    {
        $slug = $this->family->slug;
        $mate = $this->mate();
        $other = $this->mate(1, 'Tom_Hagen');
        $leader = FamilyMember::query()->where('family_id', $this->family->id)->where('user_id', $this->owner->id)->firstOrFail();
        $audit = app(FamilyAudit::class);
        $audit->log($this->family, 'RANK_UPDATE', $leader, $mate);
        $audit->log($this->family, 'BANK_EXPORT', $mate);
        $audit->log($this->family, 'RANK_UPDATE', $leader, $other);

        $this->actingAs($this->owner)->get("/f/{$slug}/audit?member={$mate->id}")->assertInertia(fn ($page) => $page
            ->where('member', $mate->id)
            ->has('logs.data', 2)
            ->has('people'));
    }

    public function test_report_templates_save_replace_and_delete(): void
    {
        $slug = $this->family->slug;
        $mate = $this->mate();
        $token = $this->token($mate->user);

        $this->actingAs($mate->user)->post("/f/{$slug}/reports/templates", ['name' => 'Контракти', 'type' => 'contract', 'tier' => 'medium', 'count' => 3])->assertRedirect();
        $this->actingAs($mate->user)->post("/f/{$slug}/reports/templates", ['name' => 'контракти', 'type' => 'contract', 'tier' => 'heavy', 'count' => 2])->assertRedirect();
        $this->withToken($token)->postJson("/api/v1/site/f/{$slug}/reports/templates", ['name' => 'Капт', 'type' => 'bizwar', 'wins' => 2])->assertSuccessful();

        $this->actingAs($mate->user)->get("/f/{$slug}/reports")->assertInertia(fn ($page) => $page
            ->has('config.templates', 2)
            ->where('config.templates.0.tier', 'heavy')
            ->where('config.templates.1.wins', 2));

        $this->withToken($token)->deleteJson("/api/v1/site/f/{$slug}/reports/templates/0")->assertSuccessful();
        $this->assertSame('Капт', $mate->fresh()->report_templates[0]['name']);
        $this->actingAs($mate->user)->delete("/f/{$slug}/reports/templates/5")->assertNotFound();
    }

    public function test_weekly_goals_show_my_share_and_top_contributors(): void
    {
        $slug = $this->family->slug;
        $mate = $this->mate();
        $other = $this->mate(1, 'Tom_Hagen');
        app(WeeklyGoals::class)->save($this->family, [['type' => 'events', 'target' => 3]]);
        foreach ([[$mate, $other], [$mate]] as $i => $who) {
            $event = FamilyEvent::query()->create(['family_id' => $this->family->id, 'title' => 'Подія '.$i, 'starts_at' => now()->startOfWeek()->addHours(12 + $i), 'status' => FamilyEvent::STATUS_DONE]);
            foreach ($who as $m) {
                FamilyEventAttendance::query()->create(['event_id' => $event->id, 'member_id' => $m->id, 'status' => FamilyEventAttendance::STATUS_ATTENDED]);
            }
        }

        $this->actingAs($other->user)->get("/f/{$slug}")->assertInertia(fn ($page) => $page
            ->where('goals.0.progress', 2)
            ->where('goals.0.mine', 1)
            ->where('goals.0.top.0.value', 2)
            ->where('goals.0.top.0.name', $mate->displayName())
            ->has('goals.0.top', 2));
    }

    public function test_leader_downloads_backup_without_secrets(): void
    {
        $slug = $this->family->slug;
        $mate = $this->mate();
        $this->family->forceFill(['webhooks' => ['discord' => 'https://discord.com/api/webhooks/secret']])->save();

        $this->actingAs($mate->user)->get("/f/{$slug}/settings/backup")->assertForbidden();
        $json = $this->actingAs($this->owner)->get("/f/{$slug}/settings/backup")->assertOk()->streamedContent();
        $data = json_decode($json, true);
        $this->assertSame(1, $data['gamecon_backup']);
        $this->assertSame('CRL', $data['family']['tag']);
        $this->assertCount(2, $data['members']);
        $this->assertStringNotContainsString('webhooks/secret', $json);
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => 'BACKUP_EXPORT']);
    }

    public function test_leader_restores_settings_and_missing_pages_from_backup(): void
    {
        $slug = $this->family->slug;
        $mate = $this->mate();
        FamilyWikiPage::query()->create(['family_id' => $this->family->id, 'slug' => 'pravyla', 'title' => 'Правила', 'body' => 'Текст', 'position' => 1]);
        $json = $this->actingAs($this->owner)->get("/f/{$slug}/settings/backup")->assertOk()->streamedContent();
        $titles = (array) $this->family->fresh()->rank_titles;

        // Після копії: сторінку вікі прибрали, ранг перейменували, баланс змінився.
        FamilyWikiPage::query()->where('family_id', $this->family->id)->delete();
        $broken = $titles;
        $first = array_key_first($broken);
        $broken[$first] = 'Зламано';
        $this->family->forceFill(['rank_titles' => $broken])->save();
        $mate->forceFill(['balance' => 777])->save();

        $file = UploadedFile::fake()->createWithContent('backup.json', $json);
        $this->actingAs($mate->user)->post("/f/{$slug}/settings/backup", ['backup' => $file])->assertForbidden();
        $bad = UploadedFile::fake()->createWithContent('backup.json', '{"x":1}');
        $this->actingAs($this->owner)->post("/f/{$slug}/settings/backup", ['backup' => $bad])->assertSessionHasErrors('backup');

        $file = UploadedFile::fake()->createWithContent('backup.json', $json);
        $this->actingAs($this->owner)->post("/f/{$slug}/settings/backup", ['backup' => $file])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertSame($titles[$first], $this->family->fresh()->rank_titles[$first]);
        $this->assertDatabaseHas('family_wiki_pages', ['family_id' => $this->family->id, 'slug' => 'pravyla']);
        $this->assertSame(777, (int) $mate->fresh()->balance);
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $this->family->id, 'action' => 'BACKUP_RESTORE']);

        // Повторне відновлення нічого не дублює.
        $file = UploadedFile::fake()->createWithContent('backup.json', $json);
        $this->actingAs($this->owner)->post("/f/{$slug}/settings/backup", ['backup' => $file])->assertRedirect();
        $this->assertSame(1, FamilyWikiPage::query()->where('family_id', $this->family->id)->count());
    }

    public function test_leader_applies_builtin_and_server_templates(): void
    {
        $slug = $this->family->slug;
        $mate = $this->mate();
        $this->actingAs($mate->user)->post("/f/{$slug}/settings/template", ['key' => 'crime'])->assertForbidden();
        $this->actingAs($this->owner)->post("/f/{$slug}/settings/template", ['key' => 'crime'])->assertRedirect();
        $family = $this->family->fresh();
        $this->assertSame('Дон', $family->rankTitle(10));
        $this->assertSame(700, (int) $family->setting('rates.bizwar_win'));
        $this->assertSame(48 / 2, (int) $family->setting('reports.deadline_hours'));
        $this->assertStringContainsString('Слово сім’ї', (string) $family->settings['charter']);
        $this->assertDatabaseHas('family_audit_logs', ['family_id' => $family->id, 'action' => 'TEMPLATE_APPLY']);

        // Інша сім’я того самого сервера бачить шаблон, лише коли лідер поділився.
        $other = app(FamilyService::class)->create($otherOwner = User::factory()->create(), ['server_id' => $family->server_id, 'name' => 'Tattaglia', 'tag' => 'TAT', 'rp_nickname' => 'Philip_Tattaglia', 'static_id' => '99']);
        $family->forceFill(['status' => Family::STATUS_VERIFIED])->save();
        $keys = fn () => array_column(app(FamilyTemplates::class)->list($other->fresh()), 'key');
        $this->assertNotContains("family:{$family->id}", $keys());
        $this->actingAs($this->owner)->post("/f/{$slug}/settings/template/share", ['share' => true])->assertRedirect();
        $this->assertContains("family:{$family->id}", $keys());
        $this->actingAs($otherOwner)->post("/f/{$other->slug}/settings/template", ['key' => "family:{$family->id}"])->assertRedirect();
        $this->assertSame('Дон', $other->fresh()->rankTitle(10));
        $this->actingAs($otherOwner)->post("/f/{$other->slug}/settings/template", ['key' => 'family:999999'])->assertNotFound();
    }
}
