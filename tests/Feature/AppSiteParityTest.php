<?php

namespace Tests\Feature;

use App\Jobs\BuildDataExport;
use App\Models\BotReport;
use App\Models\BroadcastRecording;
use App\Models\Clan;
use App\Models\ClanLeagueMatch;
use App\Models\ClanLeagueSeason;
use App\Models\Community;
use App\Models\CommunityEvent;
use App\Models\DeveloperApp;
use App\Models\FamilyMember;
use App\Models\FamilyShift;
use App\Models\Friendship;
use App\Models\Game;
use App\Models\GameConfig;
use App\Models\GameGuide;
use App\Models\GameNightOption;
use App\Models\GtaServer;
use App\Models\Movie;
use App\Models\MovieList;
use App\Models\MovieSource;
use App\Models\PartyPost;
use App\Models\PartyTimeSlot;
use App\Models\PhotoAlbum;
use App\Models\Post;
use App\Models\QuestClaim;
use App\Models\Season;
use App\Models\StatusIncident;
use App\Models\TierList;
use App\Models\Tournament;
use App\Models\Track;
use App\Models\User;
use App\Models\VideoBackground;
use App\Services\Auth\ApiTokens;
use App\Services\Communities\CommunityChannels;
use App\Services\CommunityService;
use App\Services\Developer\OAuthServer;
use App\Services\Families\FamilyService;
use App\Services\FriendshipService;
use App\Services\Messenger;
use App\Services\Phones\PhoneNumbers;
use App\Services\Quests\SeasonPass;
use App\Support\Backgrounds;
use App\Support\Modules\ModuleManager;
use App\Support\Net\PublicUrl;
use App\Support\Plugins\Plugins;
use App\Support\Seasons;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Routing\Route as RoutingRoute;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Розділи сайту, які застосунок відкриває через міст /api/v1/site: ті самі контролери, відповіді — JSON. */
class AppSiteParityTest extends TestCase
{
    use RefreshDatabase;

    private function app_token(User $user): string
    {
        return app(ApiTokens::class)->issue($user, 'android');
    }

    public function test_app_sets_invisible_exceptions(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $this->withToken($token)->putJson('/api/v1/site/me/pause', ['duration' => '1h'])->assertOk();
        $this->withToken($token)->putJson('/api/v1/site/messages/folders/mute', ['folder' => 'Нема', 'duration' => 'on'])->assertNotFound();
        $this->withToken($token)->getJson('/api/v1/site/notifications/snoozed')->assertOk()->assertJsonPath('items', []);
        $this->withToken($token)->putJson('/api/v1/site/messages/0/sound', ['sound' => 'soft'])->assertNotFound()->assertJsonMissing(['message' => 'The route could not be found.']);
        $this->withToken($token)->putJson('/api/v1/site/me/presence', ['presence' => 'invisible', 'invisible_except' => 'family'])
            ->assertOk()->assertJsonPath('invisible_except', 'family');
        $this->withToken($token)->getJson('/api/v1/me')
            ->assertJsonPath('user.presence_choice', 'invisible')->assertJsonPath('user.invisible_except', 'family');
    }

    public function test_data_saver_turns_on_by_itself_on_mobile_network_unless_disabled(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $this->withToken($token)->getJson('/api/v1/me')->assertJsonPath('user.prefs.data_saver_auto', true);
        $this->withToken($token)->patchJson('/api/v1/site/settings/data-saver', ['data_saver_auto' => false])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/me')
            ->assertJsonPath('user.prefs.data_saver_auto', false)->assertJsonPath('user.prefs.data_saver', false);
        $this->actingAs($user->refresh())->patch('/settings/data-saver', ['data_saver' => true])->assertRedirect();
        $this->assertTrue($user->refresh()->pref('data_saver'));
        $this->assertFalse($user->pref('data_saver_auto'));
    }

    public function test_app_saves_lobby_layout(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $layout = [['key' => 'contacts', 'size' => 'full'], ['key' => 'pulse', 'size' => 'half']];
        $this->withToken($token)->putJson('/api/v1/site/settings/home-layout', ['layout' => $layout])->assertOk()->assertJsonPath('layout', $layout);
        $this->withToken($token)->getJson('/api/v1/me')->assertJsonPath('user.home_layout', $layout);
    }

    public function test_app_and_site_get_lobby_now(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->getJson('/me/now')->assertOk()->assertJsonStructure(['shifts', 'chats', 'achievements']);
        $this->withToken($this->app_token($user))->getJson('/api/v1/site/me/now')->assertOk()->assertJsonPath('shifts', [])->assertJsonPath('chats', []);
    }

    public function test_header_buttons_have_defaults_and_can_be_chosen(): void
    {
        $user = User::factory()->create();
        $this->withToken($this->app_token($user))->getJson('/api/v1/me')->assertJsonPath('user.header_tabs', ['messages', 'music', 'friends']);
        $this->actingAs($user)->put('/settings/navigation/header', ['header' => ['photos', 'games', 'communities']])->assertRedirect();
        $this->assertSame(['photos', 'games', 'communities'], $user->fresh()->pref('header_tabs'));
        $this->actingAs($user)->put('/settings/navigation/header', ['header' => ['hack']])->assertSessionHasErrors('header.0');
        $this->actingAs($user)->put('/settings/navigation/header', ['header' => ['feed', 'messages', 'music', 'photos']])->assertSessionHasErrors('header');
        $this->withToken($this->app_token($user))->putJson('/api/v1/site/settings/navigation/header', ['header' => []])->assertSuccessful();
        $this->withToken($this->app_token($user))->getJson('/api/v1/me')->assertJsonPath('user.header_tabs', ['messages', 'music', 'friends']);
    }

