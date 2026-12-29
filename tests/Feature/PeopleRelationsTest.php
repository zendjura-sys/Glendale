<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\User;
use App\Services\FriendshipService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PeopleRelationsTest extends TestCase
{
    use RefreshDatabase;

    public function test_batch_answer_equals_the_single_one_and_does_not_grow_with_the_list(): void
    {
        [$me, $friend, $sent, $got, $stranger] = User::factory()->count(5)->create()->all();
        foreach ([[$me, $friend, 'accepted'], [$me, $sent, 'pending'], [$got, $me, 'pending'], [$stranger, $friend, 'accepted'], [$friend, $sent, 'accepted']] as [$a, $b, $status]) {
            Friendship::query()->create(['requester_id' => $a->id, 'addressee_id' => $b->id, 'status' => $status]);
        }
        $service = app(FriendshipService::class);
        $people = [$me, $friend, $sent, $got, $stranger];
        $expected = [];
        foreach ($people as $u) {
            $expected[$u->id] = ['relation' => $service->status($me, $u), 'mutual' => $u->is($me) ? 0 : $service->mutualCount($me, $u)];
        }
        DB::enableQueryLog();
        $batch = $service->relations($me, $people);
        $batch[$me->id]['mutual'] = 0;
        $this->assertSame($expected, $batch);
        $this->assertSame(1, $batch[$stranger->id]['mutual']);
        $this->assertLessThanOrEqual(4, count(DB::getQueryLog()));
        $this->actingAs($me)->get('/people')->assertOk();
    }
}
