<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyCharterVersion;
use App\Models\FamilyMember;
use App\Models\FamilyPoll;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyService;
use Illuminate\Foundation\Testing\RefreshDatabase;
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
}