    public function test_app_and_site_rate_game_guides(): void
    {
        [$author, $reader] = User::factory()->count(2)->create();
        $game = Game::query()->create(['name' => 'Celeste', 'slug' => 'celeste', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $guide = GameGuide::query()->create(['game_id' => $game->id, 'user_id' => $author->id, 'title' => 'Гайд', 'body' => 'Текст гайду для гри.']);
        $this->withToken($this->app_token($reader))->postJson("/api/v1/site/games/celeste/guides/{$guide->id}/vote", ['helpful' => true])->assertOk()->assertJsonPath('helpful', 1);
        $this->actingAs($reader)->postJson("/games/celeste/guides/{$guide->id}/vote", ['helpful' => null])->assertOk()->assertJsonPath('helpful', 0);
    }

    public function test_app_and_site_get_parental_control(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->getJson('/settings/parental')->assertOk()->assertJsonPath('children', []);
        $this->withToken($this->app_token($user))->getJson('/api/v1/site/settings/parental')->assertOk()->assertJsonPath('parents', []);
    }

    public function test_app_and_site_share_the_privacy_check(): void
    {
        $user = User::factory()->create(['is_private' => false]);
        $this->withToken($this->app_token($user))->putJson('/api/v1/site/settings/privacy-check', ['private' => true])->assertOk()
            ->assertJsonPath('groups.0.cards.0.controls.0.value', true);
        $this->withToken($this->app_token($user))->getJson('/api/v1/site/settings/privacy-check')->assertOk()->assertJsonPath('groups.0.key', 'page');
        $this->actingAs($user->refresh())->getJson('/settings/privacy-check')->assertOk()->assertJsonPath('groups.0.cards.0.controls.0.value', true);
    }

    public function test_app_bridge_has_report_drafts_server_partnership_and_pc_chat_overlay(): void
    {
        $routes = collect(Route::getRoutes()->getRoutes())->map(fn (RoutingRoute $r) => $r->methods()[0].' '.$r->uri());
        foreach ([
            'PUT api/v1/site/f/{family}/decline-replies',
            'PUT api/v1/site/clans/{clan}/decline-replies',
            'GET api/v1/site/f/{family}/rally',
            'POST api/v1/site/f/{family}/rally',
            'POST api/v1/site/f/{family}/rally/{rally}/reply',
            'POST api/v1/site/f/{family}/rally/{rally}/close',
            'GET api/v1/site/pc/chat-overlay',
            'GET api/v1/site/posts/{post}/coauthor',
            'POST api/v1/site/posts/{post}/coauthor',
            'POST api/v1/site/posts/{post}/coauthor/accept',
            'DELETE api/v1/site/posts/{post}/coauthor',
            'GET api/v1/site/messages/{conversation}/exports',
            'POST api/v1/site/messages/{conversation}/exports',
            'GET api/v1/site/messages/exports/{export}',
            'POST api/v1/site/voice/rooms/{room}/guest-link',
            'DELETE api/v1/site/voice/rooms/{room}/guest-link',
            'DELETE api/v1/site/voice/rooms/{room}/guests/{guest}',
            'GET api/v1/site/pc/remote',
            'POST api/v1/site/pc/remote/beat',
            'POST api/v1/site/pc/remote/launch',
            'GET api/v1/site/pc/remote/commands/{command}',
            'POST api/v1/site/pc/remote/commands/{command}',
            'DELETE api/v1/site/pc/remote/{device}',
            'GET api/v1/site/pc/copies',
            'PUT api/v1/site/pc/copies',
            'DELETE api/v1/site/pc/copies/{device}',
            'POST api/v1/site/f/{family}/reports/drafts',
            'POST api/v1/site/f/{family}/reports/drafts/{draft}',
            'DELETE api/v1/site/f/{family}/reports/drafts/{draft}',
            'GET api/v1/site/f/{family}/reports/drafts/{draft}/shots/{shot}',
            'DELETE api/v1/site/f/{family}/reports/drafts/{draft}/shots/{shot}',
            'POST api/v1/site/servers/{server}/slot',
            'POST api/v1/site/servers/{server}/schedule',
            'POST api/v1/site/servers/{server}/schedule/alerts',
            'PUT api/v1/site/servers/{server}/schedule/{schedule}',
            'DELETE api/v1/site/servers/{server}/schedule/{schedule}',
            'PATCH api/v1/site/settings/social/path/{path}',
            'DELETE api/v1/site/servers/{server}/slot',
            'POST api/v1/site/absence/{kind}/{id}',
            'DELETE api/v1/site/absence/{kind}/{id}',
            'PUT api/v1/site/absence/{kind}/{id}/limit',
            'GET api/v1/site/day-card',
            'GET api/v1/site/day-card/{style}.jpg',
            'POST api/v1/site/undo',
            'POST api/v1/site/servers/{server}/partnership',
            'DELETE api/v1/site/servers/{server}/partnership',
            'POST api/v1/site/servers/{server}/news',
            'DELETE api/v1/site/servers/{server}/news/{news}',
        ] as $route) {
            $this->assertTrue($routes->contains($route), "Немає в мосту: {$route}");
        }
    }

    public function test_app_bridge_has_music_jam(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/music/jam')->assertOk();
        $this->withToken($token)->putJson('/api/v1/site/music/jam', ['auto_invite' => true])->assertOk();
    }

    public function test_app_bridge_has_bots(): void
    {
        $routes = collect(Route::getRoutes()->getRoutes())->map(fn ($r) => $r->methods()[0].' '.$r->uri());
        foreach (['GET api/v1/site/bots', 'GET api/v1/site/bots/installed', 'GET api/v1/site/bots/{client}/install', 'POST api/v1/site/bots/{client}/install', 'DELETE api/v1/site/bot-installs/{install}',
            'GET api/v1/site/messages/{conversation}/commands', 'GET api/v1/site/messages/{conversation}/messages/{message}/reactions', 'GET api/v1/site/posts/{post}/reactions', 'GET api/v1/site/posts/{post}/history', 'POST api/v1/site/messages/{conversation}/commands/{command}', 'POST api/v1/site/messages/components/{message}', 'PUT api/v1/site/messages/{conversation}/bot'] as $route) {
            $this->assertTrue($routes->contains($route), $route);
        }
        $user = User::factory()->create();
        $this->withToken($this->app_token($user))->getJson('/api/v1/site/bots/installed?type=user&id='.$user->id)->assertOk()->assertJsonPath('can_manage', true);
    }

    public function test_app_bridge_has_party_group_three(): void
    {
        $routes = collect(Route::getRoutes()->getRoutes())->map(fn ($r) => $r->methods()[0].' '.$r->uri());
        foreach ([
            'POST party/start', 'POST friends/{user}/call', 'GET party/hub', 'GET party/play-now', 'POST party/play-now', 'DELETE party/play-now', 'PUT party/hours',
            'POST party/trainings', 'POST party/trainings/{training}/checkin', 'POST party/challenges', 'POST party/challenges/{challenge}/score',
            'POST party/friends-playing/{game}', 'PUT party/nearby', 'GET party/finder/steam', 'POST party/finder', 'PUT party/recruit',
            'GET party/recruits', 'POST party/recruits/{player}', 'POST party/boards', 'POST party/boards/{board}/image', 'GET party/boards/{board}/image', 'GET party/boards/{board}', 'POST party/boards/{board}/strokes',
            'GET party/{party}/extras', 'POST party/{party}/pass', 'PUT party/{party}/repeat', 'PUT party/{party}/summary-consent',
            'POST party/{party}/summary', 'POST party/{party}/review/{mate}', 'PUT settings/game-accounts', 'GET u/{user}/player-card',
        ] as $route) {
            $this->assertTrue($routes->contains($route), $route);
            $this->assertTrue($routes->contains(str_replace(' ', ' api/v1/site/', $route)), 'bridge: '.$route);
        }
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/party/hub')->assertOk()->assertJsonStructure(['play_now', 'hours', 'trainings', 'challenges', 'accounts']);
    }

    public function test_app_bridge_has_episode_talk(): void
    {
        $routes = collect(Route::getRoutes()->getRoutes())->map(fn ($r) => $r->methods()[0].' '.$r->uri());
        foreach (['GET cinema/{movie}/episodes/{season}/{episode}/talk', 'POST cinema/{movie}/episodes/{season}/{episode}/rate', 'POST cinema/{movie}/episodes/{season}/{episode}/comments', 'GET cinema/{movie}/episodes/{season}/{episode}/live', 'POST cinema/{movie}/episodes/{season}/{episode}/live', 'GET cinema/waiting', 'POST cinema/{movie}/waiting', 'GET cinema/nights', 'POST cinema/nights', 'POST cinema/nights/{night}/vote', 'POST cinema/nights/{night}/start', 'POST cinema/lists/{list}/members', 'POST photos/upload', 'POST photos/sort', 'POST photos/sort/apply', 'POST search/screenshot', 'GET photos/duplicates', 'GET photos/map', 'PUT settings/parental/{link}/pin', 'GET settings/security-check', 'POST settings/security/not-me', 'GET settings/trusted-friends', 'PUT settings/trusted-friends', 'GET recovery/vouch/{recovery}', 'POST recovery/vouch/{recovery}', 'GET play-balance', 'PUT play-balance', 'POST f/{family}/shifts/{shift}/check-in', 'POST f/{family}/shifts/{shift}/check-out'] as $route) {
            $this->assertTrue($routes->contains($route));
            $this->assertTrue($routes->contains(str_replace(' ', ' api/v1/site/', $route)));
        }
    }

    public function test_app_bridge_has_plus_household(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->getJson('/plus/household')->assertOk()->assertJsonPath('until', null);
        $this->withToken($this->app_token($user))->getJson('/api/v1/site/plus/household')->assertOk()->assertJsonPath('max', 4);
        $this->withToken($this->app_token($user))->getJson('/api/v1/site/plus/gift-targets')->assertOk()->assertJsonStructure(['friends', 'families', 'clans']);
    }

    public function test_app_bridge_has_day_recap_and_clip_showcase(): void
    {
        $routes = collect(Route::getRoutes()->getRoutes())->map(fn ($r) => $r->methods()[0].' '.$r->uri());
        foreach (['GET day-recap', 'POST day-recap/hide', 'GET profile/clips', 'PUT profile/clips', 'PATCH moments/{moment}/visibility'] as $route) {
            $this->assertTrue($routes->contains($route), $route);
            $this->assertTrue($routes->contains(str_replace(' ', ' api/v1/site/', $route)), 'bridge: '.$route);
        }
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $this->withToken($token)->getJson('/api/v1/site/profile/clips')->assertOk()->assertJsonStructure(['max', 'pinned', 'clips']);
        $this->withToken($token)->getJson('/api/v1/site/u/'.$user->username)->assertOk()->assertJsonPath('clipShowcase', []);
    }

    public function test_app_bridge_has_match_predictions(): void
    {
        $routes = collect(Route::getRoutes()->getRoutes())->map(fn ($r) => $r->methods()[0].' '.$r->uri());
        $this->assertTrue($routes->contains('POST tournaments/{tournament}/matches/{match}/predict'));
        $this->assertTrue($routes->contains('POST api/v1/site/tournaments/{tournament}/matches/{match}/predict'));
    }

    public function test_app_and_site_get_community_quiz(): void
    {
        $owner = User::factory()->create();
        $community = app(CommunityService::class)->create($owner, ['name' => 'Квіз', 'type' => 'group', 'privacy' => 'open', 'wall' => 'open', 'category' => 'games']);
        $this->actingAs($owner)->getJson("/c/{$community->slug}/quiz")->assertOk()->assertJsonPath('quiz', null)->assertJsonPath('can_host', true);
        $this->withToken($this->app_token($owner))->getJson("/api/v1/site/c/{$community->slug}/quiz")->assertOk()->assertJsonPath('can_host', true);
    }

    public function test_app_and_site_get_community_forum_and_templates(): void
    {
        $user = User::factory()->create();
        $community = app(CommunityService::class)->create($user, ['name' => 'Форумці', 'type' => 'group', 'privacy' => 'open', 'wall' => 'open', 'category' => 'games']);
        $forum = app(CommunityChannels::class)->createChannel($community, ['name' => 'питання', 'type' => 'forum'], $user);
        $path = "/c/{$community->slug}/channels/{$forum->id}/topics";
        $this->actingAs($user)->getJson($path)->assertOk()->assertJsonPath('can_create', true);
        $this->getJson('/community-templates')->assertOk()->assertJsonCount(5, 'templates');
        $this->withToken($this->app_token($user))->getJson('/api/v1/site'.$path)->assertOk()->assertJsonPath('can_create', true);
        $this->getJson('/api/v1/site/community-templates')->assertOk()->assertJsonCount(5, 'templates');
    }

    public function test_app_and_site_get_community_ama(): void
    {
        $owner = User::factory()->create();
        $community = app(CommunityService::class)->create($owner, ['name' => 'AMA', 'type' => 'group', 'privacy' => 'open', 'wall' => 'open', 'category' => 'games']);
        $this->actingAs($owner)->getJson("/c/{$community->slug}/ama")->assertOk()->assertJsonPath('amas', [])->assertJsonPath('can_manage', true);
        $this->withToken($this->app_token($owner))->getJson("/api/v1/site/c/{$community->slug}/ama")->assertOk()->assertJsonPath('can_manage', true);
    }

    public function test_app_and_site_get_community_growth(): void
    {
        $owner = User::factory()->create();
        $community = app(CommunityService::class)->create($owner, ['name' => 'Ріст', 'type' => 'group', 'privacy' => 'open', 'wall' => 'open', 'category' => 'games']);
        $token = $this->app_token($owner);
        foreach (['roles' => 'can_manage', 'insights' => 'numbers.members', 'partners' => 'can_manage'] as $path => $key) {
            $this->actingAs($owner)->getJson("/c/{$community->slug}/{$path}")->assertOk()->assertJsonStructure([explode('.', $key)[0]]);
            $this->withToken($token)->getJson("/api/v1/site/c/{$community->slug}/{$path}")->assertOk()->assertJsonStructure([explode('.', $key)[0]]);
        }
        $this->withToken($token)->getJson('/api/v1/site/community-season')->assertOk()->assertJsonStructure(['board', 'winners']);
        // Права ролі змінюються і з застосунку.
        $role = $this->withToken($token)->postJson("/api/v1/site/c/{$community->slug}/roles", ['name' => 'Модератор'])->assertOk()->json('role.id');
        $this->withToken($token)->putJson("/api/v1/site/c/{$community->slug}/roles/{$role}", ['permissions' => ['announce']])->assertOk()->assertJsonPath('role.permissions', ['announce']);
    }

    public function test_app_and_site_report_bot(): void
    {
        $app = DeveloperApp::query()->forceCreate([
            'user_id' => User::factory()->create()->id, 'name' => 'Бот', 'client_id' => Str::random(24), 'client_secret' => hash('sha256', 'x'),
            'public_key' => Str::random(32), 'confidential' => true, 'redirect_uris' => [], 'scopes' => ['profile'],
            'bot_enabled' => true, 'bot_public' => true, 'bot_token' => Str::random(40),
        ]);
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $this->withToken($token)->getJson("/api/v1/site/bots/{$app->client_id}/install")->assertOk()
            ->assertJsonPath('bot.reported', false)->assertJsonPath('report_reasons.spam', 'Спам або реклама');
        $this->withToken($token)->postJson("/api/v1/site/bots/{$app->client_id}/report", ['reason' => 'broken'])->assertOk();
        $this->actingAs($user)->post("/bots/{$app->client_id}/report", ['reason' => 'spam'])->assertSessionHas('success');
        $this->assertSame('spam', BotReport::query()->sole()->reason);
    }

    public function test_app_and_site_get_community_event_attendees(): void
    {
        $owner = User::factory()->create();
        $community = app(CommunityService::class)->create($owner, ['name' => 'Явка', 'type' => 'group', 'privacy' => 'open', 'wall' => 'open', 'category' => 'games']);
        $event = CommunityEvent::query()->create(['community_id' => $community->id, 'title' => 'Збір', 'kind' => 'online', 'starts_at' => now()->addDay()]);
        $this->actingAs($owner)->getJson("/c/{$community->slug}/events/{$event->id}/attendees")->assertOk()->assertJsonStructure(['going', 'maybe']);
        $this->withToken($this->app_token($owner))->getJson("/api/v1/site/c/{$community->slug}/events/{$event->id}/attendees")->assertOk()->assertJsonStructure(['going', 'maybe']);
    }

    public function test_app_and_site_get_hub(): void
    {
        $user = User::factory()->create();
        Game::query()->firstOrCreate(['slug' => 'cs2'], ['name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $token = $this->app_token($user);
        $this->actingAs($user)->getJson('/hub/data')->assertOk()->assertJsonStructure(['rail', 'conversations', 'friends']);
        $this->withToken($token)->getJson('/api/v1/site/hub/data')->assertOk()->assertJsonStructure(['rail', 'conversations', 'friends']);
        $this->withToken($token)->getJson('/api/v1/site/hub/sections')->assertOk()->assertJsonStructure(['sections']);
        $this->withToken($token)->getJson('/api/v1/messages/cards?kind=game&q=CS')->assertOk()->assertJsonPath('cards.0.kind', 'game');
    }

    public function test_app_and_site_get_community_meetup(): void
    {
        $owner = User::factory()->create();
        $community = app(CommunityService::class)->create($owner, ['name' => 'Meet', 'type' => 'group', 'privacy' => 'open', 'wall' => 'open', 'category' => 'games']);
        $event = CommunityEvent::query()->create(['community_id' => $community->id, 'user_id' => $owner->id, 'title' => 'Зустріч', 'kind' => 'meetup', 'address' => 'Львів', 'starts_at' => now()->addDay()]);
        $this->actingAs($owner)->getJson("/c/{$community->slug}/events/{$event->id}/meetup")->assertOk()->assertJsonPath('can_manage', true);
        $this->withToken($this->app_token($owner))->getJson("/api/v1/site/c/{$community->slug}/events/{$event->id}/meetup")->assertOk()->assertJsonPath('event.address', 'Львів');
    }

    public function test_site_tour_offered_to_new_accounts_once(): void
    {
        $fresh = User::factory()->create();
        $old = User::factory()->create(['created_at' => now()->subDays(30)]);
        $this->actingAs($fresh)->get('/feed')->assertInertia(fn ($page) => $page->where('auth.user.tour_pending', true));
        $this->actingAs($old)->get('/feed')->assertInertia(fn ($page) => $page->where('auth.user.tour_pending', false));

        $this->actingAs($fresh)->postJson('/tour/done')->assertOk();
        $this->actingAs($fresh)->get('/feed')->assertInertia(fn ($page) => $page->where('auth.user.tour_pending', false));

        $app = User::factory()->create();
        $this->withToken($this->app_token($app))->getJson('/api/v1/me')->assertJsonPath('user.tour_pending', true);
        $this->withToken($this->app_token($app))->postJson('/api/v1/site/tour/done')->assertOk();
        $this->withToken($this->app_token($app))->getJson('/api/v1/me')->assertJsonPath('user.tour_pending', false);
    }

    public function test_simple_mode_saved_for_site_and_app(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/simple-ui', ['simple' => true])->assertOk()->assertJsonPath('simple', true);
        $this->assertTrue($user->fresh()->pref('simple_ui'));
        $this->actingAs($user)->get('/feed')->assertInertia(fn ($page) => $page->where('auth.user.simple_ui', true));
        $this->withToken($this->app_token($user))->putJson('/api/v1/site/settings/simple-ui', ['simple' => false])->assertOk();
        $this->withToken($this->app_token($user))->getJson('/api/v1/me')->assertJsonPath('user.simple_ui', false);
    }

    public function test_compact_feed_saved_for_site_and_app(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/density', ['compact' => true])->assertOk()->assertJsonPath('compact', true);
        $this->assertTrue($user->fresh()->pref('feed_compact'));
        $this->withToken($this->app_token($user))->putJson('/api/v1/site/settings/density', ['compact' => false])->assertOk();
        $this->withToken($this->app_token($user))->getJson('/api/v1/me')->assertJsonPath('user.feed_compact', false);
    }

    public function test_custom_accent_saved_validated_and_shared(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/accent', ['color' => '#FF7A55'])->assertOk()->assertJsonPath('accent', '#ff7a55');
        $this->actingAs($user)->putJson('/settings/accent', ['color' => 'red'])->assertStatus(422);
        $this->withToken($this->app_token($user))->getJson('/api/v1/me')->assertJsonPath('user.accent', '#ff7a55');
        $this->withToken($this->app_token($user))->putJson('/api/v1/site/settings/accent', ['color' => null])->assertOk()->assertJsonPath('accent', null);
    }

    public function test_dark_theme_schedule_saved_and_shared(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->put('/settings/theme', ['theme' => 'schedule', 'dark_from' => '20:30', 'dark_to' => '06:15'])->assertRedirect();
        $this->actingAs($user)->put('/settings/theme', ['theme' => 'schedule', 'dark_from' => '25:00'])->assertSessionHasErrors('dark_from');
        $this->withToken($this->app_token($user))->getJson('/api/v1/me')
            ->assertJsonPath('user.theme', 'schedule')->assertJsonPath('user.theme_schedule', ['from' => '20:30', 'to' => '06:15']);
    }

    public function test_app_reaches_sdk_docs(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/developers/sdk')->assertOk()
            ->assertJsonPath('defaults.layout', 'custom')->assertJsonStructure(['script', 'overlay', 'sections', 'scopes', 'endpoints' => ['device', 'link']]);
    }

    public function test_app_toggles_game_overlay(): void
    {
        $user = User::factory()->create();
        $app = DeveloperApp::query()->create(['user_id' => $user->id, 'name' => 'Гра', 'client_id' => 'gc_t', 'public_key' => 'pk_t', 'confidential' => false, 'redirect_uris' => ['game://cb'], 'scopes' => ['profile']]);
        app(OAuthServer::class)->personalToken($app, $user, ['profile']);
        $token = $this->app_token($user);
        $this->withToken($token)->getJson('/api/v1/site/settings/connected-apps')->assertOk()->assertJsonPath('apps.0.overlay', true);
        $this->withToken($token)->putJson("/api/v1/site/settings/connected-apps/{$app->id}/overlay", ['enabled' => false])->assertOk()->assertJsonPath('apps.0.overlay', false);
        // Компаньйон: налаштування оверлею гри з телефона.
        $this->withToken($token)->getJson("/api/v1/site/settings/connected-apps/{$app->id}/overlay-prefs")->assertOk()->assertJsonStructure(['data' => ['enabled', 'prefs', 'allowed', 'defaults', 'presets']]);
        $this->withToken($token)->putJson("/api/v1/site/settings/connected-apps/{$app->id}/overlay-prefs", ['prefs' => ['streamer' => true]])->assertOk()->assertJsonPath('data.prefs.streamer', true);
        $this->withToken($token)->deleteJson("/api/v1/site/settings/connected-apps/{$app->id}/overlay-prefs")->assertOk();
    }

    public function test_app_reaches_air_alerts(): void
    {
        Http::fake(['*' => Http::response(['states' => []])]);
        app(Plugins::class)->set('air_alerts', true);
        $user = User::factory()->create(['country' => 'UA']);
        $token = $this->app_token($user);
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.air_alerts', true);
        $this->withToken($token)->getJson('/api/v1/site/alerts/state')->assertOk()->assertJsonCount(26, 'regions');
        $this->withToken($token)->putJson('/api/v1/site/alerts/preferences', ['region' => 'kyiv', 'shelter' => true])->assertOk()->assertJsonPath('prefs.shelter', true);
        // Вибір району/громади й типів тривог — як на сайті.
        $this->withToken($token)->getJson('/api/v1/site/alerts/units?region=kyiv')->assertOk()->assertJsonPath('enabled', false)->assertJsonPath('tree', []);
        $this->withToken($token)->getJson('/api/v1/site/alerts/search?q=Київ')->assertOk()->assertJsonPath('places', []);
        $this->withToken($token)->getJson('/api/v1/site/alerts/places')->assertOk()->assertJsonPath('places', []);
        $this->withToken($token)->getJson('/api/v1/site/alerts/history')->assertOk()->assertJsonPath('alarms', []);
        $this->withToken($token)->getJson('/api/v1/site/alerts/shelters')->assertOk()->assertJsonPath('items', []);
        $this->withToken($token)->putJson('/api/v1/site/alerts/preferences', ['yellow' => false, 'end' => false, 'silent' => true])->assertOk()
            ->assertJsonPath('prefs.yellow', false)->assertJsonPath('prefs.end', false)->assertJsonPath('prefs.silent', true)->assertJsonPath('prefs.red', true);
    }

    public function test_app_reaches_cinema_overview_schedule_library_and_random(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $movie = Movie::query()->create(['slug' => 'bleach', 'type' => 'anime', 'title' => 'Бліч', 'is_published' => true, 'episodes_count' => 12]);
        $movie->sources()->create(['provider' => 'kodik', 'external_id' => 'serial-1', 'translation' => 'AniLibria', 'link' => 'https://kodik.example/serial-1']);

        $this->withToken($token)->patchJson('/api/v1/site/cinema/bleach/status', ['status' => 'on_hold'])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/cinema/my?status=on_hold')->assertOk()->assertJsonPath('movies.data.0.slug', 'bleach');
        $this->withToken($token)->putJson('/api/v1/site/cinema/bleach/progress', ['season' => 1, 'episode' => 3, 'player_key' => 'kodik:serial-1'])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/cinema/my?status=history')->assertOk()
            ->assertJsonPath('movies.data.0.progress.episode', 3)
            ->assertJsonPath('movies.data.0.progress.voice', 'AniLibria');
        $this->withToken($token)->getJson('/api/v1/site/cinema/overview')->assertOk()->assertJsonStructure(['featured', 'discussed', 'watchingNow', 'collections', 'comments', 'recommended']);
        $this->withToken($token)->getJson('/api/v1/site/cinema/for-you')->assertOk()->assertJsonStructure(['movies']);
        $this->withToken($token)->getJson('/api/v1/site/cinema/handoff')->assertOk()->assertJsonStructure(['handoff']);
        $this->withToken($token)->getJson('/api/v1/site/cinema/schedule')->assertOk()->assertJsonPath('days.0.movies.0.slug', 'bleach');
        $this->withToken($token)->getJson('/api/v1/site/cinema/random')->assertOk()->assertJsonPath('redirect', '/cinema/bleach');
        $this->withToken($token)->getJson('/api/v1/site/search/quick?q='.urlencode('Бліч'))->assertOk()->assertJsonPath('hits.0.kind', 'movie');
        // Магазин оформлення (№255) — у застосунку той самий каталог.
        $this->withToken($token)->getJson('/api/v1/site/shop')->assertOk()->assertJsonStructure(['items']);
        // Імпорт друзів зі Steam (№279): без прив’язаного Steam — підказка, а не помилка.
        $this->withToken($token)->getJson('/api/v1/site/friends/import/steam')->assertOk()->assertJsonStructure(['status', 'people']);
        // Челенджі тижня (№274): ті самі дані, що на сторінці завдань.
        $this->withToken($token)->getJson('/api/v1/site/quests')->assertOk()->assertJsonCount(2, 'weekly');
        // Глобальний пошук 2.0: розділи й розкладка («ksx» → «ліч»).
        $this->withToken($token)->getJson('/api/v1/site/search?q='.urlencode('ksx'))->assertOk()
            ->assertJsonPath('fixed', 'ліч')->assertJsonPath('kinds', ['movie']);
        $this->withToken($token)->getJson('/api/v1/site/cinema/side')->assertOk()->assertJsonStructure(['genres', 'years', 'countries', 'types', 'popular' => ['week', 'month'], 'trailers', 'comments', 'discussed', 'random']);
    }

    public function test_app_reaches_movie_lists_reviews_and_profile_track(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $movie = Movie::query()->create(['slug' => 'matrix', 'type' => 'movie', 'title' => 'Матриця', 'is_published' => true]);
        $this->withToken($token)->postJson('/api/v1/site/cinema/lists', ['title' => 'Фантастика', 'is_public' => true, 'movie' => $movie->id])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/cinema/lists?tab=mine')->assertOk()->assertJsonPath('lists.data.0.items_count', 1);
        $this->withToken($token)->postJson('/api/v1/site/cinema/matrix/reviews', ['body' => 'Класика кіберпанку, дивиться й сьогодні.', 'score' => 10, 'spoiler' => false])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/cinema/reviews?tab=all')->assertOk()->assertJsonPath('reviews.data.0.movie.slug', 'matrix');
        $this->withToken($token)->getJson('/api/v1/site/settings/profile-track')->assertOk()->assertJsonPath('current', null);
    }

    public function test_app_reaches_awards_and_gamer_ids(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $this->withToken($token)->getJson('/api/v1/site/games/awards')->assertOk()->assertJsonPath('categories.0.key', 'goty');
        $this->withToken($token)->putJson('/api/v1/site/me/playing/consoles', ['epic' => 'HeroEpic'])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/me/playing')->assertOk()->assertJsonPath('ids.3.value', 'HeroEpic');
    }

    public function test_app_reaches_reviews_trailers_and_clan_mvp(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $game = Game::query()->create(['slug' => 'cs2', 'name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true, 'details' => ['videos' => [['id' => 'abc', 'name' => 'Трейлер']]]]);
        $this->withToken($token)->postJson('/api/v1/site/games/cs2/reviews', ['body' => 'Класичний шутер, грається як вперше.', 'score' => 8, 'recommended' => true])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/games/cs2/reviews')->assertOk()->assertJsonPath('summary.count', 1);
        $this->withToken($token)->getJson('/api/v1/site/games/trailers')->assertOk()->assertJsonPath('games.data.0.slug', 'cs2');
    }

    public function test_app_reaches_memories_map_and_event_frame(): void
    {
        $user = User::factory()->create(['country' => 'UA']);
        $token = $this->app_token($user);
        $this->withToken($token)->getJson('/api/v1/site/memories')->assertOk()->assertJsonStructure(['posts', 'date']);
        $this->withToken($token)->getJson('/api/v1/site/map')->assertOk()->assertJsonPath('countries.0.code', 'UA');
        $this->withToken($token)->putJson('/api/v1/site/settings/event-frame', ['on' => true])->assertOk()->assertJsonPath('ok', true);
        $this->withToken($token)->getJson('/api/v1/site/settings/badges')->assertOk()->assertJsonStructure(['groups']);
        $this->withToken($token)->putJson('/api/v1/site/settings/badges', ['order' => ['family']])->assertOk()->assertJsonPath('ok', true);
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonStructure(['user' => ['streak', 'memories', 'event_frame']]);
    }

    public function test_app_reaches_chat_tools(): void
    {
        $owner = User::factory()->create();
        $member = User::factory()->create();
        Friendship::query()->create(['requester_id' => $owner->id, 'addressee_id' => $member->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        $chat = app(Messenger::class)->createGroup($owner, 'Рейд', [$member->id]);
        $root = app(Messenger::class)->send($chat, $owner, 'Хто сьогодні?');
        $direct = app(Messenger::class)->direct($owner, $member);
        $token = $this->app_token($owner);
        $base = "/api/v1/site/messages/{$chat->id}";

        $this->withToken($token)->postJson("{$base}/pin")->assertOk();
        $this->withToken($token)->putJson("{$base}/folder", ['folder' => 'Ігри'])->assertOk();
        $this->withToken($token)->postJson("{$base}/slow", ['seconds' => 30])->assertOk();
        $this->withToken($token)->postJson("{$base}/automod", ['links' => true, 'caps' => false, 'flood' => true, 'words' => 'спам, реклама'])->assertOk();
        $this->withToken($token)->postJson("{$base}/receipts")->assertOk();
        $this->withToken($token)->postJson("{$base}/members/{$member->username}/role", ['role' => 'admin'])->assertOk();
        $this->withToken($token)->postJson("{$base}/messages/{$root->id}/favorite")->assertOk()->assertJsonPath('starred', true);
        $this->withToken($token)->postJson("{$base}/messages/{$root->id}/forward", ['conversation_id' => $direct->id])->assertCreated()->assertJsonPath('message.body', 'Хто сьогодні?');
        $this->withToken($token)->postJson("{$base}/unread")->assertOk();
        $this->withToken($token)->getJson("{$base}/around/{$root->id}")->assertOk()->assertJsonFragment(['body' => 'Хто сьогодні?']);
        $this->withToken($token)->postJson("{$base}/forward", ['ids' => [$root->id], 'conversation_id' => $direct->id])->assertCreated()->assertJsonPath('forwarded', 1);
        $reminder = $this->withToken($token)->postJson("{$base}/messages/{$root->id}/remind", ['preset' => 'hour'])->assertSuccessful()->json('reminder.id');
        $this->withToken($token)->getJson("{$base}/day?date=2020-01-01")->assertOk()->assertJsonStructure(['message_id', 'messages', 'has_more', 'has_newer']);
        $this->withToken($token)->getJson("{$base}/history?after=1")->assertOk()->assertJsonStructure(['messages', 'has_newer']);
        $this->withToken($token)->getJson("{$base}/call-plans/events")->assertOk()->assertJsonPath('events', []);
        $plan = $this->withToken($token)->postJson("{$base}/call-plans", ['title' => 'Рейд', 'at' => now()->addDay()->toIso8601String()])->assertCreated()->json('message.id');
        $this->withToken($token)->postJson("{$base}/messages/{$plan}/call-plan", ['going' => false])->assertOk();
        $this->withToken($token)->patchJson("{$base}/messages/{$plan}/call-plan", ['title' => 'Рейд 2', 'at' => now()->addDays(2)->toIso8601String()])->assertOk();
        $this->withToken($token)->deleteJson("{$base}/messages/{$plan}/call-plan")->assertOk()->assertJsonPath('message.call_plan.cancelled', true);
        $this->withToken($token)->getJson('/api/v1/site/messages/reminders')->assertOk()->assertJsonPath('items.0.id', $reminder);
        $this->withToken($token)->deleteJson("/api/v1/site/messages/reminders/{$reminder}")->assertOk();
        $this->withToken($token)->putJson('/api/v1/site/settings/reaction', ['emoji' => '🔥'])->assertOk();
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.quick_reaction', '🔥');
        $this->withToken($token)->getJson("/api/v1/site/stickers/group/user/{$owner->id}")->assertOk();

        $opened = $this->withToken($token)->getJson("/api/v1/messages/{$chat->id}")->assertOk()
            ->assertJsonPath('conversation.folder', 'Ігри')->assertJsonPath('conversation.pinned', true)
            ->assertJsonPath('conversation.slow_seconds', 30)->assertJsonPath('conversation.automod.words', ['спам', 'реклама'])
            ->assertJsonPath('conversation.share_receipts', false);
        $this->assertTrue(collect($opened->json('history.messages'))->firstWhere('id', $root->id)['starred']);
        $this->withToken($token)->getJson('/api/v1/messages')->assertOk()->assertJsonPath('conversations.0.id', $chat->id)->assertJsonPath('conversations.0.unread', 1);

        // Звичайний учасник правил групи не міняє.
        $this->app->make('auth')->forgetGuards();
        $outsider = $this->app_token(User::factory()->create());
        $this->withToken($outsider)->postJson("{$base}/slow", ['seconds' => 0])->assertForbidden();
        $this->withToken($outsider)->postJson("{$base}/pin")->assertNotFound();
    }

    public function test_app_reaches_chat_extras(): void
    {
        $owner = User::factory()->create();
        $member = User::factory()->create();
        Friendship::query()->create(['requester_id' => $owner->id, 'addressee_id' => $member->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        $chat = app(Messenger::class)->createGroup($owner, 'Рейд', [$member->id]);
        $root = app(Messenger::class)->send($chat, $owner, 'Хто сьогодні?');
        $token = $this->app_token($owner);
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/messages/{$root->id}/thread", ['body' => 'Я'])->assertCreated();
        $this->withToken($token)->getJson("/api/v1/site/messages/{$chat->id}/messages/{$root->id}/thread")->assertOk()->assertJsonCount(1, 'messages');
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/messages/{$root->id}/pin")->assertOk()->assertJsonPath('pinned', true);
        $this->withToken($token)->putJson("/api/v1/site/messages/{$chat->id}/note", ['note' => 'Рейд у п’ятницю'])->assertOk();
        $this->withToken($token)->getJson("/api/v1/messages/{$chat->id}")->assertOk()
            ->assertJsonPath('conversation.note', 'Рейд у п’ятницю')->assertJsonPath('conversation.pins.0.id', $root->id)
            ->assertJsonPath('conversation.guest_chat', false)->assertJsonPath('conversation.can_ban_guest', false);

        // Реакції в застосунку йдуть тим самим мостом, що й на сайті: одна на людину, повтор знімає.
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()
            ->assertJsonPath('user.plugins.message_reactions', true)
            ->assertJsonPath('user.plugins.video_notes', true)
            ->assertJsonPath('user.plugins.account_switcher', true)
            ->assertJsonPath('user.plugins.chat_media_panel', true)
            ->assertJsonPath('user.plugins.ip_bans', true)
            ->assertJsonPath('user.plugins.chat_backgrounds', true)
            ->assertJsonPath('user.plugins.chat_restrictions', true)
            ->assertJsonPath('user.plugins.chat_welcome_bot', true)
            ->assertJsonPath('user.plugins.chat_autoposter', true);
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/messages/{$root->id}/react", ['emoji' => '🔥'])
            ->assertOk()->assertJsonPath('message.reactions.0.emoji', '🔥')->assertJsonPath('message.reactions.0.user_ids', [$owner->id]);
        $history = $this->withToken($token)->getJson("/api/v1/messages/{$chat->id}")->assertOk()->json('history.messages');
        $card = collect($history)->firstWhere('id', $root->id);
        $this->assertSame('🔥', $card['reactions'][0]['emoji']);
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/messages/{$root->id}/react", ['emoji' => '🔥'])
            ->assertOk()->assertJsonCount(0, 'message.reactions');
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/messages/{$root->id}/react", ['emoji' => '💩'])->assertUnprocessable();
    }

    public function test_app_reaches_fun_features(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        Movie::query()->create(['slug' => 'matrix', 'type' => 'movie', 'title' => 'Матриця', 'is_published' => true]);
        $this->withToken($token)->getJson('/api/v1/site/cinema/roulette')->assertOk()->assertJsonStructure(['types', 'genres']);
        $this->withToken($token)->getJson('/api/v1/site/cinema/roulette/spin')->assertOk()->assertJsonPath('movie.slug', 'matrix');
        $this->withToken($token)->getJson('/api/v1/site/music/quiz')->assertOk()->assertJsonStructure(['top', 'clip']);
        $this->withToken($token)->getJson('/api/v1/site/games/trivia')->assertOk()->assertJsonStructure(['questions', 'played', 'top']);
        $this->withToken($token)->postJson('/api/v1/site/journal', ['body' => 'Пройшов перший акт', 'mood' => 'great'])->assertOk()->assertJsonPath('ok', true);
        $this->withToken($token)->getJson('/api/v1/site/journal')->assertOk()->assertJsonPath('entries.data.0.body', 'Пройшов перший акт');
    }

    public function test_app_reaches_status_page_and_incident_banner(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/status')->assertOk()->assertJsonPath('overall', 'operational');
        StatusIncident::query()->create(['title' => 'Затримки сповіщень', 'severity' => 'minor', 'status' => 'investigating', 'updates' => [], 'started_at' => now()]);
        Cache::forget('status:banner');
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.incident.title', 'Затримки сповіщень');
    }

    public function test_app_reaches_series_and_teen_mode(): void
    {
        $user = User::factory()->create(['birthday' => now()->subYears(30)]);
        $token = $this->app_token($user);
        $post = Post::factory()->create(['author_id' => $user->id, 'wall_id' => $user->id]);

        $id = $this->withToken($token)->postJson('/api/v1/site/series', ['title' => 'Гайд'])->assertOk()->json('series.id');
        $this->withToken($token)->postJson("/api/v1/site/posts/{$post->id}/series", ['series_id' => $id])->assertOk()->assertJsonPath('ok', true);
        $this->withToken($token)->getJson('/api/v1/site/series/mine')->assertOk()->assertJsonPath('series.0.count', 1);
        $this->withToken($token)->getJson("/api/v1/site/series/{$id}")->assertOk()->assertJsonPath('posts.0.series.position', 1);

        $this->withToken($token)->putJson('/api/v1/site/settings/account/teen-mode', ['on' => true])->assertOk()->assertJsonPath('ok', true);
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.teen_mode', ['on' => true, 'locked' => false]);
    }

    public function test_app_reaches_configs_and_game_nights(): void
    {
        $user = User::factory()->create();
        $friend = User::factory()->create();
        Friendship::query()->create(['requester_id' => $user->id, 'addressee_id' => $friend->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        $token = $this->app_token($user);
        $game = Game::query()->create(['slug' => 'cs2', 'name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);

        $this->withToken($token)->postJson('/api/v1/site/configs', ['game_id' => $game->id, 'kind' => 'crosshair', 'title' => 'Мій приціл', 'code' => 'CSGO-xxxxx'])->assertOk()->assertJsonPath('ok', true);
        $this->withToken($token)->getJson('/api/v1/site/configs?game=cs2')->assertOk()->assertJsonPath('configs.data.0.title', 'Мій приціл');
        $id = GameConfig::query()->value('id');
        $this->withToken($token)->postJson("/api/v1/site/configs/{$id}/like")->assertOk()->assertJsonPath('liked', true);
        $this->withToken($token)->postJson("/api/v1/site/configs/{$id}/copied")->assertOk();

        $this->withToken($token)->postJson('/api/v1/site/game-nights', ['title' => 'Вечір', 'friends' => [$friend->id], 'times' => [now()->addDay()->toIso8601String()]])->assertOk()->assertJsonPath('redirect', '/game-nights/1');
        $this->withToken($token)->getJson('/api/v1/site/evening')->assertOk()->assertJsonStructure(['friends', 'games', 'times']);
        $this->withToken($token)->postJson('/api/v1/site/evening', ['kind' => 'game', 'id' => 0, 'friends' => []])->assertUnprocessable();
        $this->withToken($token)->getJson('/api/v1/site/game-nights')->assertOk()->assertJsonCount(1, 'upcoming')->assertJsonCount(1, 'friends');
        $this->withToken($token)->getJson('/api/v1/site/game-nights/1')->assertOk()->assertJsonPath('night.is_host', true)->assertJsonCount(1, 'night.times');
        $option = GameNightOption::query()->value('id');
        $this->withToken($token)->postJson("/api/v1/site/game-nights/1/options/{$option}/vote")->assertOk();
        $this->withToken($token)->postJson('/api/v1/site/game-nights/1/finalize', ['time' => $option])->assertOk()->assertJsonPath('ok', true);
    }

    public function test_app_edits_plus_style(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);

        // Без GameCon+ — лише перегляд варіантів, зберегти не можна.
        $this->withToken($token)->getJson('/api/v1/site/plus')->assertOk()->assertJsonStructure(['state', 'style', 'options' => ['names', 'frames', 'accents', 'effects', 'headers']]);
        $this->withToken($token)->putJson('/api/v1/site/plus/style', ['fx' => 'neon'])->assertForbidden();

        $user->forceFill(['plus_until' => now()->addMonth()])->save();
        $name = array_key_first((array) config('plus.name_colors'));
        $this->withToken($token)->putJson('/api/v1/site/plus/style', ['name' => $name, 'fx' => 'neon', 'header' => 'aurora'])->assertOk()->assertJsonPath('ok', true);
        $this->assertSame(['name' => $name, 'fx' => 'neon', 'header' => 'aurora'], $user->fresh()->plus_style);
    }

    public function test_app_music_picker_finds_my_and_all_tracks(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $mine = Track::query()->create(['user_id' => $user->id, 'title' => 'Paparazzi', 'artist' => 'Xzibit', 'duration' => 180, 'path' => 'music/a.mp3', 'mime' => 'audio/mpeg', 'size' => 1]);
        $user->library()->attach($mine->id);
        Track::query()->create(['user_id' => null, 'title' => 'X', 'artist' => 'Xzibit', 'duration' => 180, 'path' => 'music/b.mp3', 'mime' => 'audio/mpeg', 'size' => 1]);

        // «Прикріпити музику» в застосунку: вкладки «Мої» й «Усі на GameCon» — списки треків, а не сторінка пошуку.
        $this->withToken($token)->getJson('/api/v1/site/music/search?q=xzibit&scope=mine')->assertOk()->assertJsonCount(1, 'tracks')->assertJsonPath('tracks.0.title', 'Paparazzi');
        $this->withToken($token)->getJson('/api/v1/site/music/search?q=xzibit&scope=all')->assertOk()->assertJsonCount(2, 'tracks');
    }

    public function test_app_reaches_game_backlog(): void
    {
        $user = User::factory()->create(['username' => 'neo']);
        $token = $this->app_token($user);
        Game::query()->create(['slug' => 'dota', 'name' => 'Dota 2', 'letter' => 'D', 'category' => 'pc', 'is_published' => true]);

        $this->withToken($token)->putJson('/api/v1/site/games/dota/backlog', ['status' => 'playing'])->assertOk()->assertJsonPath('status', 'playing');
        $this->withToken($token)->getJson('/api/v1/site/games/backlog')->assertOk()->assertJsonStructure(['owner', 'mine', 'board' => ['want', 'playing', 'done', 'dropped'], 'friends']);
        $this->withToken($token)->getJson('/api/v1/site/games/backlog/neo')->assertOk()->assertJsonPath('board.playing.0.game.slug', 'dota');
        // Новини й патчі гри (у гри без Steam — порожньо).
        $this->withToken($token)->getJson('/api/v1/site/games/dota/news')->assertOk()->assertJsonPath('items', [])->assertJsonPath('steam', false);
    }

    public function test_app_bumps_party_and_gets_invite_link(): void
    {
        $user = User::factory()->create();
        $party = PartyPost::query()->create(['user_id' => $user->id, 'title' => 'Рейд', 'slots' => 4, 'expires_at' => now()->addDays(2)]);
        $token = $this->app_token($user);

        $this->withToken($token)->postJson("/api/v1/site/party/{$party->id}/invite-link")->assertOk()->assertJsonStructure(['url']);
        // Піднімати можна лише з GameCon+ — маршрут є, а без підписки сервер відмовляє.
        $this->withToken($token)->postJson("/api/v1/site/party/{$party->id}/bump")->assertForbidden();
    }

    public function test_app_votes_for_party_time(): void
    {
        $user = User::factory()->create();
        $party = PartyPost::query()->create(['user_id' => $user->id, 'title' => 'Рейд', 'slots' => 4, 'expires_at' => now()->addDays(2)]);
        $slot = PartyTimeSlot::query()->create(['party_post_id' => $party->id, 'starts_at' => now()->addDay()]);

        $this->withToken($this->app_token($user))->postJson("/api/v1/site/party/{$party->id}/time", ['slots' => [$slot->id]])->assertSuccessful();
        $this->assertDatabaseHas('party_time_votes', ['party_time_slot_id' => $slot->id, 'user_id' => $user->id]);
    }

    public function test_app_opens_community_channels(): void
    {
        $user = User::factory()->create();
        $community = app(CommunityService::class)->create($user, [
            'name' => 'Клан', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN,
            'wall' => Community::WALL_OPEN, 'category' => 'esports',
        ]);
        $token = $this->app_token($user);

        $this->withToken($token)->postJson("/api/v1/site/c/{$community->slug}/channels", ['name' => 'стратегії', 'type' => 'text'])->assertSuccessful();
        $channel = $community->channels()->where('name', 'стратегії')->firstOrFail();
        $this->withToken($token)->getJson("/api/v1/site/c/{$community->slug}/channels/{$channel->id}")->assertOk();
    }

    public function test_app_reads_community_rules_and_handbook(): void
    {
        $user = User::factory()->create();
        $community = app(CommunityService::class)->create($user, [
            'name' => 'Клан', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN,
            'wall' => Community::WALL_OPEN, 'category' => 'esports',
        ]);
        $community->forceFill(['rules' => "# Головне\nБез токсичності", 'handbook' => '# Старт'])->save();
        $token = $this->app_token($user);

        $this->withToken($token)->getJson("/api/v1/site/c/{$community->slug}/rules")->assertOk()->assertJsonPath('text', "# Головне\nБез токсичності");
        $this->withToken($token)->getJson("/api/v1/site/c/{$community->slug}/handbook")->assertOk()->assertJsonPath('page', 'handbook');
    }

    public function test_app_changes_community_access(): void
    {
        $user = User::factory()->create();
        $community = app(CommunityService::class)->create($user, [
            'name' => 'Клан', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN,
            'wall' => Community::WALL_OPEN, 'category' => 'esports',
        ]);

        $this->withToken($this->app_token($user))->putJson("/api/v1/site/c/{$community->slug}/settings/access", [
            'is_listed' => false, 'guest_view' => true, 'password' => 'clan-2026',
        ])->assertSuccessful();
        $community->refresh();
        $this->assertFalse($community->is_listed);
        $this->assertTrue($community->guest_view);
        $this->assertNotNull($community->join_password);
    }

    public function test_app_uses_chat_tools(): void
    {
        $owner = User::factory()->create();
        $member = User::factory()->create();
        app(FriendshipService::class)->request($owner, $member);
        app(FriendshipService::class)->accept($member, $owner);
        $chat = app(Messenger::class)->createGroup($owner, 'Рейд', [$member->id]);
        $token = $this->app_token($owner);

        $this->withToken($token)->getJson("/api/v1/site/messages/{$chat->id}/shared?kind=links")->assertOk()->assertJsonStructure(['items', 'counts']);
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/members/{$member->username}/restrict", ['kind' => 'timeout', 'minutes' => 5])->assertOk()->assertJsonPath('ok', true);
        $this->assertNotNull($chat->participants()->where('user_id', $member->id)->value('timeout_until'));
        $this->withToken($token)->deleteJson("/api/v1/site/messages/{$chat->id}/members/{$member->username}/restrict")->assertOk()->assertJsonPath('ok', true);
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/background", ['preset' => 'dots'])->assertOk()
            ->assertJsonPath('my_background', 'dots')
            ->assertJsonPath('background.preset', 'dots');
        $this->withToken($token)->putJson("/api/v1/site/messages/{$chat->id}/bots/welcome", ['enabled' => true, 'body' => 'Привіт, {name}!'])->assertOk();
        $this->withToken($token)->getJson("/api/v1/site/messages/{$chat->id}/bots")->assertOk()->assertJsonPath('welcome.body', 'Привіт, {name}!');

        // ШІ з ключем сайту: переписати, підсумок, ШІ-бот.
        app(SiteSettings::class)->putSecret('ai_key', 'sk-ant-test-key');
        Http::fake(['api.anthropic.com/*' => Http::response(['content' => [['type' => 'text', 'text' => 'Гаразд']], 'stop_reason' => 'end_turn'])]);
        $this->withToken($token)->postJson('/api/v1/site/ai/rewrite', ['text' => 'гаразд', 'mode' => 'fix'])->assertOk()->assertJsonPath('text', 'Гаразд');
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/ai/summary")->assertOk();
        $this->withToken($token)->putJson("/api/v1/site/messages/{$chat->id}/bots/ai", ['enabled' => true, 'bot_name' => 'ШІ'])->assertOk()->assertJsonPath('ai.enabled', true);

        // Бан гостя доступний і з застосунку (у звичайній групі гостей немає — 422).
        $plain = app(Messenger::class)->send($chat, $member, 'Привіт');
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/messages/{$plain->id}/ban-guest", ['days' => 1])->assertUnprocessable();
    }

    public function test_app_reaches_group_catch_up(): void
    {
        $owner = User::factory()->create();
        $me = User::factory()->create();
        app(FriendshipService::class)->request($owner, $me);
        app(FriendshipService::class)->accept($me, $owner);
        $chat = app(Messenger::class)->createGroup($owner, 'Рейд', [$me->id]);

        $this->withToken($this->app_token($me))->getJson("/api/v1/site/messages/{$chat->id}/catch-up")->assertOk()->assertJsonPath('catch_up', null);
    }

    public function test_app_player_reaches_episodes_progress_and_streams(): void
    {
        $user = User::factory()->create();
        $movie = Movie::query()->create(['slug' => 'bleach', 'type' => 'anime', 'title' => 'Бліч', 'is_published' => true, 'episodes_count' => 12]);
        $source = new MovieSource(['provider' => 'kodik', 'external_id' => 'serial-1', 'translation' => 'AniLibria', 'link' => 'https://kodik.info/serial/1/hash/720p']);
        $source->movie()->associate($movie)->save();
        $token = $this->app_token($user);

        $this->withToken($token)->getJson('/api/v1/site/cinema/bleach/episodes')->assertOk()->assertJsonStructure(['players']);
        $this->withToken($token)->putJson('/api/v1/site/cinema/bleach/progress', ['season' => 1, 'episode' => 3, 'position' => 125, 'player_key' => 'kodik:serial-1'])
            ->assertOk();
        $this->assertDatabaseHas('movie_user', ['user_id' => $user->id, 'movie_id' => $movie->id, 'position' => 125]);
        $this->withToken($token)->postJson('/api/v1/site/cinema/bleach/episodes', ['season' => 1, 'episode' => 3])->assertOk();
        $this->withToken($token)->getJson("/api/v1/site/cinema/bleach/stream?source={$source->id}&season=1&episode=3")
            ->assertOk()->assertJsonPath('available', false);
    }

    public function test_app_opens_saved_drafts_saved_messages_releases_top_ten_and_compare(): void
    {
        $user = User::factory()->create(['username' => 'neo']);
        $token = $this->app_token($user);
        $movie = Movie::query()->create(['slug' => 'matrix', 'type' => 'movie', 'title' => 'Матриця', 'is_published' => true]);

        $this->withToken($token)->postJson('/api/v1/site/saved', ['kind' => 'movie', 'id' => $movie->id])->assertOk()->assertJsonPath('saved', true);
        $this->withToken($token)->getJson('/api/v1/site/saved')->assertOk()->assertJsonPath('items.0.kind', 'movie');

        $draft = Post::query()->create(['author_id' => $user->id, 'wall_type' => $user->getMorphClass(), 'wall_id' => $user->id, 'body' => 'Чернетка', 'visibility' => 'public', 'is_draft' => true]);
        $this->withToken($token)->getJson('/api/v1/site/posts/drafts')->assertOk()->assertJsonPath('drafts.0.id', $draft->id);
        $this->withToken($token)->postJson("/api/v1/site/posts/{$draft->id}/publish")->assertOk()->assertJsonPath('ok', true);
        $this->assertFalse((bool) $draft->fresh()->is_draft);

        $this->withToken($token)->getJson('/api/v1/site/messages/saved')->assertOk()->assertJsonStructure(['items']);
        $this->withToken($token)->getJson('/api/v1/site/events/releases')->assertOk()->assertJsonStructure(['events']);

        $this->withToken($token)->postJson('/api/v1/site/cinema/ten', ['movie_id' => $movie->id])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/cinema/ten/neo')->assertOk()
            ->assertJsonPath('mine', true)->assertJsonPath('movies.0.slug', 'matrix');

        $this->withToken($token)->getJson('/api/v1/site/servers/compare')->assertOk()->assertJsonStructure(['servers']);

        $this->withToken($token)->postJson('/api/v1/site/me/pin', ['kind' => 'movie', 'id' => $movie->id])->assertOk()->assertJsonPath('pinned', true);
        $this->withToken($token)->getJson('/api/v1/site/invite')->assertOk()->assertJsonStructure(['link', 'ladder', 'people']);

        $this->withToken($token)->putJson('/api/v1/site/settings/stream', ['platform' => 'twitch', 'channel' => 'neo_live'])->assertOk()->assertJsonPath('ok', true);
        $this->withToken($token)->getJson('/api/v1/site/u/neo')->assertOk()->assertJsonPath('stream.channel', 'neo_live');
        $this->withToken($token)->deleteJson('/api/v1/site/settings/stream')->assertOk();
        $this->withToken($token)->patchJson('/api/v1/site/settings/listening', ['show_listening' => false])->assertOk()->assertJsonPath('ok', true);
        $this->assertFalse($user->fresh()->showsListening());
    }

    public function test_app_post_menu_matches_the_site(): void
    {
        $author = User::factory()->create();
        $reader = User::factory()->create();
        $post = Post::query()->create(['author_id' => $author->id, 'wall_type' => $author->getMorphClass(), 'wall_id' => $author->id, 'body' => 'Привіт', 'visibility' => 'public']);
        $authorToken = $this->app_token($author);
        $readerToken = $this->app_token($reader);

        $this->withToken($authorToken)->patchJson("/api/v1/site/posts/{$post->id}", ['body' => 'Привіт, світе'])->assertOk();
        $this->assertSame('Привіт, світе', $post->fresh()->body);

        $this->withToken($readerToken)->postJson('/api/v1/site/saved', ['kind' => 'post', 'id' => $post->id])->assertOk()->assertJsonPath('saved', true);
        $this->withToken($readerToken)->postJson("/api/v1/site/posts/{$post->id}/quote", ['body' => 'Класно'])->assertOk();
        $this->withToken($readerToken)->postJson("/api/v1/site/posts/{$post->id}/mute")->assertOk();
        $this->withToken($readerToken)->postJson("/api/v1/site/posts/{$post->id}/hide")->assertOk();
        $this->assertDatabaseHas('post_hides', ['user_id' => $reader->id, 'post_id' => $post->id]);
    }

    public function test_app_reads_and_switches_the_site_theme(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);

        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.theme', 'system');
        $this->withToken($token)->putJson('/api/v1/site/settings/theme', ['theme' => 'light'])->assertOk()->assertJsonPath('ok', true);
        $this->assertSame('light', $user->fresh()->pref('theme'));
        $this->withToken($token)->getJson('/api/v1/me')->assertJsonPath('user.theme', 'light');
        $this->withToken($token)->putJson('/api/v1/site/settings/theme', ['theme' => 'neon'])->assertStatus(422);
        // «Повернути типові» (T86): список змін, скидання й «Повернути» — через міст.
        $this->withToken($token)->getJson('/api/v1/site/settings/defaults/appearance')->assertOk()->assertJsonPath('changes.0.label', 'Тема');
        $this->withToken($token)->postJson('/api/v1/site/settings/defaults/appearance')->assertOk();
        $this->withToken($token)->postJson('/api/v1/site/settings/defaults/appearance/undo')->assertOk();
    }

    public function test_app_player_reads_lyrics_like_the_site(): void
    {
        $user = User::factory()->create();
        $track = Track::query()->create([
            'user_id' => $user->id,
            'title' => 'Neon Skyline',
            'artist' => 'Nightdrive Kyiv',
            'duration' => 180,
            'path' => 'music/test.mp3',
            'mime' => 'audio/mpeg',
            'size' => 1000,
            'lyrics' => "[00:01.00]перший\n[00:05.00]другий\n[00:09.00]третій",
        ]);

        $this->withToken($this->app_token($user))->getJson("/api/v1/site/music/tracks/{$track->id}/lyrics")
            ->assertOk()->assertJsonPath('lyrics', "[00:01.00]перший\n[00:05.00]другий\n[00:09.00]третій");
    }

    public function test_app_downloads_original_track_for_offline_music(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('music/offline.flac', 'flac-bytes');
        $user = User::factory()->create();
        $track = Track::query()->create([
            'user_id' => $user->id,
            'title' => 'Neon',
            'artist' => 'Nightdrive',
            'duration' => 100,
            'path' => 'music/offline.flac',
            'mime' => 'audio/flac',
            'size' => 10,
        ]);

        $response = $this->withToken($this->app_token($user))->get("/api/v1/site/music/tracks/{$track->id}/download");
        $response->assertOk();
        $this->assertSame('flac-bytes', $response->streamedContent());
    }

    public function test_app_phone_section_matches_the_site(): void
    {
        $user = User::factory()->create(['first_name' => 'Тоні']);
        $friend = User::factory()->create(['first_name' => 'Пеппер']);
        app(FriendshipService::class)->request($user, $friend);
        app(FriendshipService::class)->accept($friend, $user);
        $token = $this->app_token($user);

        $this->withToken($token)->getJson('/api/v1/site/phone')->assertOk()
            ->assertJsonStructure(['phone', 'codes', 'privacy', 'visible', 'history', 'incoming', 'outgoing', 'gifts', 'friends', 'nextRandomAt', 'cooldownDays']);

        $mine = $this->withToken($token)->postJson('/api/v1/site/phone/random')->assertOk()->json('phone.number');
        $theirs = app(PhoneNumbers::class)->random($friend)->formatted();

        $this->withToken($token)->getJson('/api/v1/site/phone/lookup?number='.urlencode($theirs))->assertOk()
            ->assertJsonPath('found', true)->assertJsonPath('user.id', $friend->id);
        $this->withToken($token)->getJson('/api/v1/site/phone/lookup?number='.urlencode($mine))->assertJsonPath('found', false);
        $this->withToken($token)->postJson('/api/v1/site/phone/dial', ['number' => $theirs])->assertOk()->assertJsonStructure(['conversation' => ['id'], 'can_call']);
        $this->withToken($token)->putJson('/api/v1/site/phone/settings', ['privacy' => 'friends', 'visible' => false])->assertOk()->assertJsonPath('ok', true);
        $this->assertSame('friends', $user->fresh()->pref('phone_privacy'));

        // Номер у профілі застосунку — як на сайті.
        $this->withToken($token)->getJson("/api/v1/users/{$friend->username}")->assertOk()->assertJsonPath('user.phone.number', $theirs);
        $this->withToken($this->app_token($friend))->getJson("/api/v1/users/{$user->username}")->assertJsonPath('user.phone', null);
    }

    public function test_app_follows_the_network_mode_like_the_site(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);

        $me = $this->withToken($token)->getJson('/api/v1/me')->assertOk()->json('user');
        $this->assertContains('cinema', $me['modules']);
        $this->assertNotEmpty($me['modes']);
        // Кнопки ШІ в чаті застосунку показуються за тими самими плагінами, що й на сайті.
        $this->assertSame(['ai_writer', 'ai_summary'], array_keys($me['ai']));
        $this->assertArrayHasKey('gif_search', $me['plugins']);
        // GIF із пошуку в новому записі — тим самим маршрутом застосунку, що й фото.
        $this->withToken($token)->post('/api/v1/posts', ['visibility' => 'public', 'gif' => ['url' => 'https://media2.giphy.com/media/abc/giphy.gif', 'title' => 'GG']], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('post.card.kind', 'gif');
        $this->withToken($token)->getJson('/api/v1/site/gifs?q=gg')->assertOk()->assertJsonStructure(['configured', 'gifs']);
        // Сезонні прикраси: застосунок отримує той самий сезон, що й сайт.
        app(SiteSettings::class)->put([Seasons::SETTING => 'halloween']);
        $this->assertSame('halloween', $this->withToken($token)->getJson('/api/v1/me')->json('user.season'));
        app(SiteSettings::class)->put([Seasons::SETTING => 'off']);
        $this->assertNull($this->withToken($token)->getJson('/api/v1/me')->json('user.season'));

        // «Мінімал» ховає кіно й ігрові розділи — і з меню застосунку теж.
        $this->withToken($token)->putJson('/api/v1/site/settings/mode', ['mode' => 'minimal'])->assertOk()->assertJsonPath('ok', true);
        $me = $this->withToken($token)->getJson('/api/v1/me')->json('user');
        $this->assertSame('minimal', $me['network_mode']);
        $this->assertNotContains('cinema', $me['modules']);
        $this->assertNotContains('servers', $me['modules']);
        $this->withToken($token)->putJson('/api/v1/site/settings/mode', ['mode' => 'nope'])->assertStatus(422);
    }

    public function test_app_opens_wrapped_through_site_bridge(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 3));
        $user = User::factory()->create();
        DB::table('music_plays')->insert(['user_id' => $user->id, 'title' => 'Afterglow', 'artist' => 'Vira Echo', 'played_at' => now()->subDay()]);
        $token = $this->app_token($user);

        $this->withToken($token)->getJson('/api/v1/site/wrapped')->assertOk()
            ->assertJsonPath('wrapped.year', 2026)
            ->assertJsonPath('wrapped.music.top_tracks.0.title', 'Afterglow');
    }

    public function test_app_imports_tracks_by_link_through_bridge(): void
    {
        Http::fake(['files.example.com/*' => Http::response('<html></html>', 200, ['Content-Type' => 'text/html'])]);
        $this->app->instance(PublicUrl::class, new PublicUrl(fn () => ['93.184.216.34']));
        $token = $this->app_token(User::factory()->create());

        $id = $this->withToken($token)->postJson('/api/v1/site/music/tracks/import', ['url' => 'https://files.example.com/song.mp3'])
            ->assertStatus(202)->assertJsonPath('import.host', 'files.example.com')->json('import.id');
        $this->withToken($token)->getJson('/api/v1/site/music/imports')->assertOk()->assertJsonPath('imports.0.id', $id);
        $this->withToken($token)->deleteJson("/api/v1/site/music/imports/{$id}")->assertOk();
    }

    public function test_app_opens_apple_style_music_sections_through_bridge(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $track = Track::query()->create(['title' => 'Neon', 'artist' => 'Nightdrive', 'album' => 'Run', 'genre' => 'Synthwave', 'duration' => 100, 'path' => 'music/a.mp3', 'mime' => 'audio/mpeg', 'size' => 1]);

        foreach (['home', 'new', 'radio', 'library', 'library/songs', 'library/albums', 'charts', 'replay', 'find?q=Neon'] as $path) {
            $this->withToken($token)->getJson('/api/v1/site/music/'.$path)->assertOk();
        }
        $this->withToken($token)->getJson('/api/v1/site/music/artist?name=Nightdrive')->assertOk()->assertJsonPath('artist.name', 'Nightdrive');
        $this->withToken($token)->getJson('/api/v1/site/music/album?artist=Nightdrive&title=Run')->assertOk()->assertJsonPath('album.tracks.0.id', $track->id);
        $this->withToken($token)->getJson('/api/v1/site/music/station?key=genre:Synthwave')->assertOk()->assertJsonPath('tracks.0.id', $track->id);
        $this->withToken($token)->postJson("/api/v1/site/music/tracks/{$track->id}/favorite")->assertOk()->assertJsonPath('favorite', true);
        $this->withToken($token)->getJson('/api/v1/site/music/playlists/mine')->assertOk()->assertJsonStructure(['playlists']);

        // «Про виконавця» й текст пісні з відкритого каталогу — ті самі шляхи, що на сайті.
        Http::fake(['*' => Http::response([])]);
        $this->withToken($token)->getJson('/api/v1/site/music/artist/info?name=Nightdrive')->assertOk()->assertJsonStructure(['info' => ['bio', 'origin']]);
        $this->withToken($token)->getJson('/api/v1/site/music/lyrics/find?artist=Nightdrive&title=Neon')->assertOk()->assertJsonPath('lyrics', null);
    }

    public function test_app_joins_gamecon_connect_through_bridge(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);

        $this->actingAs($user)->postJson('/music/connect/heartbeat', ['device_id' => 'web-device-0001', 'name' => 'Chrome · Windows', 'kind' => 'web'])->assertOk();
        $this->withToken($token)->postJson('/api/v1/site/music/connect/heartbeat', ['device_id' => 'app-device-0002', 'name' => 'Pixel 8', 'kind' => 'app'])
            ->assertOk()->assertJsonCount(2, 'devices')->assertJsonStructure(['devices' => [['id', 'name', 'kind', 'last_seen', 'is_active', 'state']], 'active_device_id', 'commands']);
        $this->withToken($token)->postJson('/api/v1/site/music/connect/command', ['target_device_id' => 'web-device-0001', 'action' => 'pause'])->assertStatus(202);
    }

    public function test_app_opens_the_season_pass_claims_and_equips(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $pass = app(SeasonPass::class);
        Season::query()->create(['key' => $pass->currentKey(), 'title' => 'Сезон', 'theme' => 'neon', 'rewards' => ['1' => ['free' => ['type' => 'frame', 'value' => 'pass_mint'], 'plus' => ['type' => 'badge', 'value' => 'pass_star']]]]);
        QuestClaim::query()->create(['user_id' => $user->id, 'quest' => 'post', 'day' => now()->toDateString(), 'season' => $pass->currentKey(), 'xp' => 500]);

        $this->withToken($token)->getJson('/api/v1/site/season')->assertOk()
            ->assertJsonPath('plus', false)->assertJsonPath('levels.0.free.value', 'pass_mint')->assertJsonStructure(['season' => ['title', 'ends_at'], 'level', 'points', 'levels', 'inventory']);
        $this->withToken($token)->postJson('/api/v1/site/season/levels/1/free/claim')->assertOk()->assertJsonPath('ok', true);
        $this->withToken($token)->postJson('/api/v1/site/season/levels/1/plus/claim')->assertStatus(422);
        $this->withToken($token)->postJson('/api/v1/site/season/equip', ['type' => 'frame', 'value' => 'pass_mint'])->assertOk()->assertJsonPath('ok', true);
        $this->withToken($token)->getJson('/api/v1/site/season')->assertOk()->assertJsonPath('inventory.0.equipped', true);
    }

    public function test_app_opens_server_tournaments_through_bridge(): void
    {
        // Турніри серверів: список, сторінка турніру, реєстрація й челендж — ті самі шляхи, що на сайті.
        $owner = User::factory()->create();
        $server = GtaServer::query()->create(['slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $server->forceFill(['owner_id' => $owner->id])->save();
        $this->withToken($this->app_token($owner))->postJson('/api/v1/site/servers/quant-rp/tournaments', [
            'title' => 'Найдовший дрифт', 'kind' => 'challenge', 'metric' => 'Очки', 'starts_at' => now()->toIso8601String(), 'ends_at' => now()->addDay()->toIso8601String(),
        ])->assertSuccessful();
        $id = Tournament::query()->value('id');

        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/tournaments')->assertOk()->assertJsonPath('tournaments.0.title', 'Найдовший дрифт');
        $this->withToken($token)->postJson("/api/v1/site/tournaments/{$id}/join")->assertSuccessful();
        $this->withToken($token)->getJson("/api/v1/site/tournaments/{$id}")->assertOk()
            ->assertJsonStructure(['tournament' => ['title', 'kind', 'status'], 'entries', 'rounds', 'leaderboard', 'me' => ['entry_id', 'can_manage']])
            ->assertJsonPath('me.can_manage', false);
    }

    public function test_app_uses_teammate_matching_through_bridge(): void
    {
        // Підбір тімейтів: анкета, «Шукаю зараз» і список сумісних — ті самі шляхи, що на сайті.
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->putJson('/api/v1/site/party/match/profile', ['languages' => ['uk'], 'times' => ['evening'], 'mic' => true])->assertSuccessful();
        $this->withToken($token)->postJson('/api/v1/site/party/match/looking', ['on' => true])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/site/party/match')->assertOk()
            ->assertJsonPath('profile.times.0', 'evening')
            ->assertJsonStructure(['profile' => ['looking_until'], 'matches', 'parties', 'options' => ['games', 'times', 'skills', 'languages', 'platforms']]);
    }

    public function test_app_opens_game_card_and_digest_switch_through_bridge(): void
    {
        $owner = User::factory()->create();
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson("/api/v1/site/u/{$owner->username}/card")->assertOk()
            ->assertJsonStructure(['profile' => ['name', 'username'], 'game' => ['level', 'title', 'badges', 'since', 'games'], 'url', 'qr']);
        $this->withToken($token)->patchJson('/api/v1/site/settings/digest', ['morning_digest' => false])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.morning_digest', false);
    }

    public function test_app_opens_listen_rooms_through_bridge(): void
    {
        // «Слухати разом» для груп: розділ «Кімнати», статус кімнати групи й налаштування — ті самі шляхи, що на сайті.
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $this->withToken($token)->getJson('/api/v1/site/music/rooms')->assertOk()->assertJsonStructure(['rooms', 'groups', 'stations']);
        $code = $this->withToken($token)->postJson('/api/v1/site/music/rooms', ['title' => 'З друзями'])->assertCreated()->json('code');
        $this->withToken($token)->getJson("/api/v1/listen/{$code}/state")->assertOk()->assertJsonPath('room.title', 'З друзями');
        $this->withToken($token)->getJson('/api/v1/site/music/rooms/community/999')->assertNotFound();
        $this->withToken($token)->putJson('/api/v1/site/music/rooms/community/999/policy', ['who' => 'off'])->assertNotFound();
    }

    public function test_app_sets_stream_schedule_through_bridge(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $plugins = $this->withToken($token)->getJson('/api/v1/me')->json('user.plugins');
        foreach (['stream_schedule', 'author_stats', 'author_subscriptions'] as $key) {
            $this->assertArrayHasKey($key, $plugins);
        }
        $this->withToken($token)->putJson('/api/v1/site/settings/stream-schedule', ['slots' => [['day' => 5, 'time' => '20:00', 'title' => 'CS2']]])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/site/settings/stream-schedule')->assertOk()->assertJsonPath('slots.0.title', 'CS2')->assertJsonPath('slots.0.day', 5);
        $this->withToken($token)->withHeaders([
            'X-Inertia-Partial-Component' => 'profile/show',
            'X-Inertia-Partial-Data' => 'streamSchedule',
        ])->getJson('/api/v1/site/u/'.$user->username)->assertOk()->assertJsonPath('streamSchedule.0.title', 'CS2');
        $this->assertArrayNotHasKey('crossposting', $plugins);
    }

    public function test_app_manages_author_tiers_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/settings/subscriptions')->assertOk()
            ->assertJsonStructure(['tiers', 'earnings' => ['subscribers', 'month', 'total', 'fee'], 'balance', 'subscriptions']);
        $this->withToken($token)->putJson('/api/v1/site/settings/subscriptions/tiers', [
            'tiers' => [['name' => 'Фан', 'price' => 5000, 'perks' => 'Закриті записи']],
        ])->assertOk()->assertJsonPath('tiers.0.name', 'Фан')->assertJsonPath('tiers.0.price', 5000);
    }

    public function test_app_opens_ideas_board_and_author_stats_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/me/author-stats')->assertOk()->assertJsonStructure(['totals', 'days', 'top']);
        $this->withToken($token)->postJson('/api/v1/site/ideas', ['title' => 'Ідея із застосунку'])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/site/ideas')->assertOk();
    }

    public function test_app_changes_account_type_and_sees_verification_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->putJson('/api/v1/site/settings/account-type', ['type' => 'streamer', 'details' => ['twitch' => 'https://twitch.tv/neo']])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/site/settings/account-type')->assertOk();
    }

    public function test_app_reaches_tier_lists_game_questions_and_mentors_through_bridge(): void
    {
        Game::query()->create(['slug' => 'cs2', 'name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/tierlists')->assertOk();
        // Екран «Новий тір-лист» застосунку: рівні S…D, елементи через кому.
        $tiers = [['label' => 'S', 'color' => 'rose', 'items' => ['CS2']], ['label' => 'A', 'color' => 'amber', 'items' => ['Valorant', 'Apex']]];
        $this->withToken($token)->postJson('/api/v1/site/tierlists', ['title' => 'Шутери 2026', 'is_public' => true, 'tiers' => $tiers])->assertSuccessful();
        $id = TierList::query()->latest('id')->value('id');
        $this->withToken($token)->getJson("/api/v1/site/tierlists/{$id}")->assertOk()->assertJsonPath('list.tiers.1.items.1', 'Apex');
        $this->withToken($token)->getJson('/api/v1/site/games/cs2/questions')->assertOk()->assertJsonStructure(['questions']);
        $this->withToken($token)->getJson('/api/v1/site/games/cs2/mentors')->assertOk()->assertJsonStructure(['mentors', 'me']);
        $this->withToken($token)->postJson('/api/v1/site/tools/nicknames/check', ['names' => ['ghostbyte']])->assertOk();
    }

    public function test_app_reaches_topics_and_bio_links_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->postJson('/api/v1/site/t/speedrun/follow')->assertOk()->assertJsonPath('following', true);
        $this->withToken($token)->getJson('/api/v1/site/t/speedrun')->assertOk();
        $this->withToken($token)->putJson('/api/v1/site/settings/links', ['links' => [['title' => 'Twitch', 'url' => 'https://twitch.tv/me']]])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/site/settings/links')->assertOk();
    }

    public function test_app_shares_community_files_through_bridge(): void
    {
        Storage::fake('local');
        $owner = User::factory()->create();
        $community = app(CommunityService::class)->create($owner, ['name' => 'Моди', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'games']);
        $base = "/api/v1/site/c/{$community->slug}/files";
        $token = $this->app_token($owner);
        $this->withToken($token)->putJson("$base/settings", ['on' => true, 'upload' => 'members', 'view' => 'members'])->assertOk();
        $this->withToken($token)->post($base, ['title' => 'Ліхтар', 'file' => UploadedFile::fake()->create('lantern.zip', 5)], ['Accept' => 'application/json'])->assertOk();
        $id = $this->withToken($token)->getJson($base)->assertOk()->assertJsonPath('files.0.title', 'Ліхтар')->assertJsonStructure(['can', 'limits', 'access'])->json('files.0.id');
        $this->withToken($token)->get("$base/$id/download")->assertOk();
        $this->withToken($token)->putJson("$base/$id/access", ['closed' => true])->assertOk();
        $this->withToken($token)->putJson("$base/person", ['username' => User::factory()->create()->username, 'blocked' => true])->assertOk();
        $this->withToken($token)->deleteJson("$base/$id")->assertOk();
    }

    public function test_app_opens_community_calendar_wiki_and_points_through_bridge(): void
    {
        $owner = User::factory()->create();
        $community = app(CommunityService::class)->create($owner, ['name' => 'Хаб', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'esports']);
        $token = $this->app_token($owner);
        $this->withToken($token)->getJson("/api/v1/site/c/{$community->slug}/hub")->assertOk()->assertJsonStructure(['events', 'wiki', 'top']);
        $this->withToken($token)->getJson("/api/v1/site/c/{$community->slug}/calendar")->assertOk();
        $this->withToken($token)->getJson("/api/v1/site/c/{$community->slug}/wiki")->assertOk();
    }

    public function test_app_reaches_goals_fps_and_duels_through_bridge(): void
    {
        Game::query()->create(['slug' => 'dota-2', 'name' => 'Dota 2', 'letter' => 'D', 'category' => 'pc', 'is_published' => true]);
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/games/dota-2/goals')->assertOk()->assertJsonStructure(['goals']);
        $this->withToken($token)->getJson('/api/v1/site/games/dota-2/fps')->assertOk()->assertJsonStructure(['rows', 'presets']);
        $this->withToken($token)->getJson('/api/v1/site/duels')->assertOk();
        // Виклик і відповідь суперника — як на екрані «Дуелі» застосунку.
        $rival = User::factory()->create();
        $this->withToken($token)->postJson('/api/v1/site/duels', ['username' => $rival->username, 'game' => 'dota-2', 'terms' => '1×1 до двох перемог'])->assertSuccessful();
        $duel = $this->withToken($this->app_token($rival))->getJson('/api/v1/site/duels')->assertOk()->json('duels.0');
        $this->assertTrue($duel['incoming']);
        $this->withToken($this->app_token($rival))->postJson("/api/v1/site/duels/{$duel['id']}", ['action' => 'accept'])->assertSuccessful();
    }

    public function test_app_reaches_podcasts_and_gifs_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/podcasts')->assertOk()->assertJsonStructure(['podcasts', 'mine', 'categories']);
        $this->withToken($token)->getJson('/api/v1/site/gifs')->assertOk()->assertJsonStructure(['configured', 'gifs']);
        $this->withToken($token)->getJson('/api/v1/site/cards/search?q=cs')->assertOk()->assertJsonStructure(['cards']);
    }

    public function test_app_uploads_article_image_through_bridge(): void
    {
        Storage::fake('public');
        $user = User::factory()->create();

        $this->withToken($this->app_token($user))
            ->post('/api/v1/site/articles/images', ['image' => UploadedFile::fake()->image('map.png', 800, 450)], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonStructure(['url']);
    }

    public function test_app_writes_reads_and_edits_articles_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $body = str_repeat('Перше речення огляду гри. ', 4)."\n\n## Висновок\n\nВарто **грати**.";
        $preview = $this->withToken($token)->postJson('/api/v1/site/articles/preview/render', ['body' => $body])->assertOk()->assertJsonPath('toc.0.text', 'Висновок')->json('html');
        $this->assertDatabaseCount('articles', 0);
        $this->withToken($token)->postJson('/api/v1/site/articles', ['title' => 'Огляд CS2', 'body' => $body, 'publish' => true])->assertSuccessful();
        $slug = $this->withToken($token)->getJson('/api/v1/site/articles')->assertOk()->json('articles.data.0.slug');
        $this->withToken($token)->getJson("/api/v1/site/articles/{$slug}")->assertOk()->assertJsonPath('article.toc.0.text', 'Висновок')->assertJsonPath('article.html', $preview);
        $this->withToken($token)->getJson("/api/v1/site/articles/{$slug}/edit")->assertOk()->assertJsonPath('article.body', $body);
        $this->withToken($token)->postJson("/api/v1/site/articles/{$slug}", ['title' => 'Огляд CS2 (оновлено)', 'body' => $body, 'publish' => true])->assertSuccessful();
        $this->withToken($token)->deleteJson("/api/v1/site/articles/{$slug}")->assertSuccessful();
    }

    public function test_app_opens_deals_and_new_sections_flags(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/games/deals')->assertOk()->assertJsonStructure(['giveaways', 'subscribed']);
        $this->withToken($token)->postJson('/api/v1/site/games/deals/subscribe', ['on' => true])->assertSuccessful();
        $plugins = $this->withToken($token)->getJson('/api/v1/me')->json('user.plugins');
        foreach (['community_channels', 'community_wiki', 'community_calendar', 'game_backlog', 'game_deals', 'bio_links', 'account_types', 'pixel_avatar', 'meme_maker', 'nick_generator'] as $key) {
            $this->assertArrayHasKey($key, $plugins);
        }
    }

    public function test_app_game_page_has_all_site_blocks(): void
    {
        Game::query()->create(['slug' => 'cs2', 'name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/games/cs2')->assertOk()->assertJsonStructure(['backlog_on', 'community_rating', 'leaderboard', 'soundtracks']);
        $this->withToken($token)->postJson('/api/v1/site/games/cs2/played')->assertOk()->assertJsonPath('played', true);
        $this->withToken($token)->postJson('/api/v1/site/games/cs2/rating', ['score' => 9])->assertOk()->assertJsonPath('mine', 9);
        $this->withToken($token)->putJson('/api/v1/site/games/pc', ['cpu' => 'Ryzen 5 5600', 'gpu' => 'RTX 3060', 'ram' => 16])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/site/games/cs2/pc-check')->assertOk()->assertJsonPath('configured', true);
        $this->withToken($token)->getJson('/api/v1/site/games/cs2/prices')->assertOk()->assertJsonStructure(['deals', 'wished']);
        $this->withToken($token)->getJson('/api/v1/site/games/cs2/playlists/mine')->assertOk()->assertJsonStructure(['playlists']);
        // «deals», «backlog» і «pc» — не ігри.
        $this->withToken($token)->getJson('/api/v1/site/games/deals')->assertOk()->assertJsonStructure(['giveaways']);
    }

    public function test_app_walks_newcomer_through_first_steps_like_the_site(): void
    {
        $user = User::factory()->create();
        $user->mergePref(['onboarded' => false]);
        $token = $this->app_token($user);
        $step = $this->withToken($token)->getJson('/api/v1/me')->json('user.onboarding');
        $this->assertContains($step, ['phone', 'mode']);
        $this->withToken($token)->postJson('/api/v1/site/start/phone')->assertSuccessful();
        $this->withToken($token)->putJson('/api/v1/site/settings/mode', ['mode' => 'gamer'])->assertOk();
        $this->assertSame('interests', $this->withToken($token)->getJson('/api/v1/me')->json('user.onboarding'));
        $this->withToken($token)->getJson('/api/v1/site/start')->assertOk()->assertJsonStructure(['games', 'servers']);
        $this->withToken($token)->postJson('/api/v1/site/start', ['games' => [], 'servers' => []])->assertSuccessful();
        $this->assertNull($this->withToken($token)->getJson('/api/v1/me')->json('user.onboarding'));
    }

    public function test_app_hides_frozen_profile_like_the_site(): void
    {
        $frozen = User::factory()->create(['frozen_at' => now()]);
        $this->withToken($this->app_token(User::factory()->create()))->getJson("/api/v1/users/{$frozen->username}")->assertNotFound()->assertJsonPath('message', 'Сторінку заморожено.');
        $this->withToken($this->app_token($frozen))->getJson("/api/v1/users/{$frozen->username}")->assertOk();
    }

    public function test_app_changes_notification_and_feed_settings_like_the_site(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $d = $this->withToken($token)->getJson('/api/v1/site/settings/appearance')->assertOk()->assertJsonStructure(['quiet', 'notify', 'muteWords', 'palette'])->json();
        $this->withToken($token)->putJson('/api/v1/site/settings/appearance', [
            'palette' => $d['palette'], 'languages' => [], 'looking_for_group' => false,
            'quiet_enabled' => true, 'quiet_from' => '22:30', 'quiet_to' => '07:00',
            'notify' => ['likes' => false], 'mute_words' => ['спойлер'], 'hide_spoilers' => true, 'seasonal' => false,
        ])->assertSuccessful();
        $this->assertSame(['спойлер'], $user->fresh()->pref('mute_words'));
        $this->assertFalse($user->fresh()->pref('seasonal'));
        $this->withToken($token)->patchJson('/api/v1/site/settings/streamer-mode', ['streamer_mode' => true])->assertSuccessful();
        $this->withToken($token)->patchJson('/api/v1/site/settings/notify-sound', ['notify_sound' => 'pixel'])->assertSuccessful();
        $this->withToken($token)->putJson('/api/v1/site/settings/account/profanity', ['hide' => true])->assertSuccessful();
        $prefs = $this->withToken($token)->getJson('/api/v1/me')->json('user.prefs');
        $this->assertTrue($prefs['streamer_mode']);
        $this->assertSame('pixel', $prefs['notify_sound']);
        $this->assertTrue($prefs['hide_profanity']);
    }

    public function test_app_manages_connections_data_and_profile_look(): void
    {
        Game::query()->create(['slug' => 'cs2', 'name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $this->withToken($token)->getJson('/api/v1/site/settings/account')->assertOk()->assertJsonStructure(['connections'])->assertJsonMissingPath('telegram');
        $this->assertSame(200, $this->withToken($token)->get('/api/v1/site/settings/account/export')->baseResponse->getStatusCode());
        $game = Game::query()->where('slug', 'cs2')->value('id');
        // Кольори теми беруться з обкладинки: без неї сервер чесно відмовляє (як на сайті).
        $this->withToken($token)->putJson('/api/v1/site/settings/game-theme', ['game_id' => $game])->assertStatus(422);
        $this->withToken($token)->putJson('/api/v1/site/settings/game-theme', ['game_id' => null])->assertSuccessful();
        $d = $this->withToken($token)->getJson('/api/v1/site/settings/appearance')->json();
        $blocks = array_reverse($d['profile_blocks']);
        $this->withToken($token)->putJson('/api/v1/site/settings/appearance', ['palette' => $d['palette'], 'languages' => [], 'looking_for_group' => false, 'quiet_enabled' => false, 'quiet_from' => '23:00', 'quiet_to' => '08:00', 'profile_blocks' => $blocks])->assertSuccessful();
        $this->assertSame($blocks, $this->withToken($token)->getJson('/api/v1/site/settings/appearance')->json('profile_blocks'));
    }

    public function test_app_composer_tools_publish_like_the_site(): void
    {
        $token = $this->app_token(User::factory()->create());
        $post = fn (array $fields) => $this->withToken($token)->post('/api/v1/posts', ['visibility' => 'public', ...$fields], ['Accept' => 'application/json']);
        // Стікер, опитування, спойлер, чернетка й відкладений запис — ті самі поля, що шле редактор сайту.
        $post(['sticker' => 'gg'])->assertCreated();
        $post(['body' => 'Хто сильніший?', 'poll' => ['question' => 'Хто?', 'options' => ['Я', 'Ти'], 'anonymous' => '0']])->assertCreated()->assertJsonPath('post.poll.question', 'Хто?');
        $post(['body' => 'Фінал серіалу', 'spoiler' => '1'])->assertCreated();
        $post(['body' => 'Ще допишу', 'draft' => '1'])->assertCreated();
        $post(['body' => 'Завтра зранку', 'publish_at' => now()->addDay()->toIso8601String()])->assertCreated();
    }

    public function test_app_reaches_community_rules_and_log_through_bridge(): void
    {
        $owner = User::factory()->create();
        $user = User::factory()->create();
        $community = Community::query()->create(['slug' => 'rules-club', 'name' => 'Rules Club', 'type' => 'group', 'privacy' => 'open', 'owner_id' => $owner->id, 'rules' => 'Без образ.', 'rules_accept' => true]);
        $community->memberships()->create(['user_id' => $owner->id, 'role' => 'owner', 'status' => 'active']);
        $token = $this->app_token($user);

        $this->withToken($token)->postJson('/api/v1/site/c/rules-club/join')->assertStatus(422);
        $this->withToken($token)->postJson('/api/v1/site/c/rules-club/rules/accept')->assertOk();
        $this->withToken($token)->postJson('/api/v1/site/c/rules-club/join');
        $this->assertDatabaseHas('community_members', ['community_id' => $community->id, 'user_id' => $user->id]);
        $this->withToken($this->app_token($owner))->getJson('/api/v1/site/c/rules-club/log')->assertOk()->assertJsonStructure(['entries']);
    }

    public function test_app_reaches_post_archive_through_bridge(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $post = Post::query()->create(['author_id' => $user->id, 'wall_type' => $user->getMorphClass(), 'wall_id' => $user->id, 'body' => 'Старий запис', 'visibility' => 'public']);

        $this->withToken($token)->postJson("/api/v1/site/posts/{$post->id}/archive")->assertOk()->assertJsonPath('archived', true);
        $this->withToken($token)->getJson('/api/v1/site/archive')->assertOk()->assertJsonCount(1, 'posts');
        $this->withToken($token)->putJson('/api/v1/site/settings/archive', ['auto' => 90])->assertOk()->assertJsonPath('auto', 90);
    }

    public function test_app_reaches_read_later_and_keyword_alerts_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $post = Post::factory()->create(['visibility' => 'public']);
        $this->withToken($token)->postJson("/api/v1/site/posts/{$post->id}/later")->assertOk()->assertJsonPath('later', true);
        $this->withToken($token)->getJson('/api/v1/site/later')->assertOk()->assertJsonCount(1, 'posts');
        $this->withToken($token)->postJson('/api/v1/site/settings/keyword-alerts', ['keyword' => 'патч'])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/settings/keyword-alerts')->assertOk()->assertJsonPath('keywords', ['патч']);
    }

    public function test_app_reports_content_and_sees_own_reports_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $post = Post::factory()->create(['visibility' => 'public']);
        $this->withToken($token)->postJson('/api/v1/site/report', ['type' => 'post', 'id' => $post->id, 'reason' => 'spam'])->assertCreated();
        $this->withToken($token)->getJson('/api/v1/site/settings/reports')->assertOk()->assertJsonPath('reports.0.status', 'pending');
    }

    public function test_app_restores_from_the_trash_through_bridge(): void
    {
        $me = User::factory()->create();
        $token = $this->app_token($me);
        $post = Post::factory()->create(['author_id' => $me->id]);
        $this->withToken($token)->deleteJson("/api/v1/posts/{$post->id}")->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/settings/trash')->assertOk()->assertJsonPath('items.0.id', $post->id);
        $this->withToken($token)->postJson("/api/v1/site/settings/trash/post/{$post->id}")->assertOk();
        $this->assertNotSoftDeleted($post);
    }

    public function test_app_reaches_support_tickets_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->postJson('/api/v1/site/support', ['category' => 'bug', 'subject' => 'Падає плеєр', 'body' => 'Після перемотування застосунок закривається.'])->assertCreated();
        $id = $this->withToken($token)->getJson('/api/v1/site/support')->assertOk()->json('tickets.0.id');
        $this->withToken($token)->getJson("/api/v1/site/support/{$id}")->assertOk()->assertJsonCount(1, 'messages');
        $this->withToken($token)->postJson("/api/v1/site/support/{$id}/reply", ['body' => 'Ще деталі'])->assertOk()->assertJsonCount(2, 'messages');
    }

    public function test_app_reads_help_center_as_json(): void
    {
        // Довідка відкрита й без входу, і через міст.
        $this->getJson('/api/v1/help')->assertOk()->assertJsonStructure(['categories', 'popular']);
        $this->getJson('/api/v1/help/support/tickets')->assertOk()->assertJsonPath('article.slug', 'tickets')->assertJsonStructure(['article' => ['blocks'], 'related']);
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/help/feed')->assertOk()->assertJsonPath('category.slug', 'feed');
    }

    public function test_app_votes_in_polls_through_bridge(): void
    {
        $author = User::factory()->create();
        $this->actingAs($author)->post('/posts', ['visibility' => 'public', 'poll' => ['question' => 'Яка гра?', 'options' => ['CS2', 'Dota']]]);
        $post = Post::query()->with('poll.options')->latest('id')->firstOrFail();
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->postJson("/api/v1/site/posts/{$post->id}/poll", ['option_id' => $post->poll->options[0]->id])->assertOk()->assertJsonPath('total', 1);
    }

    public function test_app_edits_character_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/settings/character')->assertOk()->assertJsonPath('parts.hair', 21)->assertJsonPath('parts.extra', 8);
        $this->withToken($token)->putJson('/api/v1/site/me/character', ['character' => ['hair' => 3, 'bg' => 2]])->assertOk()->assertJsonPath('character.hair', 3)->assertJsonPath('character.skin', 5);
    }

    public function test_app_hosts_and_joins_live_shows_through_bridge(): void
    {
        Http::fake();
        app(SiteSettings::class)->put(['livekit_url' => 'wss://voice.test', 'livekit_api_key' => 'key']);
        config(['services.livekit.secret' => str_repeat('s', 32)]);
        $host = $this->app_token(User::factory()->create());
        $id = $this->withToken($host)->postJson('/api/v1/site/shows', ['title' => 'Ранкова кава', 'format' => 'double'])->assertCreated()->json('show.id');
        $this->withToken($host)->getJson('/api/v1/site/shows')->assertOk()->assertJsonPath('live.0.id', $id);
        $this->withToken($host)->getJson('/api/v1/site/shows/pulse')->assertOk()->assertJsonPath('live', 1);
        $listener = $this->app_token(User::factory()->create());
        $this->withToken($listener)->postJson("/api/v1/site/shows/{$id}/join")->assertOk()->assertJsonStructure(['url', 'token', 'identity']);
        $this->withToken($listener)->postJson("/api/v1/site/shows/{$id}/hand", ['raised' => true])->assertOk()->assertJsonPath('me.hand', true);
        $this->withToken($host)->getJson("/api/v1/site/shows/{$id}")->assertOk()->assertJsonPath('show.guest_seats', 2)->assertJsonCount(1, 'hands');
    }

    public function test_app_votes_for_movie_of_week_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $movie = Movie::query()->create(['slug' => 'week-pick', 'type' => 'movie', 'title' => 'Вибір тижня', 'is_published' => true]);
        $this->withToken($token)->getJson('/api/v1/site/cinema/week')->assertOk()->assertJsonPath('candidates.0.id', $movie->id);
        $this->withToken($token)->postJson("/api/v1/site/cinema/week/{$movie->slug}")->assertOk()->assertJsonPath('mine', $movie->id)->assertJsonPath('total', 1);
    }

    public function test_app_comments_and_ranks_movie_lists_through_bridge(): void
    {
        $owner = User::factory()->create();
        $token = $this->app_token(User::factory()->create());
        $list = MovieList::query()->create(['user_id' => $owner->id, 'title' => 'Топ-3', 'is_public' => true, 'is_ranked' => true]);
        $this->withToken($token)->postJson("/api/v1/site/cinema/lists/{$list->id}/comments", ['body' => 'Класна добірка'])->assertOk()->assertJsonPath('comments_count', 1);
        $this->withToken($token)->getJson("/api/v1/site/cinema/lists/{$list->id}/comments")->assertOk()->assertJsonPath('comments.0.body', 'Класна добірка');
        $this->withToken($token)->putJson("/api/v1/site/cinema/lists/{$list->id}/order", ['ids' => []])->assertForbidden();
    }

    public function test_app_reads_friend_activity_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/feed/activity')->assertOk()->assertJsonPath('items', []);
        $this->withToken($token)->getJson('/api/v1/site/feed/fresh?tab=friends&after=0&hour=12')->assertOk()->assertJsonPath('count', 0);
    }

    public function test_app_reads_side_widgets_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/feed/widgets')->assertOk()->assertJsonStructure(['music', 'cinema', 'giveaways', 'gamecast', 'livecast']);
    }

    public function test_app_requests_data_archive_through_bridge(): void
    {
        Queue::fake();
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->postJson('/api/v1/site/settings/account/exports')->assertSuccessful();
        Queue::assertPushed(BuildDataExport::class);
        $this->withToken($token)->putJson('/api/v1/site/settings/account/login-alerts', ['on' => false])->assertSuccessful();
    }

    public function test_app_reads_promo_banner_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/promo/slot/feed')->assertOk()->assertJsonPath('banner', null);
    }

    public function test_app_creates_and_votes_chat_poll_through_bridge(): void
    {
        $owner = User::factory()->create();
        $member = User::factory()->create();
        app(FriendshipService::class)->request($owner, $member);
        app(FriendshipService::class)->accept($member, $owner);
        $chat = app(Messenger::class)->createGroup($owner, 'Рейд', [$member->id]);
        $token = $this->app_token($member);
        $poll = $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/polls", ['question' => 'Коли?', 'options' => ['Сьогодні', 'Завтра']])->assertCreated()->json('message.id');
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/messages/{$poll}/vote", ['options' => [1]])->assertOk()->assertJsonPath('message.poll.options.1.count', 1);
    }

    public function test_app_reads_gamification_sections_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/level')->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/rewards')->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/cards')->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/cards/list?have=owned')->assertOk()->assertJsonStructure(['cards', 'next']);
        $this->withToken($token)->getJson('/api/v1/site/cards/chance?crystals=0')->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/season-events')->assertOk();
    }

    public function test_app_reads_live_transparency_and_imports_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/streams/live')->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/transparency')->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/games/steam-import')->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/cinema/import')->assertOk();
    }

    public function test_app_sets_slow_mode_through_bridge(): void
    {
        $user = User::factory()->create();
        $post = Post::factory()->create(['author_id' => $user->id]);
        $token = $this->app_token($user);
        $this->withToken($token)->postJson("/api/v1/site/posts/{$post->id}/slow-mode", ['seconds' => 60])->assertSuccessful();
    }

    public function test_app_previews_anime_list_import_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $csv = UploadedFile::fake()->createWithContent('anixart.csv', "#,Название,Оригинал,Альтернативные,Год,Статус\n1,Невідомий тайтл,Unknown,Не указаны,2020,Смотрю\n");
        $this->withToken($token)->post('/api/v1/site/cinema/import/preview', ['source' => 'anixart', 'file' => $csv], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('source', 'anixart')->assertJsonStructure(['preview' => ['matched', 'missing', 'total']]);
    }

    public function test_app_reaches_family_charter_wiki_relations_and_history_through_bridge(): void
    {
        $server = GtaServer::query()->create(['slug' => 'c-rp', 'name' => 'C RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $owner = User::factory()->create();
        $family = app(FamilyService::class)->create($owner, ['server_id' => $server->id, 'name' => 'Corleone', 'tag' => 'CRL', 'rp_nickname' => 'Vito_Corleone', 'static_id' => '7']);
        $token = $this->app_token($owner);
        $quiz = [['q' => 'Звіт до?', 'options' => ['20:00', '23:00'], 'correct' => 1]];

        $this->withToken($token)->putJson("/api/v1/site/f/{$family->slug}/settings/charter", ['text' => 'Повага.', 'quiz' => $quiz, 'pass' => 100])->assertSuccessful();
        $this->withToken($token)->getJson("/api/v1/site/f/{$family->slug}/charter")->assertOk()->assertJsonPath('quiz.0.q', 'Звіт до?');
        $this->withToken($token)->postJson("/api/v1/site/f/{$family->slug}/wiki", ['title' => 'Як подавати звіти', 'body' => '…'])->assertOk();
        $this->withToken($token)->getJson("/api/v1/site/f/{$family->slug}/wiki")->assertOk()->assertJsonCount(1, 'pages');
        // T48: мапа сім’ї.
        $this->withToken($token)->post("/api/v1/site/f/{$family->slug}/map", ['name' => 'Місто', 'image' => UploadedFile::fake()->image('map.png', 400, 300)], ['Accept' => 'application/json'])->assertSuccessful();
        $this->withToken($token)->getJson("/api/v1/site/f/{$family->slug}/map")->assertOk()->assertJsonPath('maps.0.name', 'Місто')->assertJsonStructure(['kinds', 'events', 'max_maps']);
        $this->withToken($token)->getJson("/api/v1/site/f/{$family->slug}/relations")->assertOk()->assertJsonStructure(['relations', 'candidates']);
        $this->withToken($token)->getJson("/api/v1/site/f/{$family->slug}/bank")->assertOk()->assertJsonCount(8, 'chart');
        $this->withToken($token)->get("/api/v1/site/f/{$family->slug}/bank/export")->assertOk();
        $this->withToken($token)->postJson("/api/v1/site/f/{$family->slug}/settings/template", ['key' => 'friendly'])->assertSuccessful();
        $this->withToken($token)->postJson("/api/v1/site/f/{$family->slug}/settings/template/share", ['share' => true])->assertSuccessful();
        $this->withToken($token)->getJson("/api/v1/site/f/{$family->slug}/settings")->assertOk()->assertJsonPath('templates.shared', true);
        $this->withToken($token)->getJson("/api/v1/site/f/{$family->slug}/history")->assertOk()->assertJsonStructure(['events', 'achievements']);
    }

    public function test_app_joins_family_shift_as_partner_and_foreman_approves_through_bridge(): void
    {
        $server = GtaServer::query()->create(['slug' => 'd-rp', 'name' => 'D RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $owner = User::factory()->create();
        $family = app(FamilyService::class)->create($owner, ['server_id' => $server->id, 'name' => 'Barzini', 'tag' => 'BRZ', 'rp_nickname' => 'Emilio_Barzini', 'static_id' => '3']);
        $mate = User::factory()->create();
        FamilyMember::query()->create(['family_id' => $family->id, 'user_id' => $mate->id, 'rp_nickname' => 'Rocco_Lampone', 'static_id' => '4', 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
        $shift = FamilyShift::query()->create(['family_id' => $family->id, 'title' => 'Склад', 'starts_at' => now()->addHour(), 'ends_at' => now()->addHours(3),
            'member_id' => $family->members()->where('user_id', $owner->id)->value('id'), 'goal' => ['type' => 'contract', 'tier' => null, 'count' => 2]]);

        $this->withToken($this->app_token($mate))->postJson("/api/v1/site/f/{$family->slug}/shifts/{$shift->id}/join")->assertSuccessful();
        $partner = $shift->partners()->firstOrFail();
        $this->withToken($this->app_token($owner))->postJson("/api/v1/site/f/{$family->slug}/shifts/{$shift->id}/partners/{$partner->id}", ['accept' => true])->assertSuccessful();
        $this->assertSame('approved', $partner->fresh()->status);
        $this->withToken($this->app_token($mate))->postJson("/api/v1/site/f/{$family->slug}/shifts/{$shift->id}/leave")->assertSuccessful();
        $this->assertSame(0, $shift->partners()->count());
    }

    public function test_app_profile_gets_deferred_blocks_through_bridge(): void
    {
        $owner = User::factory()->create();
        // Відкладені на сайті блоки (Inertia::defer) застосунок отримує одразу — окремо їх не догружає.
        $this->withToken($this->app_token(User::factory()->create()))->getJson('/api/v1/site/u/'.$owner->username)
            ->assertOk()->assertJsonStructure(['achievements', 'tieredBadges', 'together', 'steamLibrary', 'characters']);
    }

    public function test_app_reaches_match_stats_and_cs2_inventory_through_bridge(): void
    {
        Http::fake([
            'api.opendota.com/api/players/*/wl' => Http::response(['win' => 1, 'lose' => 1]),
            'api.opendota.com/api/players/*/recentMatches' => Http::response([['match_id' => 5, 'player_slot' => 1, 'radiant_win' => true, 'hero_id' => 1, 'kills' => 1, 'deaths' => 1, 'assists' => 1]]),
            'api.opendota.com/api/players/*' => Http::response(['profile' => ['personaname' => 'Neo'], 'rank_tier' => 31]),
            'api.opendota.com/api/heroes' => Http::response([]),
            'steamcommunity.com/*' => Http::response(['assets' => [], 'descriptions' => []]),
        ]);
        $owner = User::factory()->create(['steam_id' => '76561198000000001']);
        $friend = User::factory()->create(['steam_id' => '76561198000000002']);
        $token = $this->app_token($friend);
        $this->withToken($token)->getJson("/api/v1/site/u/{$owner->username}/matches")->assertOk()->assertJsonStructure(['cs2', 'dota', 'faceit']);
        $this->withToken($token)->getJson("/api/v1/site/u/{$owner->username}/matches/compare")->assertOk()->assertJsonStructure(['me', 'them']);
        $this->withToken($this->app_token($owner))->postJson('/api/v1/site/matches/share', ['game' => 'dota', 'match_id' => '5'])->assertCreated();
        $this->withToken($token)->getJson("/api/v1/site/u/{$owner->username}/inventory")->assertOk()->assertJsonStructure(['inventory', 'hidden', 'own']);
        $this->withToken($token)->putJson('/api/v1/site/settings/inventory', ['hidden' => true])->assertOk()->assertJsonPath('hidden', true);
    }

    public function test_app_sets_color_vision_mode_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->patchJson('/api/v1/site/settings/color-vision', ['color_vision' => 'tritanopia'])->assertSuccessful();
    }

    public function test_app_picks_profile_skin_through_bridge(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/settings/profile-skin')->assertOk()->assertJsonStructure(['skins' => [['id', 'name', 'colors', 'locked']], 'selected', 'level']);
        $this->withToken($token)->putJson('/api/v1/site/settings/profile-skin', ['skin' => 'forest'])->assertOk()->assertJsonPath('selected', 'forest');
        // Музика скіна: увімкнути на своїй сторінці й вимкнути автоплей чужих.
        $this->withToken($token)->putJson('/api/v1/site/settings/profile-skin', ['music' => true, 'autoplay' => false])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/settings/profile-skin')->assertJsonPath('music', true)->assertJsonPath('autoplay', false);
    }

    public function test_app_reaches_today_brief_help_assistant_and_ai_teammates_through_bridge(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);

        $this->withToken($token)->getJson('/api/v1/site/today')->assertOk()->assertJsonStructure(['date', 'facts', 'summary', 'ai']);
        $this->withToken($token)->postJson('/api/v1/site/help-assistant', ['question' => 'як створити сім’ю?'])
            ->assertOk()->assertJsonStructure(['answer', 'sources', 'ai']);
        $this->withToken($token)->postJson('/api/v1/site/party/match/ai', ['query' => 'шукаю двох у CS2 ввечері з мікрофоном'])
            ->assertOk()->assertJsonStructure(['criteria' => ['games', 'times', 'mic'], 'matches', 'ai'])
            ->assertJsonPath('criteria.mic', true)->assertJsonPath('criteria.times.0', 'evening');
    }

    public function test_app_changes_family_server_through_bridge(): void
    {
        $servers = [GtaServer::query()->create(['slug' => 'a-rp', 'name' => 'A RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']),
            GtaServer::query()->create(['slug' => 'b-rp', 'name' => 'B RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed'])];
        $owner = User::factory()->create();
        $family = app(FamilyService::class)->create($owner, ['server_id' => $servers[0]->id, 'name' => 'Scaletta', 'tag' => 'SCL', 'rp_nickname' => 'Marco_Scaletta', 'static_id' => '1']);
        $token = $this->app_token($owner);
        $this->withToken($token)->getJson("/api/v1/site/f/{$family->slug}/settings")->assertOk()->assertJsonPath('server.can_change', true);
        $this->withToken($token)->putJson("/api/v1/site/f/{$family->slug}/settings/server", ['server_id' => $servers[1]->id])->assertSuccessful();
        $this->assertSame($servers[1]->id, $family->fresh()->server_id);
    }

    public function test_app_reads_and_sets_background_like_site(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.background.preset', 'aurora')->assertJsonPath('user.background.image', null);

        // Фірмовий фон з Адмінка → Дизайн з'являється серед сцен і стає типовим, якщо адмін так вирішив.
        app(SiteSettings::class)->put([Backgrounds::SETTING => ['desktop' => null, 'mobile' => 'backgrounds/m.webp', 'default' => true]]);
        $this->withToken($token)->getJson('/api/v1/me')->assertJsonPath('user.background.preset', 'custom')->assertJsonPath('user.background.presets.0', 'custom');

        $this->withToken($token)->putJson('/api/v1/site/settings/appearance/background', ['background' => 'ocean'])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/me')->assertJsonPath('user.background.preset', 'ocean');

        // Відеофон з бібліотеки адмінки — лише з GameCon+; посилання YouTube більше не приймаються.
        $video = VideoBackground::create(['title' => 'Неон', 'mobile_path' => 'backgrounds/videos/m.mp4', 'desktop_path' => 'backgrounds/videos/d.mp4']);
        Backgrounds::forgetVideos();
        $this->withToken($token)->getJson('/api/v1/me')->assertJsonPath('user.background.videos.0.id', $video->id);
        $this->withToken($token)->putJson('/api/v1/site/settings/appearance/background', ['background_video' => $video->id])->assertStatus(422);
        $this->withToken($token)->putJson('/api/v1/site/settings/appearance/background', ['background_video' => 'https://youtu.be/dQw4w9WgXcQ'])->assertStatus(422);

        $plus = User::factory()->create(['plus_until' => now()->addMonth()]);
        $plusToken = $this->app_token($plus);
        $this->withToken($plusToken)->putJson('/api/v1/site/settings/appearance/background', ['background_video' => $video->id])->assertSuccessful();
        $this->withToken($plusToken)->getJson('/api/v1/me')
            ->assertJsonPath('user.background.video.id', $video->id)
            ->assertJsonPath('user.background.video.mobile', Storage::disk('public')->url('backgrounds/videos/m.mp4'));

        // Адмін сховав відеофон — у людини повертається сцена.
        $video->update(['is_active' => false]);
        Backgrounds::forgetVideos();
        $this->withToken($plusToken)->getJson('/api/v1/me')->assertJsonPath('user.background.video', null);
    }

    public function test_app_reads_broadcast_recordings_like_site(): void
    {
        Http::preventStrayRequests();
        Http::fake(['voice.gamecon.test/*' => Http::response(['egressId' => 'EG_app'], 200), 's3.gamecon.test/*' => Http::response('', 204)]);
        $settings = app(SiteSettings::class);
        $settings->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon',
            'backup_s3_endpoint' => 'https://s3.gamecon.test', 'backup_s3_bucket' => 'vod', 'backup_s3_key' => 'AKIATEST']);
        $settings->putSecret('livekit_api_secret', 'test-livekit-secret-0123456789');
        $settings->putSecret('backup_s3_secret', 's3-test-secret');
        $host = User::factory()->create();
        $token = $this->app_token($host);
        $recording = BroadcastRecording::query()->create(['user_id' => $host->id, 'kind' => 'livecast', 'source_id' => 1, 'title' => 'Рейд',
            'status' => BroadcastRecording::READY, 'file_key' => 'recordings/a.mp4', 'duration' => 300]);

        $this->withToken($token)->getJson('/api/v1/site/recordings?kind=livecast')->assertOk()->assertJsonPath('recordings.0.id', $recording->id)->assertJsonPath('available', true);
        $this->withToken($token)->getJson("/api/v1/site/recordings?user={$host->id}")->assertOk()->assertJsonCount(1, 'recordings');
        $this->withToken($token)->getJson("/api/v1/site/recordings/{$recording->id}")->assertOk()->assertJsonPath('recording.mine', true);
        $this->withToken($token)->getJson("/api/v1/site/recordings/{$recording->id}/media")->assertOk()->assertJsonStructure(['url']);
        $this->withToken($token)->postJson("/api/v1/site/recordings/{$recording->id}/marks", ['at' => 30, 'label' => 'Старт'])->assertCreated();
        $mark = $recording->marks()->sole();
        $this->withToken($token)->deleteJson("/api/v1/site/recordings/{$recording->id}/marks/{$mark->id}")->assertOk()->assertJsonCount(0, 'marks');
        Queue::fake();
        $this->withToken($token)->postJson("/api/v1/site/recordings/{$recording->id}/cut", ['start' => 10, 'end' => 40, 'title' => 'Момент'])->assertCreated();
        $this->withToken($token)->deleteJson("/api/v1/site/recordings/{$recording->id}")->assertOk();
    }

    public function test_app_reaches_livecast_extras_like_site(): void
    {
        Http::preventStrayRequests();
        Http::fake(['voice.gamecon.test/*' => Http::response([], 200)]);
        $settings = app(SiteSettings::class);
        $settings->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon']);
        $settings->putSecret('livekit_api_secret', 'test-livekit-secret-0123456789');
        $host = User::factory()->create();
        $token = $this->app_token($host);
        $id = $this->withToken($token)->postJson('/api/v1/site/livecast', ['title' => 'Міст'])->assertCreated()->json('broadcast.id');

        $this->withToken($token)->putJson("/api/v1/site/livecast/{$id}/goals", ['goals' => [['kind' => 'likes', 'target' => 5]]])->assertOk();
        $this->withToken($token)->postJson("/api/v1/site/livecast/{$id}/poll", ['options' => ['A', 'B']])->assertOk()->assertJsonPath('poll.open', true);
        $this->withToken($token)->deleteJson("/api/v1/site/livecast/{$id}/poll")->assertOk();
        $this->withToken($token)->getJson("/api/v1/site/livecast/{$id}/raid-targets")->assertOk()->assertJsonStructure(['targets']);
        $this->withToken($token)->getJson('/api/v1/site/livecast/schedule')->assertOk()->assertJsonStructure(['mine', 'upcoming']);
        $this->withToken($token)->postJson("/api/v1/site/livecast/{$id}/end")->assertSuccessful();
        $this->withToken($token)->getJson("/api/v1/site/livecast/{$id}/summary")->assertOk()->assertJsonStructure(['summary' => ['duration_minutes', 'goals', 'highlights']]);
    }

    public function test_app_reaches_streamer_media_like_site(): void
    {
        Http::preventStrayRequests();
        Http::fake(['voice.gamecon.test/*' => Http::response([], 200)]);
        Storage::fake('public');
        $settings = app(SiteSettings::class);
        $settings->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon']);
        $settings->putSecret('livekit_api_secret', 'test-livekit-secret-0123456789');
        $host = User::factory()->create();
        $token = $this->app_token($host);
        $id = $this->withToken($token)->postJson('/api/v1/site/livecast', ['title' => 'Міст 8B'])->assertCreated()->json('broadcast.id');
        $this->withToken($token)->postJson("/api/v1/site/livecast/{$id}/end")->assertSuccessful();

        $this->withToken($token)->getJson("/api/v1/site/livecast/{$id}/highlights")->assertOk()->assertJsonStructure(['highlights']);
        $this->withToken($token)->postJson("/api/v1/site/livecast/{$id}/highlights")->assertOk();
        $this->withToken($token)->postJson('/api/v1/site/covers', ['target' => 'livecast', 'id' => $id])->assertOk()->assertJsonStructure(['url', 'caption']);
        $this->withToken($token)->getJson('/api/v1/site/media-kit')->assertOk()->assertJsonStructure(['kit' => ['audience', 'streams', 'url']]);
        $this->withToken($token)->patchJson('/api/v1/site/media-kit', ['public' => true])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/moments/votes')->assertOk()->assertJsonStructure(['games']);
    }

    public function test_app_reaches_costream_and_restream_like_site(): void
    {
        Http::preventStrayRequests();
        Http::fake(['voice.gamecon.test/*' => Http::response([], 200)]);
        $settings = app(SiteSettings::class);
        $settings->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon']);
        $settings->putSecret('livekit_api_secret', 'test-livekit-secret-0123456789');
        $host = User::factory()->create();
        $friend = User::factory()->create();
        app(FriendshipService::class)->request($host, $friend);
        app(FriendshipService::class)->accept($friend, $host);
        $token = $this->app_token($host);
        $friendToken = $this->app_token($friend);
        $id = $this->withToken($token)->postJson('/api/v1/site/livecast', ['title' => 'Міст 8C'])->assertCreated()->json('broadcast.id');

        $this->withToken($token)->getJson("/api/v1/site/livecast/{$id}/costream/friends")->assertOk()->assertJsonStructure(['friends']);
        $this->withToken($token)->postJson("/api/v1/site/livecast/{$id}/costream/invite/{$friend->id}")->assertOk()->assertJsonStructure(['costream' => ['layout', 'members', 'live', 'max']]);
        $this->withToken($friendToken)->getJson('/api/v1/site/livecast/costream/invites')->assertOk()->assertJsonCount(1, 'invites');
        $this->withToken($friendToken)->postJson("/api/v1/site/livecast/{$id}/costream/accept")->assertOk();
        $this->withToken($token)->patchJson("/api/v1/site/livecast/{$id}/costream/layout", ['layout' => 'grid'])->assertOk();
        $this->withToken($friendToken)->deleteJson("/api/v1/site/livecast/{$id}/costream")->assertOk();
        $this->withToken($token)->putJson("/api/v1/site/livecast/{$id}/restream", ['platforms' => ['twitch']])->assertOk()->assertJsonPath('broadcast.restream.0.key', 'twitch');
    }

    public function test_app_reaches_clan_league(): void
    {
        $game = Game::query()->create(['slug' => 'cs2', 'name' => 'CS2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $staff = User::factory()->create(['role' => User::ROLE_MODERATOR]);
        $homeLeader = User::factory()->create();
        $awayLeader = User::factory()->create();
        $staffToken = $this->app_token($staff);
        $homeToken = $this->app_token($homeLeader);
        $awayToken = $this->app_token($awayLeader);
        foreach ([[$homeToken, 'Natus', 'navi'], [$awayToken, 'Virtus', 'vp']] as [$token, $name, $tag]) {
            $this->withToken($token)->postJson('/api/v1/site/clans', ['type' => 'clan', 'name' => $name, 'tag' => $tag, 'type' => 'clan', 'game_id' => $game->id, 'features' => ['news'], 'join_mode' => 'request'])->assertOk();
        }
        $home = Clan::query()->where('tag', 'NAVI')->sole();
        $away = Clan::query()->where('tag', 'VP')->sole();

        $this->withToken($staffToken)->postJson('/api/v1/site/clans/league/seasons', ['title' => 'Зимовий сезон', 'starts_at' => now()->subHour()->toDateTimeString(), 'ends_at' => now()->addMonth()->toDateTimeString()])
            ->assertOk()->assertJsonPath('ok', true);
        $this->withToken($homeToken)->postJson("/api/v1/site/clans/{$home->slug}/league/join")->assertOk();
        $this->withToken($awayToken)->postJson("/api/v1/site/clans/{$away->slug}/league/join")->assertOk();
        $this->withToken($homeToken)->postJson("/api/v1/site/clans/{$home->slug}/league/challenge", ['opponent_id' => $away->id])->assertOk();
        $match = ClanLeagueMatch::query()->sole();
        $this->withToken($awayToken)->postJson("/api/v1/site/clans/{$away->slug}/league/matches/{$match->id}/accept")->assertOk();
        $this->withToken($awayToken)->postJson("/api/v1/site/clans/{$away->slug}/league/matches/{$match->id}/report", ['home_score' => 0, 'away_score' => 2])->assertOk();
        $this->withToken($homeToken)->postJson("/api/v1/site/clans/{$home->slug}/league/matches/{$match->id}/dispute")->assertOk();
        $this->withToken($staffToken)->postJson("/api/v1/site/clans/league/matches/{$match->id}/resolve", ['home_score' => 1, 'away_score' => 2])->assertOk();

        $this->withToken($homeToken)->getJson('/api/v1/site/clans/league')->assertOk()
            ->assertJsonPath('table.0.clan.id', $away->id)
            ->assertJsonPath('table.0.rating', 1016)
            ->assertJsonPath('my_clans.0.league.entry.rating', 984);
        $this->withToken($homeToken)->getJson("/api/v1/site/clans/{$home->slug}")->assertOk()->assertJsonPath('league.matches.0.status', 'resolved');
        $this->withToken($staffToken)->postJson('/api/v1/site/clans/league/seasons/'.ClanLeagueSeason::query()->value('id').'/finish')->assertOk();
    }

    public function test_app_reaches_sections_choice(): void
    {
        $token = $this->app_token(User::factory()->create());
        $this->withToken($token)->getJson('/api/v1/site/settings/sections')->assertOk()->assertJsonStructure(['presets', 'goals', 'choice', 'catalog']);
        $this->withToken($token)->putJson('/api/v1/site/settings/sections', ['mode' => 'custom', 'goals' => ['family']])->assertOk()->assertJsonPath('choice.goals', ['family']);
        $this->withToken($token)->postJson('/api/v1/site/settings/sections/add', ['key' => 'music'])->assertOk();
        // Група 1: режим за обставинами, на пристрій, перемикач, вигляд, підказка, поділитися.
        $this->withToken($token)->putJson('/api/v1/site/settings/sections/rules', ['rules' => [['when' => 'game', 'mode' => 'gamer']]])->assertOk()->assertJsonPath('rules.0.when', 'game');
        $this->withToken($token)->putJson('/api/v1/site/settings/sections/devices', ['watch' => 'minimal'])->assertOk()->assertJsonPath('device_modes.watch', 'minimal');
        $this->withToken($token)->putJson('/api/v1/site/settings/sections/look', ['on' => false])->assertOk()->assertJsonPath('look.on', false);
        $this->withToken($token)->postJson('/api/v1/site/settings/sections/hint/dismiss')->assertOk();
        $this->withToken($token)->postJson('/api/v1/site/settings/sections/switch', ['mode' => 'minimal'])->assertOk();
        $this->withToken($token)->deleteJson('/api/v1/site/settings/sections/switch')->assertOk();
        $code = $this->withToken($token)->getJson('/api/v1/site/settings/sections/share')->assertOk()->json('code');
        $this->withToken($token)->getJson('/api/v1/site/settings/sections/shared/'.$code)->assertOk();
        $this->withToken($token)->postJson('/api/v1/site/settings/sections/import', ['code' => $code])->assertOk();
    }

    /** Група 10 «Профіль і соціальне»: статус, питання, картки, вітрина, значок, добірки — через міст. */
    public function test_app_reaches_menu_order(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $this->withToken($token)->putJson('/api/v1/site/settings/navigation/order', ['order' => ['friends', 'profile']])
            ->assertOk()->assertJsonPath('menu_order', ['friends', 'profile']);
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.menu_order', ['friends', 'profile']);
    }

    public function test_app_reaches_partner_programs(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $this->withToken($token)->getJson('/api/v1/site/settings/partner')->assertOk()->assertJsonStructure(['programs', 'perks', 'grants', 'studio', 'clans']);
        $this->withToken($token)->postJson('/api/v1/site/settings/partner', ['program' => 'creator_stream', 'link' => 'https://twitch.tv/me'])
            ->assertOk()->assertJsonPath('pending', true);
    }

    public function test_app_reaches_profile_social(): void
    {
        $user = User::factory()->create();
        $token = $this->app_token($user);
        $this->withToken($token)->getJson('/api/v1/site/settings/social')->assertOk()->assertJsonStructure(['voice', 'showcase', 'badge', 'maxVoice']);
        $this->withToken($token)->patchJson('/api/v1/site/settings/social', ['questions_open' => true])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/u/'.$user->username.'/social')->assertOk()->assertJsonStructure(['status', 'founder', 'voice']);
        $this->withToken($token)->getJson('/api/v1/site/profile/questions')->assertOk()->assertJsonStructure(['questions']);
        $this->withToken($token)->getJson('/api/v1/site/player-cards')->assertOk()->assertJsonStructure(['quota', 'seasons']);
        $this->withToken($token)->putJson('/api/v1/site/profile/showcase', ['blocks' => ['status', 'voice', 'timeline'], 'privacy' => ['voice' => 'friends']])->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/u/'.$user->username.'/timeline')->assertOk();
    }

    /**
     * Міст застосунку закритий тими самими розділами, що й сайт: маршрут, випадково поставлений у чужу групу
     * (лобі під «Іграми», пульс під «Сім’єю»), ламає застосунок і годинник у режимах без цього розділу.
     */
    public function test_bridge_routes_are_gated_by_the_same_sections_as_the_site(): void
    {
        $core = app(ModuleManager::class)->all()->where('core', true)->keys()->all();
        $sections = function (RoutingRoute $route) use ($core): array {
            $out = [];
            foreach ($route->gatherMiddleware() as $middleware) {
                if (is_string($middleware) && str_starts_with($middleware, 'module:') && ! in_array(substr($middleware, 7), $core, true)) {
                    $out[] = substr($middleware, 7);
                }
            }
            sort($out);

            return array_values(array_unique($out));
        };
        $web = [];
        $bridge = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $uri = $route->uri();
            foreach ($route->methods() as $method) {
                if ($method === 'HEAD') {
                    continue;
                }
                if (str_starts_with($uri, 'api/v1/site/')) {
                    $bridge[$method.' '.substr($uri, 12)] = $sections($route);
                } elseif (! str_starts_with($uri, 'api/')) {
                    $web[$method.' '.$uri] = $sections($route);
                }
            }
        }
        $mismatch = [];
        foreach ($bridge as $key => $modules) {
            if (isset($web[$key]) && $web[$key] !== $modules) {
                $mismatch[] = $key.' — сайт: ['.implode(', ', $web[$key]).'], застосунок: ['.implode(', ', $modules).']';
            }
        }

        $this->assertSame([], $mismatch, "Розділи моста не збігаються з сайтом:\n".implode("\n", $mismatch));
    }

    public function test_app_bridge_has_leader_panel_player_reports_and_music_resume(): void
    {
        $paths = collect(Route::getRoutes()->getRoutes())->map(fn (RoutingRoute $r) => $r->uri())->flip();
        foreach (['leader', 'music/connect/resume', 'cinema/{movie}/broken'] as $path) {
            $this->assertTrue($paths->has('api/v1/site/'.$path), $path);
        }
    }

    public function test_app_manages_community_like_site(): void
    {
        $owner = User::factory()->create();
        $member = User::factory()->create();
        $service = app(CommunityService::class);
        $community = $service->create($owner, ['name' => 'Рейдери', 'type' => 'group', 'privacy' => 'open', 'category' => 'games']);
        $service->join($community, $member);
        $community->update(['premoderation' => true]);
        $base = '/api/v1/site/c/'.$community->slug;
        $as = fn (User $user) => $this->withToken($this->app_token($user));
        $post = Post::factory()->create(['author_id' => $member->id, 'wall_type' => $community->getMorphClass(), 'wall_id' => $community->id, 'is_pending' => true]);
        $other = Post::factory()->create(['author_id' => $member->id, 'wall_type' => $community->getMorphClass(), 'wall_id' => $community->id, 'is_pending' => true]);

        $as($member)->postJson("$base/queue/{$post->id}")->assertForbidden();
        $as($owner)->getJson($base)->assertOk()->assertJsonCount(2, 'queue');
        $as($owner)->postJson("$base/queue/{$post->id}")->assertOk();
        $as($owner)->deleteJson("$base/queue/{$other->id}")->assertOk();
        $this->assertFalse((bool) $post->fresh()->is_pending);

        $before = (int) $community->memberships()->where('user_id', $member->id)->value('points');
        $as($owner)->postJson("$base/points/{$member->id}", ['points' => 25])->assertOk();
        $this->assertSame($before + 25, (int) $community->memberships()->where('user_id', $member->id)->value('points'));
        $as($member)->postJson("$base/points/{$member->id}", ['points' => 25])->assertForbidden();

        $as($owner)->postJson("$base/invite-link")->assertOk()->assertJsonStructure(['url']);
        $as($member)->postJson("$base/invite-link")->assertForbidden();

        $as($owner)->postJson("$base/wiki", ['title' => 'Гайд', 'body' => 'Перша версія'])->assertOk();
        $slug = (string) DB::table('community_wiki_pages')->value('slug');
        $as($owner)->postJson("$base/wiki", ['slug' => $slug, 'title' => 'Гайд', 'body' => 'Друга версія'])->assertOk();
        $revision = (int) DB::table('community_wiki_revisions')->min('id');
        $as($owner)->postJson("$base/wiki/$slug/revert/$revision")->assertOk();
        $this->assertSame('Перша версія', DB::table('community_wiki_pages')->value('body'));
    }

    public function test_app_people_search_saves_query_and_hides_teens_from_adults(): void
    {
        $me = User::factory()->create(['birthday' => now()->subYears(30)]);
        $adult = User::factory()->create(['name' => 'Олег Дорослий', 'first_name' => 'Олег', 'birthday' => now()->subYears(25)]);
        $teen = User::factory()->create(['name' => 'Олег Юний', 'first_name' => 'Олег', 'birthday' => now()->subYears(15)]);
        $as = fn () => $this->withToken($this->app_token($me));

        foreach (['/api/v1/people?q=Олег', '/api/v1/site/people?q=Олег'] as $url) {
            $as()->getJson($url)->assertOk()->assertJsonPath('users.data.0.id', $adult->id)->assertJsonCount(1, 'users.data');
        }
        $found = $as()->getJson('/api/v1/search?q=Олег')->assertOk()->json('users');
        $this->assertNotContains($teen->id, array_column($found, 'id'));

        $as()->postJson('/api/v1/site/people/saved', ['q' => 'Олег', 'online' => true])->assertOk();
        $as()->getJson('/api/v1/site/people')->assertOk()->assertJsonPath('saved.q', 'Олег')->assertJsonPath('saved.online', true);
    }

    public function test_app_marks_friends_shares_albums_and_tags_photos(): void
    {
        $me = User::factory()->create();
        $friend = User::factory()->create();
        $friends = app(FriendshipService::class);
        $friends->request($me, $friend);
        $friends->accept($friend, $me);
        $as = fn (User $user) => $this->withToken($this->app_token($user));

        $as($me)->putJson("/api/v1/site/friends/{$friend->username}/mark", ['nickname' => 'Танк', 'note' => 'Із рейду', 'list' => 'raid'])->assertOk();
        $as($me)->getJson('/api/v1/friends')->assertOk()->assertJsonPath('users.data.0.alias', 'Танк')->assertJsonPath('users.data.0.list', 'raid');

        $album = PhotoAlbum::query()->forceCreate(['owner_type' => $me->getMorphClass(), 'owner_id' => $me->id, 'title' => 'Рейд', 'privacy' => 'friends']);
        $as($me)->postJson("/api/v1/site/albums/{$album->id}/contributors", ['username' => $friend->username])->assertOk();
        $as($me)->getJson("/api/v1/site/albums/{$album->id}")->assertOk()->assertJsonPath('contributors.0.username', $friend->username);
        $photo = $album->photos()->create(['user_id' => $me->id, 'path' => 'p.jpg', 'width' => 10, 'height' => 10]);
        $as($me)->postJson("/api/v1/site/photos/{$photo->id}/tags", ['username' => $friend->username])->assertSuccessful();
        $this->assertSame(1, $photo->tags()->count());
        $as($friend)->deleteJson("/api/v1/site/photos/{$photo->id}/tags/{$friend->username}")->assertOk();
        $this->assertSame(0, $photo->tags()->count());
        $as($me)->deleteJson("/api/v1/site/albums/{$album->id}/contributors/{$friend->username}")->assertOk();
        $this->assertSame(0, $album->contributors()->count());
    }

    public function test_app_pins_comment_under_own_post_only(): void
    {
        $me = User::factory()->create();
        $post = Post::factory()->create(['author_id' => $me->id]);
        $comment = $post->comments()->create(['user_id' => User::factory()->create()->id, 'body' => 'Гарно!']);
        $as = fn (User $user) => $this->withToken($this->app_token($user));

        $as(User::factory()->create())->postJson("/api/v1/site/comments/{$comment->id}/pin")->assertForbidden();
        $as($me)->postJson("/api/v1/site/comments/{$comment->id}/pin")->assertOk()->assertJsonPath('is_pinned', true);
    }

    public function test_app_clan_leader_invites_and_makes_allies(): void
    {
        $game = Game::query()->first() ?? Game::query()->create(['name' => 'CS 2', 'slug' => 'cs-2', 'letter' => 'C', 'category' => 'shooter']);
        $make = function (string $name, string $tag) use ($game): array {
            $owner = User::factory()->create();
            $clan = Clan::query()->create(['name' => $name, 'slug' => strtolower($tag), 'tag' => $tag, 'type' => 'clan', 'game_id' => $game->id, 'owner_id' => $owner->id, 'features' => []]);
            $clan->members()->create(['user_id' => $owner->id, 'status' => 'active', 'rank' => 5, 'joined_at' => now()]);

            return [$owner, $clan];
        };
        [$one, $first] = $make('Вовки', 'VLK');
        [$two, $second] = $make('Соколи', 'SKL');
        $as = fn (User $user) => $this->withToken($this->app_token($user));

        $as($one)->postJson("/api/v1/site/clans/{$first->slug}/invite-link")->assertOk()->assertJsonStructure(['url']);
        $as($two)->postJson("/api/v1/site/clans/{$first->slug}/allies", ['tag' => 'SKL'])->assertForbidden();
        $as($one)->postJson("/api/v1/site/clans/{$first->slug}/allies", ['tag' => 'SKL'])->assertOk();
        $request = $as($two)->getJson("/api/v1/site/clans/{$second->slug}")->assertOk()->json('alliance_requests.0.id');
        $as($two)->postJson("/api/v1/site/clans/{$second->slug}/allies/$request/accept")->assertOk();
        $as($one)->getJson("/api/v1/site/clans/{$first->slug}")->assertOk()->assertJsonPath('allies.0.slug', $second->slug);
    }

    public function test_app_changes_wishlist_privacy_together_and_podcast_episodes(): void
    {
        Storage::fake('public');
        $me = User::factory()->create();
        $as = fn (User $user) => $this->withToken($this->app_token($user));

        $as($me)->putJson('/api/v1/site/me/wishlist-visibility', ['visibility' => 'none'])->assertOk();
        $as($me)->getJson('/api/v1/site/games/deals')->assertOk()->assertJsonPath('wishlist_visibility', 'none');
        $as($me)->postJson('/api/v1/site/me/together', ['off' => true])->assertOk()->assertJsonPath('off', true);
        // Відеообкладинка — лише з GameCon+.
        $as($me)->post('/api/v1/site/me/cover-video', ['video' => UploadedFile::fake()->create('c.mp4', 100, 'video/mp4')], ['Accept' => 'application/json'])->assertForbidden();

        $id = (int) DB::table('podcasts')->insertGetId(['user_id' => $me->id, 'title' => 'Ігрові новини', 'category' => 'games', 'created_at' => now(), 'updated_at' => now()]);
        $audio = fn () => UploadedFile::fake()->create('one.mp3', 200, 'audio/mpeg');
        $as(User::factory()->create())->post("/api/v1/site/podcasts/$id/episodes", ['title' => 'Чужий', 'audio' => $audio()], ['Accept' => 'application/json'])->assertForbidden();
        $as($me)->post("/api/v1/site/podcasts/$id/episodes", ['title' => 'Перший', 'audio' => $audio()], ['Accept' => 'application/json'])->assertOk();
        $episode = $as($me)->getJson("/api/v1/site/podcasts/$id")->assertOk()->assertJsonPath('own', true)->json('episodes.0.id');
        $as($me)->deleteJson("/api/v1/site/podcasts/$id/episodes/$episode")->assertOk();
        $this->assertSame(0, DB::table('podcast_episodes')->count());
    }

    public function test_app_opens_album_show_signature_gifts_and_best_hours(): void
    {
        $me = User::factory()->create();
        $album = PhotoAlbum::query()->forceCreate(['owner_type' => 'user', 'owner_id' => $me->id, 'title' => 'Поїздка', 'privacy' => 'public']);
        $api = $this->withToken($this->app_token($me));

        $api->getJson("/api/v1/site/albums/$album->id/slides")->assertOk()->assertJsonCount(0, 'slides');
        $api->putJson('/api/v1/site/photos/signature', ['on' => true, 'corner' => 'tl', 'bold' => false])->assertOk();
        $api->getJson("/api/v1/site/u/$me->username/tab/wishlist")->assertOk();
        $api->getJson('/api/v1/site/me/best-hours')->assertOk()->assertJsonPath('enough', false);
    }
}
