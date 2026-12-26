<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Адмінка → Відгуки Google Play: reviews.list і reviews.reply тим самим сервісним акаунтом, що й покупки. */
class PlayReviewsTest extends TestCase
{
    use RefreshDatabase;

    private int $status = 200;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    private function configure(): void
    {
        config(['services.google_play.url' => 'https://play.test']);
        openssl_pkey_export(openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]), $pem);
        app(SiteSettings::class)->putSecret('google_play_service_account', (string) json_encode([
            'type' => 'service_account', 'project_id' => 'gamecon-test', 'client_email' => 'play@gamecon-test.iam.gserviceaccount.com',
            'private_key' => $pem, 'token_uri' => 'https://oauth.test/token',
        ]));
        Http::fake(function (Request $request) {
            if ($request->url() === 'https://oauth.test/token') {
                return Http::response(['access_token' => 'ya29.test', 'expires_in' => 3600]);
            }
            if ($this->status !== 200) {
                return Http::response(['error' => ['code' => $this->status]], $this->status);
            }
            if ($request->method() === 'POST') {
                return Http::response(['result' => ['replyText' => $request['replyText'], 'lastEdited' => ['seconds' => (string) now()->timestamp, 'nanos' => 0]]]);
            }

            return isset($request->data()['token'])
                ? Http::response(['reviews' => [$this->review('third', 5, 'Чудово', now()->subDays(2)->timestamp)]])
                : Http::response([
                    'reviews' => [
                        $this->review('first', 2, "Вилітає\tПісля оновлення не відкривається чат", now()->subHour()->timestamp),
                        $this->review('second', 4, 'Добре', now()->subDay()->timestamp, now()->subHours(3)->timestamp),
                        $this->review('edited', 1, 'Знову зламалось', now()->subMinutes(5)->timestamp, now()->subHours(3)->timestamp),
                    ],
                    'tokenPagination' => ['nextPageToken' => 'page-2'],
                ]);
        });
    }

    /** @return array<string, mixed> */
    private function review(string $id, int $stars, string $text, int $at, ?int $replied = null): array
    {
        $comments = [['userComment' => ['text' => $text, 'lastModified' => ['seconds' => (string) $at, 'nanos' => 0], 'starRating' => $stars, 'reviewerLanguage' => 'uk', 'appVersionCode' => 70, 'appVersionName' => '1.2612.1.0']]];
        if ($replied !== null) {
            $comments[] = ['developerComment' => ['text' => 'Дякуємо!', 'lastModified' => ['seconds' => (string) $replied]]];
        }

        return ['reviewId' => $id, 'authorName' => 'Гравець', 'comments' => $comments];
    }

    public function test_admin_sees_reviews_and_filters_unanswered(): void
    {
        $this->configure();
        $this->actingAs(User::factory()->admin()->create())->get('/admin/play-reviews')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('admin/play-reviews')
                ->where('configured', true)->where('error', null)
                ->where('summary', ['total' => 4, 'unanswered' => 3, 'average' => 3])
                // Нові зверху; відгук, змінений після відповіді, знову чекає на неї.
                ->where('reviews.0.id', 'edited')->where('reviews.0.edited', true)
                ->where('reviews.1.id', 'first')->where('reviews.1.title', 'Вилітає')
                ->where('reviews.1.text', 'Після оновлення не відкривається чат')
                ->where('reviews.1.version', '1.2612.1.0')->where('reviews.1.language', 'uk')
                ->where('reviews.2.id', 'third')->has('reviews', 3));

        $this->get('/admin/play-reviews?show=all&stars=4')
            ->assertInertia(fn (Assert $page) => $page->has('reviews', 1)->where('reviews.0.reply.text', 'Дякуємо!'));

        // Обидві сторінки списку, один раз: друге відкриття бере кеш.
        Http::assertSent(fn (Request $r) => $r->method() === 'GET' && $r->url() === 'https://play.test/androidpublisher/v3/applications/online.gamecon.app/reviews?maxResults=100' && $r->hasHeader('Authorization', 'Bearer ya29.test'));
        Http::assertSentCount(3);
    }

    public function test_reply_goes_to_google_and_to_the_journal(): void
    {
        $this->configure();
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)->get('/admin/play-reviews')->assertOk();
        Log::spy();

        $this->post('/admin/play-reviews/reply', ['id' => 'first', 'text' => '  Виправили в новій версії.  '])->assertSessionHasNoErrors();

        Http::assertSent(fn (Request $r) => $r->method() === 'POST'
            && $r->url() === 'https://play.test/androidpublisher/v3/applications/online.gamecon.app/reviews/first:reply'
            && $r->data() === ['replyText' => 'Виправили в новій версії.']);
        Log::shouldHaveReceived('info')->withArgs(fn (string $message, array $context = []) => $message === 'admin: google play review reply' && $context['by'] === $admin->id && $context['review'] === 'first')->once();
        $this->get('/admin/play-reviews')->assertInertia(fn (Assert $page) => $page->where('summary.unanswered', 2));
    }

    public function test_reply_is_limited_to_350_characters(): void
    {
        $this->configure();
        $this->actingAs(User::factory()->admin()->create());
        $this->post('/admin/play-reviews/reply', ['id' => 'first', 'text' => str_repeat('ї', 351)])->assertSessionHasErrors('text');
        $this->post('/admin/play-reviews/reply', ['id' => 'first', 'text' => ' '])->assertSessionHasErrors('text');
        $this->post('/admin/play-reviews/reply', ['id' => '../first', 'text' => 'Дякуємо'])->assertSessionHasErrors('id');
        Http::assertNothingSent();
        $this->post('/admin/play-reviews/reply', ['id' => 'first', 'text' => str_repeat('ї', 350)])->assertSessionHasNoErrors();
    }

    public function test_api_limits_and_errors_keep_the_last_list(): void
    {
        $this->configure();
        $this->actingAs(User::factory()->admin()->create())->get('/admin/play-reviews')->assertOk();
        $this->status = 429;
        $this->post('/admin/play-reviews/refresh')->assertRedirect();
        Cache::forget('google_play.reviews');
        $this->get('/admin/play-reviews')->assertInertia(fn (Assert $page) => $page
            ->where('error', 'Google Play тимчасово обмежив запити. Спробуйте за годину.')->has('reviews', 3));

        $this->status = 404;
        $this->post('/admin/play-reviews/reply', ['id' => 'first', 'text' => 'Дякуємо'])->assertSessionHasErrors('text');
        $this->status = 403;
        $this->post('/admin/play-reviews/reply', ['id' => 'first', 'text' => 'Дякуємо'])->assertSessionHasErrors('text');
    }

    public function test_page_explains_setup_without_a_key(): void
    {
        Http::fake();
        $this->actingAs(User::factory()->admin()->create())->get('/admin/play-reviews')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('configured', false)->where('error', null)->where('reviews', []));
        $this->post('/admin/play-reviews/reply', ['id' => 'first', 'text' => 'Дякуємо'])->assertNotFound();
        Http::assertNothingSent();
    }

    public function test_only_admins_have_access(): void
    {
        $this->configure();
        $this->get('/admin/play-reviews')->assertRedirect();
        $this->actingAs(User::factory()->create())->get('/admin/play-reviews')->assertForbidden();
        $this->post('/admin/play-reviews/reply', ['id' => 'first', 'text' => 'Дякуємо'])->assertForbidden();
        Http::assertNothingSent();
    }
}
