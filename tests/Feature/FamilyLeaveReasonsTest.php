<?php

namespace Tests\Feature;

use App\Models\FamilyAuditLog;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Families\FamilyService;
use App\Services\Families\LeaveReasons;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Чому пішли із сім’ї: анонімно, необов’язково, лідерові — лише від п’яти відповідей. */
class FamilyLeaveReasonsTest extends TestCase
{
    use RefreshDatabase;

    public function test_leader_sees_reasons_only_from_five_answers_and_nobody_is_linked(): void
    {
        $server = GtaServer::query()->create(['slug' => 'l-rp', 'name' => 'Leave RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $leader = User::factory()->create();
        $families = app(FamilyService::class);
        $family = $families->create($leader, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Don', 'static_id' => '1']);
        $owner = $families->create(User::factory()->create(), ['server_id' => $server->id, 'name' => 'Other', 'tag' => 'OTH', 'rp_nickname' => 'Oth', 'static_id' => '2']);
        $leave = function (int $n, mixed $reason) use ($families, $family, $leader) {
            $user = User::factory()->create();
            $member = $families->apply($family, $user, ['rp_nickname' => 'Man_'.$n, 'static_id' => (string) (100 + $n)], invited: true);
            $families->accept($family, $family->members()->where('user_id', $leader->id)->sole(), $member);

            return $this->actingAs($user)->post("/f/{$family->slug}/leave", $reason === null ? [] : ['reason' => $reason]);
        };
        $seen = fn () => $this->actingAs($leader)->get("/f/{$family->slug}")->viewData('page')['props']['leave_reasons'];

        $leave(0, null)->assertSessionHasNoErrors();
        $leave(1, 'хтозна')->assertSessionHasErrors('reason');
        foreach (['quiet', 'quiet', 'rules', 'game'] as $i => $reason) {
            $leave(10 + $i, $reason)->assertSessionHasNoErrors();
        }
        $this->assertNull($seen(), '4 відповіді — підсумку немає');
        $leave(20, 'quiet');
        $this->assertSame(5, $seen()['total']);
        $this->assertSame(['key' => 'quiet', 'label' => LeaveReasons::REASONS['quiet'], 'count' => 3], $seen()['items'][0]);

        // Шоста відповідь не змінює цифр одразу: інакше видно, що сказала ця людина.
        $leave(21, 'people');
        $this->assertSame(5, $seen()['total']);
        foreach (range(22, 25) as $n) {
            $leave($n, 'other');
        }
        $this->assertSame(10, $seen()['total']);

        // У базі — лише місяць і лічильник; у журналі причини теж немає.
        $this->assertEqualsCanonicalizing(['id', 'family_id', 'month', 'reason', 'count', 'shown'], Schema::getColumnListing('family_leave_reasons'));
        $this->assertSame(5, DB::table('family_leave_reasons')->count());
        $this->assertStringNotContainsString('quiet', (string) FamilyAuditLog::query()->where('action', 'MEMBER_LEAVE')->get()->toJson());
        $this->assertNull(app(LeaveReasons::class)->summary($owner));

        $this->travel(4)->months();
        $this->assertNull(app(LeaveReasons::class)->summary($family));
    }

    public function test_ordinary_member_does_not_see_the_summary(): void
    {
        $server = GtaServer::query()->create(['slug' => 'l-rp', 'name' => 'Leave RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $leader = User::factory()->create();
        $families = app(FamilyService::class);
        $family = $families->create($leader, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Don', 'static_id' => '1']);
        foreach (range(1, 5) as $i) {
            app(LeaveReasons::class)->add($family, 'quiet');
        }
        $user = User::factory()->create();
        $families->accept($family, $family->members()->where('user_id', $leader->id)->sole(), $families->apply($family, $user, ['rp_nickname' => 'Man', 'static_id' => '9'], invited: true));
        $this->actingAs($user)->get("/f/{$family->slug}")->assertInertia(fn (Assert $p) => $p->where('leave_reasons', null)->has('leave_options', 5));
    }
}
