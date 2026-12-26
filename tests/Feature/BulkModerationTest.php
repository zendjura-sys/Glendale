<?php

namespace Tests\Feature;

use App\Models\Message;
use App\Models\MessageReport;
use App\Models\User;
use App\Models\UserReport;
use App\Models\UserStrike;
use App\Services\FriendshipService;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Tests\TestCase;

class BulkModerationTest extends TestCase
{
    use RefreshDatabase;

    private User $moderator;

    private User $author;

    private User $reporter;

    protected function setUp(): void
    {
        parent::setUp();
        $this->moderator = User::factory()->create(['role' => 'moderator', 'staff_sections' => ['moderation']]);
        $this->author = User::factory()->create(['created_at' => now()->subDays(10)]);
        $this->reporter = User::factory()->create(['created_at' => now()->subDays(10)]);
        $friends = app(FriendshipService::class);
        $friends->request($this->author, $this->reporter);
        $friends->accept($this->reporter, $this->author);
    }

    private function messageReport(string $reason = 'spam', ?User $reporter = null, ?Message $message = null): MessageReport
    {
        $message ??= app(Messenger::class)->direct($this->author, $this->reporter)->messages()->create(['user_id' => $this->author->id, 'type' => 'text', 'body' => 'Реклама '.fake()->uuid()]);

        return MessageReport::query()->create(['message_id' => $message->id, 'reporter_id' => ($reporter ?? $this->reporter)->id, 'reason' => $reason, 'status' => MessageReport::PENDING]);
    }

    private function personReport(User $target, string $reason = 'spam'): UserReport
    {
        return UserReport::query()->create(['user_id' => $target->id, 'reporter_id' => $this->reporter->id, 'reason' => $reason, 'status' => UserReport::PENDING]);
    }

    public function test_bulk_deletes_messages_with_the_single_decision_rules_and_audits_each(): void
    {
        $reports = [$this->messageReport(), $this->messageReport('abuse')];
        Log::spy();

        $this->actingAs($this->moderator)->post('/admin/moderation/bulk', ['type' => 'reports', 'action' => 'delete', 'ids' => array_column($reports, 'id')])->assertSessionHasNoErrors()->assertRedirect();

        foreach ($reports as $report) {
            $this->assertSoftDeleted('messages', ['id' => $report->message_id]);
            $this->assertSame(['resolved', 'delete', $this->moderator->id], [$report->fresh()?->status, $report->fresh()?->resolution, (int) $report->fresh()?->resolved_by]);
            Log::shouldHaveReceived('info')->withArgs(fn (string $m, array $c = []) => $m === 'admin: report decision' && $c['id'] === $report->message_id && $c['bulk'] === true)->once();
        }
        $this->assertSame(2, UserStrike::query()->where('user_id', $this->author->id)->count());
    }

    public function test_child_safety_is_never_dismissed_in_bulk(): void
    {
        $plain = $this->messageReport();
        // Безпеку дітей згадав другий скаржник: захищено все повідомлення.
        $mixed = $this->messageReport();
        $child = $this->messageReport('child_safety', User::factory()->create(), $mixed->message);

        $this->actingAs($this->moderator)->post('/admin/moderation/bulk', ['type' => 'reports', 'action' => 'dismiss', 'ids' => [$plain->id, $mixed->id]])
            ->assertSessionHas('inertia.flash_data.toast.message', 'Вирішено: 1, пропущено через безпеку дітей: 1 (розгляньте кожну окремо).');
        $this->assertSame('dismissed', $plain->fresh()?->status);
        $this->assertSame('pending', $mixed->fresh()?->status);
        $this->assertSame('pending', $child->fresh()?->status);

        [$one, $two] = User::factory()->count(2)->create();
        $this->personReport($one, 'child_safety');
        $this->personReport($two);
        $this->actingAs($this->moderator)->post('/admin/moderation/bulk', ['type' => 'people', 'action' => 'dismiss', 'ids' => [$one->id, $two->id]])->assertSessionHasNoErrors();
        $this->assertSame(1, UserReport::query()->where('status', 'pending')->count());

        // Окремо — можна, рішення свідоме.
        $this->actingAs($this->moderator)->post("/admin/moderation/reports/{$mixed->id}", ['action' => 'dismiss'])->assertSessionHasNoErrors();
        $this->assertSame('dismissed', $child->fresh()?->status);
    }

    public function test_a_decided_report_is_not_decided_twice(): void
    {
        $report = $this->messageReport();
        $this->personReport($this->author);
        $single = fn () => $this->actingAs($this->moderator)->post("/admin/moderation/reports/{$report->id}", ['action' => 'delete']);
        $single();
        $single()->assertSessionHas('inertia.flash_data.toast.message', 'Цю скаргу вже розглянуто.');
        $this->actingAs($this->moderator)->post('/admin/moderation/bulk', ['type' => 'reports', 'action' => 'delete', 'ids' => [$report->id, 999999]])
            ->assertSessionHas('inertia.flash_data.toast.message', 'Вирішено: 0, уже розглянуто раніше: 2.');
        $this->assertSame(1, UserStrike::query()->count());

        $person = ['type' => 'people', 'action' => 'strike', 'ids' => [$this->author->id]];
        $this->actingAs($this->moderator)->post('/admin/moderation/bulk', $person);
        $this->actingAs($this->moderator)->post('/admin/moderation/bulk', $person);
        $this->actingAs($this->moderator)->post("/admin/moderation/people/{$this->author->id}", ['action' => 'strike', 'pending' => true]);
        $this->assertSame(2, UserStrike::query()->count());
    }

    public function test_limits_and_access(): void
    {
        $report = $this->messageReport();
        $post = fn (User $user, array $data) => $this->actingAs($user)->postJson('/admin/moderation/bulk', ['type' => 'reports', 'action' => 'dismiss', 'ids' => [$report->id], ...$data]);
        $post($this->moderator, ['ids' => range(1, 101)])->assertJsonValidationErrors('ids');
        $post($this->moderator, ['ids' => []])->assertJsonValidationErrors('ids');
        $post($this->moderator, ['action' => 'ban'])->assertJsonValidationErrors('action');
        $post($this->moderator, ['action' => 'mute'])->assertJsonValidationErrors('hours');
        $post(User::factory()->create(['role' => 'moderator', 'staff_sections' => ['posts']]), [])->assertForbidden();
        $post($this->reporter, [])->assertForbidden();
        $this->assertSame('pending', $report->fresh()?->status);
    }
}
