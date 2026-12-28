<?php

namespace Tests\Feature;

use App\Events\Calls\BoardOpened;
use App\Models\Call;
use App\Models\CallParticipant;
use App\Models\TacticBoard;
use App\Models\User;
use App\Models\UserReport;
use App\Services\Messenger;
use App\Services\Party\RoomBoards;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Тактична дошка в дзвінку: одна на розмову, лише для учасників, чистить ведучий. */
class RoomBoardTest extends TestCase
{
    use RefreshDatabase;

    private const STROKE = ['tool' => 'arrow', 'color' => '#ffffff', 'points' => [[0.1, 0.1], [0.5, 0.5]]];

    /** @return array{User, User, Call} */
    private function talk(): array
    {
        $this->withoutVite();
        Storage::fake('local');
        Storage::fake('public');
        [$a, $b] = User::factory()->count(2)->create()->all();
        $call = Call::query()->create(['conversation_id' => app(Messenger::class)->direct($a, $b)->id, 'started_by' => $a->id, 'status' => Call::STATUS_ACTIVE]);
        $call->participants()->create(['user_id' => $a->id, 'state' => CallParticipant::STATE_JOINED, 'joined_at' => now()]);
        $call->participants()->create(['user_id' => $b->id, 'state' => CallParticipant::STATE_INVITED]);

        return [$a, $b, $call];
    }

    private function join(Call $call, User $user, string $state = CallParticipant::STATE_JOINED): void
    {
        CallParticipant::query()->where('call_id', $call->id)->where('user_id', $user->id)->update(['state' => $state]);
    }

    public function test_late_guest_sees_the_same_board_and_only_host_clears(): void
    {
        [$a, $b, $call] = $this->talk();
        Event::fake([BoardOpened::class]);
        $board = $this->actingAs($a)->postJson('/party/boards', ['room' => 'call-'.$call->id])->assertOk()
            ->assertJsonPath('can_clear', true)->assertJsonPath('chat_id', $call->conversation_id)->json('id');
        Event::assertNotDispatched(BoardOpened::class);
        $this->actingAs($a)->postJson("/party/boards/{$board}/strokes", self::STROKE)->assertOk();

        // Запрошений, але ще не в дзвінку, і чужі — не бачать.
        $this->actingAs($b)->postJson('/party/boards', ['room' => 'call-'.$call->id])->assertForbidden();
        $this->actingAs($b)->getJson("/party/boards/{$board}")->assertForbidden();
        $this->join($call, $b);
        $this->actingAs($b)->postJson('/party/boards', ['room' => 'call-'.$call->id])->assertOk()
            ->assertJsonPath('id', $board)->assertJsonCount(1, 'strokes')->assertJsonPath('can_clear', false);
        $this->actingAs($b)->postJson("/party/boards/{$board}/strokes", self::STROKE)->assertJsonCount(2, 'strokes');
        $this->actingAs($b)->deleteJson("/party/boards/{$board}/strokes")->assertForbidden();

        // Ведучий вийшов — і сам дошку вже не бачить, а чистити може той, хто лишився.
        $this->join($call, $a, CallParticipant::STATE_LEFT);
        $this->actingAs($a)->getJson("/party/boards/{$board}")->assertForbidden();
        $this->actingAs($b)->deleteJson("/party/boards/{$board}/strokes")->assertOk()->assertJsonCount(0, 'strokes')->assertJsonPath('mine', true);
    }

    public function test_others_in_the_call_are_invited(): void
    {
        [$a, $b, $call] = $this->talk();
        $this->join($call, $b);
        Event::fake([BoardOpened::class]);
        $this->actingAs($a)->postJson('/party/boards', ['room' => 'call-'.$call->id])->assertOk();
        $this->actingAs($a)->postJson('/party/boards', ['room' => 'call-'.$call->id])->assertOk();
        Event::assertDispatchedTimes(BoardOpened::class, 1);
        Event::assertDispatched(BoardOpened::class, fn (BoardOpened $e) => $e->userIds === [$b->id]);
        $this->actingAs($b)->getJson('/voice/live/call-'.$call->id)->assertJsonPath('events.0.kind', 'board');
    }

    public function test_own_background_is_private_reportable_and_cleaned_up(): void
    {
        [$a, $b, $call] = $this->talk();
        $this->join($call, $b);
        $id = $this->actingAs($a)->postJson('/party/boards', ['room' => 'call-'.$call->id])->json('id');
        $this->actingAs($b)->post("/party/boards/{$id}/image", ['image' => UploadedFile::fake()->image('x.png')], ['Accept' => 'application/json'])->assertForbidden();
        $image = $this->actingAs($a)->post("/party/boards/{$id}/image", ['image' => UploadedFile::fake()->image('x.png', 800, 450)], ['Accept' => 'application/json'])->assertOk()->json('image');
        $path = (string) TacticBoard::query()->findOrFail($id)->image_path;
        Storage::disk('local')->assertExists($path);
        $this->assertSame([], Storage::disk('public')->allFiles());
        $this->actingAs($b)->get($image)->assertOk();
        $this->actingAs(User::factory()->create())->get($image)->assertForbidden();

        $this->actingAs($b)->postJson('/report', ['type' => 'tactic_board', 'id' => $id, 'reason' => 'abuse'])->assertCreated();
        $this->assertSame($a->id, UserReport::query()->where('subject_type', 'tactic_board')->value('user_id'));

        // Збережена собі копія має власне тло й переживає розмову.
        $saved = $this->actingAs($a)->postJson("/party/boards/{$id}/save", ['title' => 'План'])->assertOk()->json('id');
        $this->travel(25)->hours();
        $this->assertSame(1, app(RoomBoards::class)->purge());
        Storage::disk('local')->assertMissing($path);
        $this->assertNull(TacticBoard::query()->find($id));
        $this->actingAs($a)->get("/party/boards/{$saved}/image")->assertOk();
    }
}
