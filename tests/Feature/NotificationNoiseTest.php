<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Mail\SocialActivityMail;
use App\Models\Post;
use App\Models\PushDevice;
use App\Models\User;
use App\Notifications\FriendPlaying;
use App\Notifications\Mention;
use App\Notifications\PostInteraction;
use App\Services\Messenger;
use App\Services\Push\FcmClient;
use App\Services\Push\PushNotifier;
use App\Support\Mail\ActivityMailer;
use App\Support\NotifyPrefs;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

/** Менше зайвого: схоже зливається, прочитане не повторюється на телефоні, лист — один і лише про непобачене. */
class NotificationNoiseTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** @return list<SendPushNotification> */
    private function pushes(): array
    {
        return Bus::dispatched(SendPushNotification::class)->all();
    }

    private function phone(User $user): void
    {
        $this->mock(FcmClient::class, fn ($m) => $m->shouldReceive('configured')->andReturn(true));
        PushDevice::query()->create(['user_id' => $user->id, 'token' => 'phone-'.$user->id, 'token_hash' => hash('sha256', 'phone-'.$user->id), 'platform' => 'android', 'local_render' => true]);
    }

    public function test_similar_notices_become_one_line(): void
    {
        Bus::fake([SendPushNotification::class]);
        $author = User::factory()->create();
        $this->phone($author);
        $post = Post::factory()->create(['author_id' => $author->id]);
        $people = User::factory()->count(3)->create();
        foreach ($people as $person) {
            $author->notify(new PostInteraction(PostInteraction::SHARE, $person, $post));
        }
        $this->assertSame(1, NotifyPrefs::unreadCount($author));
        // Нічого не видалено: попередні рядки сховано.
        $this->assertSame(3, $author->notifications()->count());
        $row = NotifyPrefs::visible($author->unreadNotifications())->sole();
        $this->assertSame('3 людини поділилися вашим записом', $row->data['text']);
        $this->assertSame(3, $row->data['count']);
        $this->assertCount(1, $this->pushes());

        // Інший запис — інше сповіщення; те саме від тієї самої людини — без повтору.
        $author->notify(new PostInteraction(PostInteraction::SHARE, $people[0], Post::factory()->create(['author_id' => $author->id])));
        $author->notify(new PostInteraction(PostInteraction::SHARE, $people[0], $post));
        $this->assertSame(2, NotifyPrefs::unreadCount($author));

        // «Зараз грає» — лише останнє, з тією самою міткою для шторки.
        $author->notify(new FriendPlaying($people[0]));
        $author->notify(new FriendPlaying($people[0]));
        $this->assertSame(3, NotifyPrefs::unreadCount($author));
        $tags = collect($this->pushes())->filter(fn ($p) => $p->data['kind'] === 'friend_playing')->pluck('tag');
        $this->assertCount(2, $tags);
        $this->assertCount(1, $tags->unique());
    }

    public function test_quiet_hours_keep_the_bell_but_stay_silent(): void
    {
        Bus::fake([SendPushNotification::class]);
        $user = User::factory()->create();
        $this->phone($user);
        $user->mergePref(['quiet_enabled' => true, 'quiet_from' => '23:00', 'quiet_to' => '08:00']);
        // 21:30 UTC — це 23:30 у Києві взимку.
        Carbon::setTestNow('2026-12-10 21:30:00');
        $user->notify(new Mention(User::factory()->create(), '/feed', 'привіт'));
        $this->assertSame(1, NotifyPrefs::unreadCount($user));
        $this->assertCount(0, $this->pushes());
    }

    public function test_phone_waits_while_the_person_is_at_the_desk_and_skips_what_is_read(): void
    {
        Bus::fake([SendPushNotification::class]);
        $user = User::factory()->create();
        $friend = User::factory()->create();
        $this->phone($user);
        Cache::put(PushNotifier::deskKey($user->id), true, 120);
        $user->notify(new Mention($friend, '/feed', 'привіт'));
        $push = $this->pushes()[0];
        $this->assertSame(PushNotifier::DESK_PAUSE, $push->delay);

        $user->unreadNotifications()->update(['read_at' => now()]);
        $fcm = $this->mock(FcmClient::class);
        $fcm->shouldNotReceive('send');
        $push->handle($fcm);
    }

    public function test_reading_a_chat_clears_the_phone_once(): void
    {
        Bus::fake([SendPushNotification::class]);
        $user = User::factory()->create();
        $friend = User::factory()->create();
        $this->phone($user);
        $messenger = app(Messenger::class);
        $chat = $messenger->direct($friend, $user);
        $message = $messenger->send($chat, $friend, 'привіт');
        $push = $this->pushes()[0];
        $this->assertSame('message', $push->data['type']);

        Cache::put(PushNotifier::shownKey($user->id, 'chat-'.$chat->id), true, 600);
        $messenger->markRead($chat->fresh(), $user, $message->id);
        $clear = collect($this->pushes())->last();
        $this->assertSame(['type' => 'read', 'tag' => 'chat-'.$chat->id], $clear->data);

        $count = count($this->pushes());
        $messenger->markRead($chat->fresh(), $user, $message->id);
        $this->assertCount($count, $this->pushes());

        $fcm = $this->mock(FcmClient::class);
        $fcm->shouldNotReceive('send');
        $push->handle($fcm);
    }

    public function test_one_letter_about_what_the_person_has_not_seen(): void
    {
        Mail::fake();
        Carbon::setTestNow('2026-12-10 10:00:00');
        $user = User::factory()->create(['last_seen_at' => now()->subHour()]);
        $olena = User::factory()->create();
        $post = Post::factory()->create(['author_id' => $user->id]);
        $user->notify(new PostInteraction(PostInteraction::COMMENT, $olena, $post, 'гарно'));
        $user->notify(new Mention($olena, '/feed', 'глянь'));
        $user->notify(new FriendPlaying($olena));

        // Одразу — нічого: людина ще може прочитати сама.
        $this->assertSame(0, app(ActivityMailer::class)->run());
        Carbon::setTestNow('2026-12-10 10:45:00');
        $this->assertSame(1, app(ActivityMailer::class)->run());
        Mail::assertQueued(SocialActivityMail::class, function (SocialActivityMail $mail) use ($olena) {
            $this->assertSame('2 нові сповіщення на GameCon', $mail->subjectLine);
            $this->assertCount(2, $mail->lines);
            $html = $mail->render();
            $this->assertStringContainsString(e($olena->name), $html);
            $this->assertStringContainsString('гарно', $html);

            return true;
        });

        // Не частіше ніж раз на 12 годин.
        $user->notify(new Mention($olena, '/posts/9', 'ще'));
        Carbon::setTestNow('2026-12-10 12:00:00');
        $this->assertSame(0, app(ActivityMailer::class)->run());

        // Хто заходив після сповіщення, листа не отримає.
        $here = User::factory()->create(['last_seen_at' => now()]);
        Carbon::setTestNow('2026-12-10 11:00:00');
        $here->notify(new Mention($olena, '/feed', 'привіт'));
        Carbon::setTestNow('2026-12-10 12:30:00');
        $this->assertSame(0, app(ActivityMailer::class)->run());
    }
}
