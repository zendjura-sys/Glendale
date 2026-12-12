<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityLog;
use App\Models\User;
use App\Notifications\AccountNotice;
use App\Services\CommunityService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

/** Група 15: AMA у спільноті — питання заздалегідь, голоси, закріплені відповіді, сповіщення. */
class CommunityAmaTest extends TestCase
{
    use RefreshDatabase;

    public function test_ama_round_trip(): void
    {
        Notification::fake();
        [$owner, $guest, $alice, $bob, $stranger] = User::factory()->count(5)->create();
        $community = app(CommunityService::class)->create($owner, ['name' => 'AMA-клуб', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'games']);
        foreach ([$alice, $bob] as $member) {
            $this->actingAs($member)->post(route('communities.join', $community))->assertRedirect();
        }
        $base = "/c/{$community->slug}/ama";

        $this->actingAs($alice)->postJson($base, ['title' => 'Моє AMA'])->assertForbidden();
        $ama = $this->actingAs($owner)->postJson($base, ['title' => 'Розробник інді-гри', 'host' => '@'.$guest->username])->assertOk()->json('ama');
        $this->assertSame('open', $ama['status']);
        $this->assertSame($guest->id, $ama['host']['id']);
        Notification::assertSentTo($guest, AccountNotice::class);
        $this->assertDatabaseHas('community_logs', ['community_id' => $community->id, 'action' => 'ama.create']);
        $this->assertArrayHasKey('ama.create', CommunityLog::LABELS);

        $this->actingAs($stranger)->getJson($base)->assertForbidden();
        $q1 = $this->actingAs($alice)->postJson("{$base}/{$ama['id']}/questions", ['body' => 'Скільки тривала розробка?'])->assertCreated()->json('question.id');
        $q2 = $this->actingAs($bob)->postJson("{$base}/{$ama['id']}/questions", ['body' => 'Чи буде мультиплеєр?'])->assertCreated()->json('question.id');

        // Голоси: Боб і Аліса за друге питання, Аліса передумала щодо першого.
        $this->actingAs($alice)->postJson("{$base}/{$ama['id']}/questions/{$q2}/vote")->assertOk()->assertJsonPath('voted', true);
        $this->actingAs($bob)->postJson("{$base}/{$ama['id']}/questions/{$q2}/vote")->assertOk()->assertJsonPath('votes', 2);
        $this->actingAs($alice)->postJson("{$base}/{$ama['id']}/questions/{$q1}/vote")->assertOk();
        $this->actingAs($alice)->postJson("{$base}/{$ama['id']}/questions/{$q1}/vote")->assertOk()->assertJsonPath('voted', false);

        $list = $this->actingAs($alice)->getJson($base)->assertOk()->json('amas.0.questions');
        $this->assertSame([$q2, $q1], array_column($list, 'id'));
        $this->assertTrue($list[0]['voted']);

        // Відповідати може гість (навіть не учасник), учасник — ні.
        $this->actingAs($bob)->postJson("{$base}/{$ama['id']}/questions/{$q1}/answer", ['answer' => 'х'])->assertForbidden();
        $this->actingAs($guest)->getJson($base)->assertOk()->assertJsonPath('amas.0.can_answer', true);
        $this->actingAs($guest)->postJson("{$base}/{$ama['id']}/questions/{$q1}/answer", ['answer' => 'Два роки вечорами.'])->assertOk()->assertJsonPath('question.pinned', true);
        Notification::assertSentTo($alice, AccountNotice::class);

        // Відповідь закріплена нагорі, AMA перейшло в «наживо».
        $state = $this->actingAs($bob)->getJson($base)->json('amas.0');
        $this->assertSame('live', $state['status']);
        $this->assertSame($q1, $state['questions'][0]['id']);
        $this->assertSame(1, $state['answered']);

        // Своє питання без відповіді можна прибрати, чуже — ні.
        $this->actingAs($alice)->deleteJson("{$base}/{$ama['id']}/questions/{$q2}")->assertForbidden();
        $this->actingAs($bob)->deleteJson("{$base}/{$ama['id']}/questions/{$q2}")->assertOk();

        $this->actingAs($guest)->putJson("{$base}/{$ama['id']}/status", ['status' => 'done'])->assertOk()->assertJsonPath('ama.status', 'done');
        $this->actingAs($alice)->postJson("{$base}/{$ama['id']}/questions", ['body' => 'Запізніле питання'])->assertStatus(422);
    }

    public function test_bridge_has_ama_routes(): void
    {
        $routes = collect(Route::getRoutes()->getRoutes())->map(fn ($r) => $r->methods()[0].' '.$r->uri());
        foreach (['GET c/{community}/ama', 'POST c/{community}/ama/{ama}/questions', 'POST c/{community}/ama/{ama}/questions/{question}/vote', 'POST c/{community}/ama/{ama}/questions/{question}/answer', 'PUT c/{community}/ama/{ama}/status'] as $route) {
            $this->assertTrue($routes->contains($route), $route);
            $this->assertTrue($routes->contains('api/v1/site/'.$route) || $routes->contains(str_replace(' ', ' api/v1/site/', $route)), $route);
        }
    }
}
