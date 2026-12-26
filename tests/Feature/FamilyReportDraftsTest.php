<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\FamilyReportDraft;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyService;
use App\Services\Families\ReportDrafts;
use App\Services\Families\ReportService;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class FamilyReportDraftsTest extends TestCase
{
    use RefreshDatabase;

    private Family $family;

    private User $leader;

    private User $soldier;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $server = GtaServer::query()->create(['slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->leader = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->leader, ['server_id' => $server->id, 'name' => 'Scaletta', 'tag' => 'SCL', 'rp_nickname' => 'Marco_Scaletta', 'static_id' => '10001']);
        app(FamilyService::class)->setStatus($this->family, User::factory()->admin()->create(), Family::STATUS_VERIFIED, null);
        $this->soldier = User::factory()->create();
        $this->family->members()->create(['user_id' => $this->soldier->id, 'rp_nickname' => 'Tony_Moretti', 'static_id' => '20002', 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
    }

    /** Кадр із випадковим шумом, щоб перевірка схожих скріншотів не вважала їх повтором. */
    private function shot(int $seed): UploadedFile
    {
        mt_srand($seed);
        $img = imagecreatetruecolor(320, 180);
        for ($i = 0; $i < 60; $i++) {
            imagefilledrectangle($img, mt_rand(0, 300), mt_rand(0, 160), mt_rand(0, 320), mt_rand(0, 180), (int) imagecolorallocate($img, mt_rand(0, 255), mt_rand(0, 255), mt_rand(0, 255)));
        }
        $path = (string) tempnam(sys_get_temp_dir(), 'shot');
        imagepng($img, $path);

        return new UploadedFile($path, "shot-{$seed}.png", 'image/png', null, true);
    }

    public function test_pc_draft_waits_until_author_sends_the_report(): void
    {
        $this->withToken(app(ApiTokens::class)->issue($this->soldier, 'pc'))->withHeader('X-GameCon-Device', 'pc');
        $url = "/api/v1/site/f/{$this->family->slug}/reports";
        $this->post("{$url}/drafts", ['type' => 'other', 'description' => 'Поставка', 'game' => 'GTA V', 'proofs' => [$this->shot(1), $this->shot(2)]], ['Accept' => 'application/json'])->assertOk();

        // Це лише чернетка: у звіти, норми й чергу офіцера нічого не потрапило.
        $this->assertSame(0, FamilyReport::query()->count());
        $draft = $this->getJson($url)->assertOk()->json('props.drafts.0') ?? $this->getJson($url)->json('drafts.0');
        $this->assertSame('pc', $draft['source']);
        $this->assertCount(2, $draft['shots']);
        $this->get("/api/v1/site{$draft['shots'][0]['url']}")->assertOk();

        // Третій кадр, один прибрали.
        $this->post("{$url}/drafts/{$draft['id']}", ['proofs' => [$this->shot(3)]], ['Accept' => 'application/json'])->assertOk();
        $this->deleteJson("/api/v1/site{$draft['shots'][0]['url']}")->assertOk();
        $row = FamilyReportDraft::query()->sole();
        $this->assertSame(2, $row->shots()->count());
        $paths = $row->shots()->pluck('path')->all();

        // Невдале подання чернетку не чіпає.
        $send = ['type' => 'other', 'for' => 'self', 'event_date' => ReportService::today()->toDateString(), 'draft_id' => $draft['id']];
        $this->postJson($url, [...$send, 'description' => 'ні'])->assertUnprocessable();
        $this->assertSame(1, FamilyReportDraft::query()->count());

        $this->postJson($url, [...$send, 'description' => 'Поставка на склад'])->assertOk();
        $this->assertSame(2, FamilyReport::query()->sole()->proofs()->count());
        $this->assertSame(0, FamilyReportDraft::query()->count());
        Storage::disk('local')->assertMissing($paths);
    }

    public function test_summary_counts_my_month_and_pays_only_the_beneficiary(): void
    {
        $leader = $this->family->members()->where('user_id', $this->leader->id)->sole();
        $me = $this->family->members()->where('user_id', $this->soldier->id)->sole();
        $add = function (FamilyMember $from, FamilyMember $to, string $status, int $reward, int $daysAgo = 0): void {
            $report = $this->family->reports()->create(['type' => 'other', 'submitter_id' => $from->id, 'beneficiary_id' => $to->id, 'event_date' => now()->toDateString(), 'data' => [], 'status' => $status, 'reward' => $reward]);
            $report->forceFill(['created_at' => now()->subDays($daysAgo)])->saveQuietly();
        };
        $add($me, $me, 'approved', 500);
        $add($leader, $me, 'approved', 300);
        $add($me, $leader, 'approved', 900); // за друга: гроші не мої
        $add($me, $me, 'approved', 700, 31); // давно
        $add($me, $me, 'pending', 100);
        $add($me, $me, 'rejected', 100);
        $add($leader, $leader, 'approved', 5000);

        $this->actingAs($this->soldier)->get(route('families.reports', $this->family))
            ->assertInertia(fn (Assert $page) => $page->where('summary', ['pending' => 1, 'approved' => 3, 'rejected' => 1, 'earned' => 800]));
    }

    public function test_nobody_else_sees_or_changes_the_draft(): void
    {
        $this->actingAs($this->soldier)->post(route('families.reports.drafts.store', $this->family), ['type' => 'other', 'proofs' => [$this->shot(1)]])->assertRedirect();
        $draft = FamilyReportDraft::query()->with('shots')->sole();
        $shot = route('families.reports.drafts.shot', [$this->family, $draft->id, $draft->shots[0]->id]);
        $this->actingAs($this->soldier)->get($shot)->assertOk();

        // Навіть лідер.
        $this->actingAs($this->leader)->get($shot)->assertNotFound();
        $this->actingAs($this->leader)->get(route('families.reports', $this->family))->assertInertia(fn (Assert $page) => $page->has('drafts', 0));
        $this->actingAs($this->leader)->post(route('families.reports.drafts.update', [$this->family, $draft->id]), ['description' => 'x'])->assertNotFound();
        $this->actingAs($this->leader)->delete(route('families.reports.drafts.destroy', [$this->family, $draft->id]))->assertNotFound();
        $this->actingAs($this->leader)->post(route('families.reports.store', $this->family), ['type' => 'other', 'for' => 'self', 'description' => 'Чуже собі', 'event_date' => ReportService::today()->toDateString(), 'draft_id' => $draft->id])->assertNotFound();
        $this->actingAs(User::factory()->create())->get($shot)->assertForbidden();
    }

    public function test_files_limits_and_disabled_plugin(): void
    {
        $url = route('families.reports.drafts.store', $this->family);
        $this->actingAs($this->soldier);
        $this->post($url, ['type' => 'other', 'proofs' => [UploadedFile::fake()->create('virus.exe', 10)]])->assertSessionHasErrors('proofs.0');
        $this->post($url, ['type' => 'other', 'proofs' => [UploadedFile::fake()->image('big.png')->size(10241)]])->assertSessionHasErrors('proofs.0');
        $this->post($url, ['type' => 'other', 'proofs' => array_map(fn (int $i) => $this->shot($i), range(1, 7))])->assertSessionHasErrors('proofs');
        for ($i = 0; $i < ReportDrafts::MAX_PER_MEMBER; $i++) {
            $this->post($url, ['type' => 'other'])->assertSessionHasNoErrors();
        }
        $this->post($url, ['type' => 'other'])->assertSessionHasErrors('draft');

        app(Plugins::class)->set('family_report_drafts', false);
        $this->post($url, ['type' => 'other'])->assertNotFound();
        $this->get(route('families.reports', $this->family))->assertInertia(fn (Assert $page) => $page->where('drafts', null));
    }
}
