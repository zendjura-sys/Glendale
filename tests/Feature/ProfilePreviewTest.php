<?php

namespace Tests\Feature;

use App\Http\Middleware\HandleInertiaRequests;
use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\Post;
use App\Models\ProfileVisit;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\FriendshipService;
use App\Services\Profile\ProfilePreview;
use App\Services\Profile\ProfileShowcase;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;
use Tests\TestCase;

class ProfilePreviewTest extends TestCase
{
    use RefreshDatabase;

    /**
     * Сторінка з усіма блоками, разом з відкладеними, — без спільних даних сайту (меню, лічильники, «хто я»).
     *
     * @return array<string, mixed>
     */
    private function page(string $url): array
    {
        $response = $this->get($url, ['X-Inertia' => 'true', 'X-Inertia-Partial-Component' => 'profile/show', 'X-Requested-With' => 'XMLHttpRequest', 'X-Inertia-Version' => (string) app(HandleInertiaRequests::class)->version(request())])->assertOk();

        return Arr::except((array) $response->json('props'), array_keys(Inertia::getShared()));
    }

    /** @return array{User, array<string, User|null>} власник зі сховищами різної видимості й справжні глядачі */
    private function people(bool $private): array
    {
        $this->freezeTime();
        $owner = User::factory()->create([
            'is_private' => $private, 'about' => 'Про мене', 'city' => 'Львів', 'birthday' => '1995-05-05', 'website' => 'https://example.com',
            'last_seen_at' => now(), 'message_privacy' => User::MESSAGES_FRIENDS,
            'preferences' => ['presence' => 'invisible', 'invisible_except' => 'close', 'wishlist_visibility' => 'friends', 'show_visitors' => true],
        ]);
        [$member, $friend, $close] = User::factory()->count(3)->create()->all();
        foreach ([$friend, $close] as $person) {
            app(FriendshipService::class)->request($person, $owner);
            app(FriendshipService::class)->accept($owner, $person);
        }
        $owner->mergePref(['close_friends' => [$close->id]]);
        $blocks = array_slice(ProfileShowcase::BLOCKS, 0, 6);
        app(ProfileShowcase::class)->save($owner, $blocks, [$blocks[0] => 'friends', $blocks[1] => 'close', $blocks[2] => 'friends']);

        foreach ([Post::VISIBILITY_PUBLIC, Post::VISIBILITY_FRIENDS, Post::VISIBILITY_PRIVATE] as $visibility) {
            Post::factory()->create(['author_id' => $owner->id, 'wall_type' => 'user', 'wall_id' => $owner->id, 'visibility' => $visibility]);
        }
        foreach ([PhotoAlbum::PRIVACY_PUBLIC, PhotoAlbum::PRIVACY_FRIENDS] as $privacy) {
            $album = PhotoAlbum::query()->forceCreate(['owner_type' => 'user', 'owner_id' => $owner->id, 'title' => $privacy, 'privacy' => $privacy]);
            Photo::query()->forceCreate(['album_id' => $album->id, 'user_id' => $owner->id, 'path' => "photos/{$privacy}.jpg", 'width' => 10, 'height' => 10, 'size' => 10]);
        }

        return [$owner->refresh(), [ProfilePreview::GUEST => null, ProfilePreview::MEMBER => $member, ProfilePreview::FRIEND => $friend, ProfilePreview::CLOSE => $close]];
    }

    public function test_preview_equals_what_a_real_viewer_gets(): void
    {
        foreach ([false, true] as $private) {
            [$owner, $viewers] = $this->people($private);
            $seen = [];
            foreach ($viewers as $kind => $viewer) {
                Auth::forgetGuards();
                $this->app['session']->flush();
                $real = $viewer ? $this->actingAs($viewer)->page("/{$owner->username}") : $this->page("/{$owner->username}");
                $preview = $this->actingAs($owner)->page("/{$owner->username}?as={$kind}");
                $this->assertSame($owner->id, Auth::id(), 'Після перегляду людина лишається собою.');
                $this->assertEquals($real, $preview, "Перегляд «{$kind}» не збігається зі справжнім".($private ? ' (закритий профіль)' : ''));
                $seen[$kind] = [count($preview['posts']['data']), $preview['stats']['photos'], $preview['profile']['is_online'], $preview['canSeeContent']];
                if ($viewer === null) {
                    continue;
                }
                foreach (["/u/{$owner->username}/social", "/{$owner->username}/tab/activity", "/{$owner->username}/tab/wishlist"] as $url) {
                    $real = $this->actingAs($viewer)->getJson($url);
                    $preview = $this->actingAs($owner)->getJson("{$url}?as={$kind}");
                    $this->assertSame($real->status(), $preview->status(), $url);
                    $this->assertEquals(Arr::except((array) $real->json(), 'trace'), Arr::except((array) $preview->json(), 'trace'), "{$url} · {$kind}");
                }
                $token = fn (User $u) => ['Authorization' => 'Bearer '.app(ApiTokens::class)->issue($u, 'Test')];
                $real = $this->getJson("/api/v1/users/{$owner->username}", $token($viewer))->assertOk()->json();
                $preview = $this->getJson("/api/v1/users/{$owner->username}?as={$kind}", $token($owner))->assertOk()->json();
                $this->assertEquals($real['user'], $preview['user']);
                $this->assertEquals($real['posts']['data'], $preview['posts']['data']);
            }
            // Самі рівні теж різні — інакше порівняння нічого не доводить.
            $this->assertSame($private
                ? ['guest' => [0, 1, false, false], 'member' => [0, 1, false, false], 'friend' => [2, 2, false, true], 'close' => [2, 2, true, true]]
                : ['guest' => [1, 1, false, true], 'member' => [1, 1, false, true], 'friend' => [2, 2, false, true], 'close' => [2, 2, true, true]], $seen);
        }
    }

    public function test_only_own_page_only_reading_and_no_visit(): void
    {
        [$owner, $viewers] = $this->people(false);
        ProfileVisit::query()->delete();
        $this->actingAs($owner)->page("/{$owner->username}?as=member");
        $this->assertSame(0, ProfileVisit::query()->count());

        // Чужа сторінка з ?as= — звичайна сторінка.
        $page = $this->actingAs($viewers['member'])->page("/{$owner->username}?as=friend");
        $this->assertSame('none', $page['relation']);
        $this->assertSame('self', $this->actingAs($owner)->page("/{$owner->username}?as=boss")['relation']);
        $this->assertSame(1, ProfileVisit::query()->count());

        // Гість у застосунку.
        $token = ['Authorization' => 'Bearer '.app(ApiTokens::class)->issue($owner, 'Test')];
        $this->getJson("/api/v1/site/u/{$owner->username}?as=guest", $token)->assertOk()->assertJsonPath('relation', 'none')->assertJsonCount(1, 'posts.data');
        $this->getJson("/api/v1/users/{$owner->username}?as=guest", $token)->assertOk()->assertJsonCount(1, 'posts.data');
    }
}
