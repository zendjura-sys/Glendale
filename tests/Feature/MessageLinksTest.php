<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Chat\LinkCards;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class MessageLinksTest extends TestCase
{
    use RefreshDatabase;

    public function test_link_becomes_the_same_card_whether_the_message_exists_or_not(): void
    {
        [$me, $friend, $stranger] = User::factory()->count(3)->create()->all();
        $messenger = app(Messenger::class);
        $chat = $messenger->direct($me, $friend);
        $secret = $messenger->send($chat, $me, 'Пароль від сейфа');
        $other = $messenger->direct($friend, $stranger);

        $real = $messenger->send($other, $friend, "глянь https://gamecon.online/messages/{$chat->id}?m={$secret->id}");
        $fake = $messenger->send($other, $friend, '/messages/99999?m=88888');

        $card = $real->meta['card'];
        $this->assertSame("/messages/{$chat->id}?m={$secret->id}", $card['href']);
        $this->assertSame('глянь', LinkCards::withoutLink($real->body, $card));
        $strip = fn (array $c) => array_diff_key($c, ['id' => 0, 'href' => 0]);
        $this->assertSame($strip($fake->meta['card']), $strip($card));
        $this->assertStringNotContainsString('Пароль', (string) json_encode($card, JSON_UNESCAPED_UNICODE));
        // Звичайний чат без номера повідомлення карткою не стає.
        $this->assertNull(app(LinkCards::class)->fromPath("/messages/{$chat->id}", $me));
    }

    public function test_outsider_sees_one_page_for_any_chat(): void
    {
        [$me, $friend, $stranger] = User::factory()->count(3)->create()->all();
        $messenger = app(Messenger::class);
        $chat = $messenger->direct($me, $friend);
        $message = $messenger->send($chat, $me, 'Привіт');

        $this->actingAs($me)->get("/messages/{$chat->id}?m={$message->id}")->assertOk();
        foreach (["/messages/{$chat->id}?m={$message->id}", "/messages/{$chat->id}?m=99999", '/messages/99999?m=1'] as $path) {
            $this->actingAs($stranger)->get($path)->assertForbidden()->assertInertia(fn (Assert $page) => $page
                ->component('error')->where('status', 403)->where('message', 'Цей чат відкривають лише його учасники.'));
        }
        $this->app['auth']->forgetGuards();
        $token = app(ApiTokens::class)->issue($stranger);
        foreach (["/api/v1/messages/{$chat->id}", '/api/v1/messages/99999', "/api/v1/site/messages/{$chat->id}/around/{$message->id}", '/api/v1/site/messages/99999/around/1'] as $path) {
            $this->withToken($token)->getJson($path)->assertNotFound()->assertJsonPath('message', 'Цей чат відкривають лише його учасники.');
        }
    }
}
