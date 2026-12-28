<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyPunishment;
use App\Models\FamilyRankExam;
use App\Models\FamilyReport;
use App\Models\FamilyShift;
use App\Models\GroupAbsence;
use App\Models\GtaServer;
use App\Models\User;
use App\Notifications\FamilyActivity;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyPromotions;
use App\Services\Families\FamilyService;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Page;
use Tests\TestCase;

/** T101 «Хто готовий до підвищення» і T103 «Екзамен на ранг». */
class FamilyPromotionsTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Family $family;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $server = GtaServer::query()->create(['slug' => 'pr-rp', 'name' => 'PR RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $this->owner = User::factory()->create();
        $this->family = app(FamilyService::class)->create($this->owner, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Vito_Corleone', 'static_id' => '7']);
        $this->url = "/f/{$this->family->slug}/promotions";
    }

    private function mate(int $rank = 3, string $nick = 'Rocco_Lampone', int $days = 20): FamilyMember
    {
        return FamilyMember::query()->create(['family_id' => $this->family->id, 'user_id' => User::factory()->create()->id, 'rp_nickname' => $nick, 'static_id' => (string) random_int(100, 99999), 'rank' => $rank, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()->subDays($days)]);
    }

    /** @param array<string, mixed> $over */
    private function rule(int $rank = 4, array $over = []): void
    {
        $this->actingAs($this->owner)->put("{$this->url}/rules/{$rank}", ['on' => true, 'days' => 14, 'reports' => 2, 'shifts' => 1, ...$over])->assertSessionHasNoErrors()->assertRedirect();
        $this->family->refresh();
    }

    private function reports(FamilyMember $member, int $count, int $daysAgo = 1): void
    {
        for ($i = 0; $i < $count; $i++) {
            $report = new FamilyReport(['family_id' => $this->family->id, 'type' => array_key_first(FamilyReport::TYPES), 'submitter_id' => $member->id, 'beneficiary_id' => $member->id, 'event_date' => now()->toDateString(), 'data' => [], 'status' => FamilyReport::STATUS_APPROVED]);
            $report->created_at = now()->subDays($daysAgo);
            $report->save();
        }
    }

    private function shift(FamilyMember $member): void
    {
        FamilyShift::query()->create(['family_id' => $this->family->id, 'title' => 'Нічна', 'member_id' => $member->id, 'starts_at' => now()->subDays(2), 'ends_at' => now()->subDays(2)->addHours(3), 'created_by' => $member->id])
            ->forceFill(['checked_in_at' => now()->subDays(2)])->save();
    }

    /** @return list<string> */
    private function ready(?FamilyMember $as = null): array
    {
        $actor = $as ?? FamilyMember::query()->where('user_id', $this->owner->id)->firstOrFail();

        return array_column(array_column(app(FamilyPromotions::class)->ready($this->family->refresh(), $actor->refresh()), 'member'), 'nickname');
    }

    /** @return array<string, mixed> */
    private function exam(int $pass = 60): array
    {
        return ['pass' => $pass, 'pause_hours' => 24, 'questions' => array_map(fn (int $i) => ['q' => "Питання {$i}?", 'options' => ['Так', 'Ні'], 'correct' => 1], range(1, 3))];
    }

    public function test_leader_sees_ready_people_and_promotes_one(): void
    {
        $this->rule();
        $mate = $this->mate();
        $this->reports($mate, 1);
        $this->shift($mate);
        $this->assertSame([], $this->ready());

        $this->actingAs($mate->user)->get($this->url)->assertInertia(fn (Page $page) => $page->component('families/promotions')
            ->where('mine.rank', 4)->where('mine.ready', false)
            ->where('mine.needs.1', ['key' => 'reports', 'have' => 1, 'need' => 2])
            // Чужого поступу й умов рядовий не бачить.
            ->where('ready', null)->where('rules', null));

        $this->reports($mate, 1);
        $this->assertSame(['Rocco_Lampone'], $this->ready());
        $this->actingAs($mate->user)->post("{$this->url}/{$mate->id}", ['action' => 'promote', 'rank' => 4])->assertForbidden();
        $this->actingAs($this->owner)->post("{$this->url}/{$mate->id}", ['action' => 'promote', 'rank' => 4])->assertSessionHasNoErrors();
        $this->assertSame(4, $mate->refresh()->rank);
        $this->assertTrue($mate->rank_since->isToday());
        // Другий клік на застарілому екрані не підвищує ще раз.
        $this->actingAs($this->owner)->post("{$this->url}/{$mate->id}", ['action' => 'promote', 'rank' => 4])->assertSessionHasErrors('member');
        // Старі звіти до нового рангу не рахуються.
        $this->rule(5, ['days' => 0, 'reports' => 1, 'shifts' => 0]);
        $this->assertSame([], $this->ready());
    }

    public function test_punishment_absence_and_later_hold_the_person_back(): void
    {
        $this->rule(4, ['reports' => 0, 'shifts' => 0]);
        $mate = $this->mate(days: 16);
        $this->assertSame(['Rocco_Lampone'], $this->ready());

        $warn = FamilyPunishment::query()->create(['family_id' => $this->family->id, 'member_id' => $mate->id, 'type' => FamilyPunishment::TYPE_WARN, 'reason' => 'Запізнення']);
        $this->assertSame([], $this->ready());
        $warn->update(['revoked_at' => now()]);
        $this->assertSame(['Rocco_Lampone'], $this->ready());

        // Відпустка ставить строк на паузу, а не скидає: 16 днів мінус 5 = 11.
        $rest = GroupAbsence::query()->create(['group_kind' => 'family', 'group_id' => $this->family->id, 'user_id' => $mate->user_id, 'starts_on' => now()->subDays(8)->toDateString(), 'ends_on' => now()->subDays(4)->toDateString()]);
        $mine = app(FamilyPromotions::class)->mine($this->family, $mate->refresh());
        $this->assertSame(['key' => 'days', 'have' => 11, 'need' => 14], $mine['needs'][0]);
        $rest->delete();

        $this->actingAs($this->owner)->post("{$this->url}/{$mate->id}", ['action' => 'later', 'rank' => 4])->assertSessionHasNoErrors();
        $this->assertSame([], $this->ready());
        $this->travel(15)->days();
        $this->assertSame(['Rocco_Lampone'], $this->ready());
    }

    public function test_only_ranks_below_own_and_notice_comes_once(): void
    {
        $this->rule(4, ['reports' => 0, 'shifts' => 0]);
        $this->rule(8, ['reports' => 0, 'shifts' => 0]);
        $this->mate(3, 'Junior_One');
        $this->mate(7, 'Senior_Two');
        $officer = $this->mate(8, 'Officer_Eight');
        $this->family->forceFill(['permissions' => [...(array) $this->family->permissions, 'members.manage' => 8, 'ranks.manage' => 8]])->save();
        $this->assertSame(['Senior_Two', 'Junior_One'], $this->ready());
        $this->assertSame(['Junior_One'], $this->ready($officer));
        $this->actingAs($officer->user)->put("{$this->url}/rules/8", ['on' => true, 'days' => 1, 'reports' => 0, 'shifts' => 0])->assertForbidden();

        // Перейменований ранг показується новою назвою.
        $this->family->forceFill(['rank_titles' => [...$this->family->rankTitles(), 4 => 'Капітан']])->save();
        $this->assertSame('Капітан', app(FamilyPromotions::class)->ready($this->family->refresh(), $officer)[0]['to_title']);

        Notification::fake();
        $this->assertSame(2, app(FamilyPromotions::class)->sweep());
        $this->assertSame(0, app(FamilyPromotions::class)->sweep());
        Notification::assertSentToTimes($officer->user, FamilyActivity::class, 1);
        Notification::assertSentToTimes($this->owner, FamilyActivity::class, 2);
    }

    public function test_exam_hides_answers_keeps_attempt_and_respects_pause(): void
    {
        $this->rule(4, ['reports' => 0, 'shifts' => 0, 'exam' => $this->exam()]);
        $mate = $this->mate();
        $this->assertSame([], $this->ready());

        $this->actingAs($mate->user);
        $this->putJson("{$this->url}/exam", ['answers' => [1, 1, 1]])->assertUnprocessable();
        $started = $this->postJson("{$this->url}/exam")->assertOk()->assertJsonCount(3, 'questions');
        $this->assertStringNotContainsString('correct', $started->content());
        $this->assertStringNotContainsString('correct', $this->get($this->url)->content());

        // Лідер змінив запитання посеред спроби — людина відповідає на свої.
        $changed = $this->exam();
        $changed['questions'][0] = ['q' => 'Нове?', 'options' => ['А', 'Б', 'В'], 'correct' => 0];
        $this->rule(4, ['reports' => 0, 'shifts' => 0, 'exam' => $changed]);
        $this->actingAs($mate->user);
        $this->postJson("{$this->url}/exam")->assertJsonPath('questions.0.q', 'Питання 1?');
        $this->assertSame(1, FamilyRankExam::query()->count());

        $this->putJson("{$this->url}/exam", ['answers' => [0, 0, 1]])->assertOk()->assertJson(['passed' => false, 'score' => 1, 'total' => 3]);
        $this->postJson("{$this->url}/exam")->assertUnprocessable();
        $this->travel(25)->hours();
        $this->postJson("{$this->url}/exam")->assertOk()->assertJsonPath('questions.0.q', 'Нове?');
        $this->putJson("{$this->url}/exam", ['answers' => [0, 1, 0]])->assertOk()->assertJson(['passed' => true, 'score' => 2]);
        $this->postJson("{$this->url}/exam")->assertUnprocessable();

        $row = app(FamilyPromotions::class)->ready($this->family->refresh(), FamilyMember::query()->where('user_id', $this->owner->id)->firstOrFail())[0];
        $this->assertSame('2 з 3', $row['exam_result']);
    }

    public function test_short_exam_is_refused_and_empty_one_does_not_block(): void
    {
        $short = $this->exam();
        $short['questions'] = array_slice($short['questions'], 0, 2);
        $this->actingAs($this->owner)->put("{$this->url}/rules/4", ['on' => true, 'days' => 1, 'reports' => 0, 'shifts' => 0, 'exam' => $short])->assertSessionHasErrors('exam.questions');
        $this->rule(4, ['reports' => 0, 'shifts' => 0, 'exam' => [...$this->exam(), 'questions' => []]]);
        $this->mate();
        $this->assertSame(['Rocco_Lampone'], $this->ready());
    }

    public function test_bridge_and_switched_off_plugin(): void
    {
        $this->rule();
        $mate = $this->mate();
        $token = app(ApiTokens::class)->issue($mate->user, 'android');
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson("/api/v1/site{$this->url}")->assertOk()->assertJsonPath('mine.rank', 4);
        app(Plugins::class)->set('family_promotions', false);
        $this->assertNull(app(FamilyPromotions::class)->mine($this->family, $mate));
        $this->assertSame(0, app(FamilyPromotions::class)->sweep());
    }
}
