<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\FamilyTransaction;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Families\FamilyMonth;
use App\Services\Families\FamilyService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Page;
use Tests\TestCase;

/** T102 «Місяць до місяця». */
class FamilyMonthTest extends TestCase
{
    use RefreshDatabase;

    private Family $family;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->travelTo(CarbonImmutable::parse('2026-01-10 12:00', 'Europe/Kyiv'));
        $server = GtaServer::query()->create(['slug' => 'mo-rp', 'name' => 'MO RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->owner = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->owner, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Vito_Corleone', 'static_id' => '7']);
    }

    private function report(string $at): void
    {
        $id = FamilyMember::query()->where('family_id', $this->family->id)->value('id');
        $report = new FamilyReport(['family_id' => $this->family->id, 'type' => array_key_first(FamilyReport::TYPES), 'submitter_id' => $id, 'beneficiary_id' => $id, 'event_date' => $at, 'data' => [], 'status' => FamilyReport::STATUS_APPROVED]);
        $report->created_at = CarbonImmutable::parse($at, 'Europe/Kyiv')->utc();
        $report->save();
    }

    /** @return array<string, array{now: int, was: int}> */
    private function rows(bool $treasury = true): array
    {
        return array_map(fn (array $r) => ['now' => $r['now'], 'was' => $r['was']], array_column(app(FamilyMonth::class)->compare($this->family->refresh(), $treasury)['rows'] ?? [], null, 'key'));
    }

    public function test_compares_the_same_stretch_and_not_the_full_month(): void
    {
        foreach (['2026-02-03 10:00', '2026-02-20 10:00', '2026-03-02 10:00', '2026-03-05 10:00'] as $at) {
            $this->report($at);
        }
        $this->travelTo(CarbonImmutable::parse('2026-03-10 12:00', 'Europe/Kyiv'));
        // Звіт 20 лютого поза відрізком 1–10.
        $this->assertSame(['now' => 2, 'was' => 1], $this->rows()['reports']);
        $this->assertSame(['now' => 1, 'was' => 1], $this->rows()['active']);
    }

    public function test_the_31st_after_february_stops_at_the_end_of_february(): void
    {
        $this->report('2026-02-28 23:30');
        $this->report('2026-03-01 00:30');
        $this->travelTo(CarbonImmutable::parse('2026-03-31 20:00', 'Europe/Kyiv'));
        $data = app(FamilyMonth::class)->compare($this->family->refresh(), true);
        $this->assertSame([31, 28], [$data['day'], $data['prev_day']]);
        $this->assertSame(['now' => 1, 'was' => 1], $this->rows()['reports']);
    }

    public function test_young_family_waits_for_a_full_month(): void
    {
        $this->assertSame(['since' => '2026-03-01'], app(FamilyMonth::class)->compare($this->family->refresh(), true));
        $this->travelTo(CarbonImmutable::parse('2026-02-20 12:00', 'Europe/Kyiv'));
        $this->assertSame(['since' => '2026-03-01'], app(FamilyMonth::class)->compare($this->family->refresh(), true));
    }

    public function test_treasury_and_people_and_who_sees_the_sum(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-03-05 12:00', 'Europe/Kyiv'));
        $mate = FamilyMember::query()->create(['family_id' => $this->family->id, 'user_id' => User::factory()->create()->id, 'rp_nickname' => 'Rocco_Lampone', 'static_id' => '55', 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
        FamilyMember::query()->create(['family_id' => $this->family->id, 'user_id' => User::factory()->create()->id, 'rp_nickname' => 'Gone_Away', 'static_id' => '56', 'rank' => 1, 'status' => FamilyMember::STATUS_LEFT, 'joined_at' => now()->subMonth(), 'left_at' => now()]);
        FamilyTransaction::query()->create(['family_id' => $this->family->id, 'type' => 'treasury_in', 'amount' => 0, 'treasury_delta' => 5000, 'treasury_after' => 5000]);
        $rows = $this->rows();
        $this->assertSame(['now' => 1, 'was' => 1], $rows['joined']);
        $this->assertSame(['now' => 1, 'was' => 0], $rows['left']);
        $this->assertSame(['now' => 5000, 'was' => 0], $rows['treasury']);
        $this->actingAs($this->owner)->get("/f/{$this->family->slug}")->assertInertia(fn (Page $page) => $page->has('month.rows', 5));
        $this->actingAs($mate->user)->get("/f/{$this->family->slug}")->assertInertia(fn (Page $page) => $page->has('month.rows', 4));
    }
}
