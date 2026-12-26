<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityEvent;
use App\Models\CommunityRole;
use App\Models\CommunityTopic;
use App\Models\Message;
use App\Models\Post;
use App\Models\User;
use App\Notifications\AccountNotice;
use App\Notifications\Mention;
use App\Services\Auth\ApiTokens;
use App\Services\Billing\Wallet;
use App\Services\Communities\CommunityChannels;
use App\Services\Communities\EventTickets;
use App\Services\CommunityService;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Група C «Спільноти»: форум-канали, роль за реакцією, @ролі, шаблони, картинки в опитуванні, платні квитки. */
class CommunityGroupSixTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Community $community;

    protected function setUp(): void
    {
        parent::setUp();
        $this->owner = User::factory()->create();
        $this->community = app(CommunityService::class)->create($this->owner, [
            'name' => 'Рейдери UA', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'games',
        ]);
    }

    private function member(): User
    {
        $user = User::factory()->create();
        app(CommunityService::class)->join($this->community, $user);

        return $user;
    }

    /** @param array<string, mixed> $extra */
    private function channel(string $type, array $extra = []): CommunityChannel
    {
        app(CommunityChannels::class)->bootstrap($this->community);

        return app(CommunityChannels::class)->createChannel($this->community, ['name' => 'канал-'.$type, 'type' => $type, ...$extra], $this->owner);
    }

    /** @param array<string, mixed> $extra */
    private function role(string $name, array $extra = []): CommunityRole
    {
        return CommunityRole::query()->create(['community_id' => $this->community->id, 'name' => $name, 'self_assign' => true, 'permissions' => 0, 'position' => 0, ...$extra]);
    }

    private function ticketsOn(): void
    {
        app(SiteSettings::class)->put(['plugins' => ['community_tickets' => true]]);
    }

    public function test_forum_topic_with_replies_and_notifications(): void
    {
        Notification::fake();
        [$author, $fan] = [$this->member(), $this->member()];
        $forum = $this->channel('forum');
        $this->assertNull($forum->conversation_id);
        $url = "/c/{$this->community->slug}/channels/{$forum->id}/topics";

        $id = $this->actingAs($author)->postJson($url, ['title' => 'Як пройти рейд?', 'body' => 'Застряг на босі'])->assertCreated()->json('id');
        $reply = $this->actingAs($fan)->postJson("{$url}/{$id}/replies", ['body' => 'Бери більше аптечок'])->assertCreated()->json('id');
        Notification::assertSentTo($author, AccountNotice::class, fn (AccountNotice $n) => $n->kind === 'community_topic' && str_ends_with($n->url, "?topic={$id}"));
        $this->actingAs($author)->postJson("{$url}/{$id}/replies", ['body' => 'Дякую', 'parent_id' => $reply])->assertCreated();

        $this->actingAs($fan)->getJson($url)->assertOk()->assertJsonPath('topics.data.0.replies_count', 2)->assertJsonPath('can_create', true);
        $this->actingAs($fan)->getJson("{$url}/{$id}")->assertOk()
            ->assertJsonPath('replies.data.1.parent.id', $reply)->assertJsonPath('topic.can_moderate', false);
        // Видалена відповідь зникає з лічильника; чужу учасник не видалить.
        $this->actingAs($author)->deleteJson("{$url}/{$id}/replies/{$reply}")->assertForbidden();
        $this->actingAs($fan)->deleteJson("{$url}/{$id}/replies/{$reply}")->assertOk();
        $this->assertSame(1, CommunityTopic::query()->findOrFail($id)->replies_count);
        // Сторінка каналу й лобі знають про форум.
        $this->actingAs($fan)->get("/c/{$this->community->slug}/channels/{$forum->id}")->assertOk();
        $this->actingAs($fan)->getJson('/me/now?only=forum_topics')->assertOk()->assertJsonPath('forum_topics.0.id', $id);
    }

    public function test_forum_moderation_and_private_access(): void
    {
        $fan = $this->member();
        $forum = $this->channel('forum', ['is_private' => true]);
        $url = "/c/{$this->community->slug}/channels/{$forum->id}/topics";
        $this->actingAs($fan)->getJson($url)->assertForbidden();
        $id = $this->actingAs($this->owner)->postJson($url, ['title' => 'Лише для своїх'])->assertCreated()->json('id');
        $this->actingAs($fan)->getJson('/me/now?only=forum_topics')->assertJsonCount(0, 'forum_topics');

        app(CommunityChannels::class)->updateChannel($forum, ['is_private' => true, 'members' => [$fan->id]]);
        $this->actingAs($fan)->patchJson("{$url}/{$id}", ['pinned' => true])->assertForbidden();
        $this->actingAs($fan)->patchJson("{$url}/{$id}", ['title' => 'Чужа назва'])->assertForbidden();
        $this->actingAs($this->owner)->patchJson("{$url}/{$id}", ['locked' => true, 'pinned' => true])->assertOk();
        $this->actingAs($fan)->postJson("{$url}/{$id}/replies", ['body' => 'Можна?'])->assertForbidden();
        $this->assertDatabaseHas('community_logs', ['community_id' => $this->community->id, 'action' => 'topic.lock']);

        // Тема не відкривається через інший форум і через чужу спільноту.
        $other = $this->channel('forum');
        $this->actingAs($fan)->getJson("/c/{$this->community->slug}/channels/{$other->id}/topics/{$id}")->assertNotFound();
        $this->actingAs(User::factory()->create())->getJson($url)->assertForbidden();
    }

    public function test_last_chat_channel_stays_even_with_forum(): void
    {
        $this->channel('forum');
        $chats = $this->community->channels()->whereIn('type', CommunityChannel::CHATS)->get();
        $this->actingAs($this->owner)->delete("/c/{$this->community->slug}/channels/{$chats[0]->id}")->assertRedirect();
        $this->actingAs($this->owner)->deleteJson("/c/{$this->community->slug}/channels/{$chats[1]->id}")->assertStatus(422);
    }

    public function test_reaction_gives_changes_and_takes_role(): void
    {
        $fan = $this->member();
        $chat = $this->channel('text');
        [$tank, $healer] = [$this->role('Танк'), $this->role('Лікар')];
        $url = "/c/{$this->community->slug}/channels/{$chat->id}/role-pick";
        $items = [['emoji' => '🔥', 'role_id' => $tank->id], ['emoji' => '❤️', 'role_id' => $healer->id]];
        $this->actingAs($fan)->postJson($url, ['text' => 'Обирайте', 'items' => $items])->assertForbidden();
        $id = $this->actingAs($this->owner)->postJson($url, ['text' => 'Обирайте роль', 'items' => $items])->assertCreated()->json('id');

        app(CommunityChannels::class)->open($chat->refresh(), $fan);
        $has = fn (CommunityRole $r) => DB::table('community_role_user')->where('community_role_id', $r->id)->where('user_id', $fan->id)->exists();
        $react = fn (string $emoji) => $this->actingAs($fan)->postJson("/messages/{$chat->conversation_id}/messages/{$id}/react", ['emoji' => $emoji]);
        $react('🔥')->assertOk()->assertJsonPath('message.role_pick.0.name', 'Танк');
        $this->assertTrue($has($tank));
        $react('❤️')->assertOk();
        $this->assertFalse($has($tank));
        $this->assertTrue($has($healer));
        $react('❤️')->assertOk();
        $this->assertFalse($has($healer));

        // Роль отримала права — реакція її вже не дає; перейменована — оновлюється в повідомленні.
        $this->actingAs($this->owner)->putJson("/c/{$this->community->slug}/roles/{$healer->id}", ['name' => 'Медик'])->assertOk();
        $this->assertSame('Медик', Message::query()->findOrFail($id)->meta['role_pick'][1]['name']);
        $this->actingAs($this->owner)->putJson("/c/{$this->community->slug}/roles/{$tank->id}", ['permissions' => ['announce']])->assertOk();
        $react('🔥')->assertOk();
        $this->assertFalse($has($tank));
        $this->actingAs($this->owner)->postJson($url, ['text' => 'Ще', 'items' => [['emoji' => '🔥', 'role_id' => $tank->id]]])->assertStatus(422);
    }

    public function test_role_mention_notifies_only_people_who_see_channel(): void
    {
        Notification::fake();
        [$sender, $inside, $outside] = [$this->member(), $this->member(), $this->member()];
        $role = $this->role('Рейд 25', ['mentionable' => true]);
        $quiet = $this->role('Тихі');
        foreach ([$inside, $outside, $sender] as $u) {
            DB::table('community_role_user')->insert(['community_role_id' => $role->id, 'user_id' => $u->id, 'created_at' => now()]);
        }
        DB::table('community_role_user')->insert(['community_role_id' => $quiet->id, 'user_id' => $inside->id, 'created_at' => now()]);
        $chat = $this->channel('text', ['is_private' => true, 'members' => [$sender->id, $inside->id]]);
        app(CommunityChannels::class)->open($chat, $sender);

        $this->actingAs($sender)->postJson("/messages/{$chat->conversation_id}", ['body' => 'Збір о 20:00, @рейд-25!'])->assertSuccessful();
        Notification::assertSentTo($inside, Mention::class, fn (Mention $n) => $n->role === 'Рейд 25');
        Notification::assertNotSentTo($outside, Mention::class);
        Notification::assertNotSentTo($sender, Mention::class);

        // Роль без позначки кличе лише керівник.
        $this->actingAs($sender)->postJson("/messages/{$chat->conversation_id}", ['body' => '@тихі гей'])->assertSuccessful();
        Notification::assertSentToTimes($inside, Mention::class, 1);
        app(CommunityChannels::class)->open($chat, $this->owner);
        $this->actingAs($this->owner)->postJson("/messages/{$chat->conversation_id}", ['body' => '@тихі гей'])->assertSuccessful();
        Notification::assertSentToTimes($inside, Mention::class, 2);
        $this->actingAs($sender)->getJson("/messages/{$chat->conversation_id}")->assertSuccessful();
    }

    public function test_every_template_creates_channels_and_roles(): void
    {
        $templates = $this->actingAs($this->owner)->getJson('/community-templates')->assertOk()->json('templates');
        $this->assertCount(5, $templates);
        foreach ($templates as $t) {
            $this->assertArrayHasKey($t['category'], Community::CATEGORIES);
            $owner = User::factory()->create();
            $this->actingAs($owner)->post('/communities', ['name' => 'За шаблоном '.$t['key'], 'type' => 'group', 'category' => $t['category'], 'privacy' => 'open', 'template' => $t['key']])->assertRedirect();
            $community = Community::query()->where('owner_id', $owner->id)->firstOrFail();
            $this->assertSame(count($t['channels']), $community->channels()->count());
            $this->assertSame(count($t['roles']), CommunityRole::query()->where('community_id', $community->id)->count());
            // Стартові канали не додаються поверх шаблону.
            $this->actingAs($owner)->get("/c/{$community->slug}/channels")->assertRedirect();
            $this->assertSame(count($t['channels']), $community->channels()->count());
        }
    }

    public function test_poll_option_images_keep_their_numbers(): void
    {
        Storage::fake('public');
        $this->actingAs($this->owner)->post('/posts', [
            'visibility' => 'public',
            'poll' => ['question' => 'Який логотип?', 'options' => ['Перший', 'Другий'], 'images' => [1 => UploadedFile::fake()->image('b.png', 300, 200)]],
        ])->assertRedirect();
        $post = Post::query()->latest('id')->firstOrFail();
        $first = $post->poll()->firstOrFail()->options()->firstOrFail();
        $this->actingAs($this->owner)->postJson("/posts/{$post->id}/poll", ['option_id' => $first->id])->assertOk()
            ->assertJsonPath('options.0.image', null)->assertJsonPath('options.1.label', 'Другий');
        $path = $post->poll()->firstOrFail()->options()->where('position', 1)->value('image_path');
        Storage::disk('public')->assertExists($path);
    }

    private function meetup(int $days = 5, int $price = 5000, ?int $capacity = null): CommunityEvent
    {
        return CommunityEvent::query()->create([
            'community_id' => $this->community->id, 'user_id' => $this->owner->id, 'title' => 'LAN у Києві', 'kind' => 'meetup', 'address' => 'Київ',
            'starts_at' => now()->addDays($days), 'ticket_price' => $price, 'capacity' => $capacity,
        ]);
    }

    public function test_paid_ticket_buy_refund_and_payout(): void
    {
        $this->ticketsOn();
        [$a, $b, $poor] = [$this->member(), $this->member(), $this->member()];
        app(Wallet::class)->credit($a, 20000, 'topup', 'Поповнення');
        app(Wallet::class)->credit($b, 20000, 'topup', 'Поповнення');
        $event = $this->meetup(capacity: 2);
        $url = "/c/{$this->community->slug}/events/{$event->id}";

        $this->actingAs($a)->postJson("{$url}/meetup/register")->assertStatus(422);
        $this->actingAs($a)->postJson("{$url}/meetup/register", ['price' => 100])->assertStatus(422);
        $this->actingAs($a)->postJson("{$url}/rsvp", ['status' => 'going'])->assertStatus(422);
        $this->actingAs($poor)->postJson("{$url}/meetup/register", ['price' => 5000])->assertStatus(422);
        $this->assertDatabaseMissing('community_event_rsvps', ['user_id' => $poor->id]);
        // Застосунок не продає (правила Google Play).
        $this->withToken(app(ApiTokens::class)->issue($a, 'android'))->postJson("/api/v1/site{$url}/meetup/register", ['price' => 5000])->assertStatus(422)->assertJsonPath('message', 'У застосунку платні квитки не продаються.');
        $this->flushHeaders();

        $this->actingAs($a)->postJson("{$url}/meetup/register", ['price' => 5000])->assertOk();
        $this->actingAs($a)->postJson("{$url}/meetup/register", ['price' => 5000])->assertOk();
        $this->assertSame(15000, (int) $a->fresh()->balance);
        $this->actingAs($b)->postJson("{$url}/meetup/register", ['price' => 5000])->assertOk();
        $this->assertSame(0, (int) $this->owner->fresh()->balance);

        // Повернення до доби — повне.
        $this->actingAs($b)->deleteJson("{$url}/meetup/register")->assertOk();
        $this->assertSame(20000, (int) $b->fresh()->balance);

        // Менше ніж за добу повернути не можна; подію після початку не видалити.
        $this->travelTo($event->starts_at->copy()->subHours(3));
        $this->actingAs($a)->deleteJson("{$url}/meetup/register")->assertStatus(422);
        $this->travelTo($event->starts_at->copy()->addHours(20));
        $this->assertSame(0, app(EventTickets::class)->settleDue());
        $this->actingAs($this->owner)->deleteJson($url)->assertStatus(422);

        $this->travelTo($event->starts_at->copy()->addDays(2));
        $this->assertSame(1, app(EventTickets::class)->settleDue());
        $this->assertSame(0, app(EventTickets::class)->settleDue());
        $this->assertSame(4500, (int) $this->owner->fresh()->balance);
        $this->assertSame(500, (int) $event->fresh()->tickets_fee);
    }

    public function test_cancelled_event_and_deleted_community_refund_everyone(): void
    {
        $this->ticketsOn();
        $fan = $this->member();
        app(Wallet::class)->credit($fan, 10000, 'topup', 'Поповнення');
        [$one, $two] = [$this->meetup(), $this->meetup()];
        foreach ([$one, $two] as $event) {
            $this->actingAs($fan)->postJson("/c/{$this->community->slug}/events/{$event->id}/meetup/register", ['price' => 5000])->assertOk();
        }
        $this->assertSame(0, (int) $fan->fresh()->balance);
        $this->actingAs($this->owner)->delete("/c/{$this->community->slug}/events/{$one->id}")->assertRedirect();
        $this->assertSame(5000, (int) $fan->fresh()->balance);
        $this->actingAs($this->owner)->delete("/c/{$this->community->slug}", ['confirm' => $this->community->slug])->assertRedirect();
        $this->assertSame(10000, (int) $fan->fresh()->balance);
    }

    public function test_paid_events_are_off_until_admin_turns_them_on(): void
    {
        $body = ['title' => 'LAN', 'kind' => 'meetup', 'address' => 'Львів', 'starts_at' => now()->addWeek()->toIso8601String(), 'ticket_price' => 5000];
        $this->actingAs($this->owner)->postJson("/c/{$this->community->slug}/events", $body)->assertNotFound();
        $this->ticketsOn();
        $this->actingAs($this->owner)->post("/c/{$this->community->slug}/events", $body)->assertRedirect();
        $this->assertSame(5000, (int) CommunityEvent::query()->latest('id')->value('ticket_price'));
    }
}
