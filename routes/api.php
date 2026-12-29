<?php

use App\Http\Controllers\AbsenceController;
use App\Http\Controllers\AiController;
use App\Http\Controllers\AirAlertController;
use App\Http\Controllers\AiToolsController;
use App\Http\Controllers\AnimeImportController;
use App\Http\Controllers\Api\AccountApiController;
use App\Http\Controllers\Api\AppErrorController;
use App\Http\Controllers\Api\AppLoginApiController;
use App\Http\Controllers\Api\AppStartController;
use App\Http\Controllers\Api\AppUpdateController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ChatApiController;
use App\Http\Controllers\Api\FeedApiController;
use App\Http\Controllers\Api\GooglePlayController;
use App\Http\Controllers\Api\GroupsApiController;
use App\Http\Controllers\Api\MediaApiController;
use App\Http\Controllers\Api\PasswordCodeController;
use App\Http\Controllers\Api\PcSpeedTestController;
use App\Http\Controllers\Api\PcUpdateController;
use App\Http\Controllers\Api\PushApiController;
use App\Http\Controllers\Api\SocialApiController;
use App\Http\Controllers\Api\SubscriptionStatusController;
use App\Http\Controllers\Api\TwoFactorApiController;
use App\Http\Controllers\Api\WidgetApiController;
use App\Http\Controllers\ArticleController;
use App\Http\Controllers\AuthorSubscriptionController;
use App\Http\Controllers\AvatarCharacterController;
use App\Http\Controllers\BillingController;
use App\Http\Controllers\BioLinksController;
use App\Http\Controllers\Bots\BotApiController;
use App\Http\Controllers\Bots\BotController;
use App\Http\Controllers\CallController;
use App\Http\Controllers\CallPlanController;
use App\Http\Controllers\CardController;
use App\Http\Controllers\ChangelogController;
use App\Http\Controllers\CharacterController;
use App\Http\Controllers\ChatBotController;
use App\Http\Controllers\ChatExportController;
use App\Http\Controllers\ChatExtrasController;
use App\Http\Controllers\ChatFunController;
use App\Http\Controllers\ChatHubController;
use App\Http\Controllers\ChatToolsController;
use App\Http\Controllers\CinemaController;
use App\Http\Controllers\ClanController;
use App\Http\Controllers\ClanFollowController;
use App\Http\Controllers\ClanLeagueController;
use App\Http\Controllers\ClanScrimController;
use App\Http\Controllers\ClanTeamStatsController;
use App\Http\Controllers\CommentController;
use App\Http\Controllers\CommunityAmaController;
use App\Http\Controllers\CommunityChannelController;
use App\Http\Controllers\CommunityController;
use App\Http\Controllers\CommunityFileController;
use App\Http\Controllers\CommunityForumController;
use App\Http\Controllers\CommunityGrowthController;
use App\Http\Controllers\CommunityHubController;
use App\Http\Controllers\CommunityMeetupController;
use App\Http\Controllers\CommunityMemberController;
use App\Http\Controllers\CommunityQuizController;
use App\Http\Controllers\CommunityStickerController;
use App\Http\Controllers\ConnectionController;
use App\Http\Controllers\CosmeticsShopController;
use App\Http\Controllers\CreatorController;
use App\Http\Controllers\DayCardController;
use App\Http\Controllers\DeputyController;
use App\Http\Controllers\Developer\ConnectedAppsController;
use App\Http\Controllers\Developer\DeveloperApiController;
use App\Http\Controllers\Developer\EmbedKitController;
use App\Http\Controllers\Developer\SdkApiController;
use App\Http\Controllers\Developer\SdkGameController;
use App\Http\Controllers\Developer\SdkPageController;
use App\Http\Controllers\EpisodeTalkController;
use App\Http\Controllers\EveningController;
use App\Http\Controllers\EventController;
use App\Http\Controllers\Families;
use App\Http\Controllers\FeedController;
use App\Http\Controllers\FollowController;
use App\Http\Controllers\FriendController;
use App\Http\Controllers\FriendImportController;
use App\Http\Controllers\Fun\GameAwardsController;
use App\Http\Controllers\Fun\GameJournalController;
use App\Http\Controllers\Fun\GameReviewController;
use App\Http\Controllers\Fun\MemoriesController;
use App\Http\Controllers\Fun\MovieListController;
use App\Http\Controllers\Fun\MovieReviewController;
use App\Http\Controllers\Fun\MovieRouletteController;
use App\Http\Controllers\Fun\QuizController;
use App\Http\Controllers\GameBacklogController;
use App\Http\Controllers\GameConfigController;
use App\Http\Controllers\GameController;
use App\Http\Controllers\GameDealsController;
use App\Http\Controllers\GameNewsController;
use App\Http\Controllers\GameNightController;
use App\Http\Controllers\GamePlayController;
use App\Http\Controllers\GameQaController;
use App\Http\Controllers\GameRatingController;
use App\Http\Controllers\GameSoundtrackController;
use App\Http\Controllers\GameStatsController;
use App\Http\Controllers\GcGiftController;
use App\Http\Controllers\GifController;
use App\Http\Controllers\GroupStickerController;
use App\Http\Controllers\GuestBanController;
use App\Http\Controllers\GuildRaidController;
use App\Http\Controllers\HallOfFameController;
use App\Http\Controllers\HelpController;
use App\Http\Controllers\HubController;
use App\Http\Controllers\IdeaController;
use App\Http\Controllers\InviteLinkController;
use App\Http\Controllers\LeaderController;
use App\Http\Controllers\LevelController;
use App\Http\Controllers\ListenPartyController;
use App\Http\Controllers\ListenRoomController;
use App\Http\Controllers\LiveCastController;
use App\Http\Controllers\LiveCastDonationWebhookController;
use App\Http\Controllers\LiveCastExtrasController;
use App\Http\Controllers\LiveCastIntegrationController;
use App\Http\Controllers\LiveCommentController;
use App\Http\Controllers\LiveNowController;
use App\Http\Controllers\LiveShowController;
use App\Http\Controllers\LobbyNowController;
use App\Http\Controllers\LocaleController;
use App\Http\Controllers\LoginRewardController;
use App\Http\Controllers\MessageBatchController;
use App\Http\Controllers\MessageController;
use App\Http\Controllers\MessageReminderController;
use App\Http\Controllers\MessageRequestController;
use App\Http\Controllers\MessengerController;
use App\Http\Controllers\MomentController;
use App\Http\Controllers\MovieNightController;
use App\Http\Controllers\MusicConnectController;
use App\Http\Controllers\MusicController;
use App\Http\Controllers\MusicHubController;
use App\Http\Controllers\MyGameNewsController;
use App\Http\Controllers\NewcomerController;
use App\Http\Controllers\NicknameController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\NowPlayingController;
use App\Http\Controllers\OAuth\TokenController as OAuthTokenController;
use App\Http\Controllers\PartyController;
use App\Http\Controllers\PartyHubController;
use App\Http\Controllers\PartyRoomController;
use App\Http\Controllers\PcController;
use App\Http\Controllers\PcRemoteController;
use App\Http\Controllers\PeopleController;
use App\Http\Controllers\PhoneController;
use App\Http\Controllers\PhoneGamesController;
use App\Http\Controllers\PhotoAlbumController;
use App\Http\Controllers\PhotoController;
use App\Http\Controllers\PlayingController;
use App\Http\Controllers\PlaylistController;
use App\Http\Controllers\PlusController;
use App\Http\Controllers\PodcastController;
use App\Http\Controllers\PostArchiveController;
use App\Http\Controllers\PostCoauthorController;
use App\Http\Controllers\PostController;
use App\Http\Controllers\PostSeriesController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\PromoController;
use App\Http\Controllers\QuestController;
use App\Http\Controllers\RailController;
use App\Http\Controllers\ReadingController;
use App\Http\Controllers\ReadyToPlayController;
use App\Http\Controllers\RecapController;
use App\Http\Controllers\RecordingController;
use App\Http\Controllers\ReferralController;
use App\Http\Controllers\ReportController;
use App\Http\Controllers\SavedController;
use App\Http\Controllers\ScreenshotController;
use App\Http\Controllers\SearchController;
use App\Http\Controllers\SeasonController;
use App\Http\Controllers\ServerCommunityController;
use App\Http\Controllers\ServerController;
use App\Http\Controllers\ServerFamiliesController;
use App\Http\Controllers\ServerOwnerController;
use App\Http\Controllers\ServerPartnershipController;
use App\Http\Controllers\ServerScheduleController;
use App\Http\Controllers\ServerSlotController;
use App\Http\Controllers\ServerStatusController;
use App\Http\Controllers\Settings\AccountController as SettingsAccountController;
use App\Http\Controllers\Settings\AccountTypeController;
use App\Http\Controllers\Settings\AppearanceController;
use App\Http\Controllers\Settings\BadgeOrderController;
use App\Http\Controllers\Settings\DefaultsController;
use App\Http\Controllers\Settings\DigestController;
use App\Http\Controllers\Settings\GameThemeController;
use App\Http\Controllers\Settings\ListeningController;
use App\Http\Controllers\Settings\NavigationController;
use App\Http\Controllers\Settings\NotifySoundController;
use App\Http\Controllers\Settings\ParentalController;
use App\Http\Controllers\Settings\PartnerController;
use App\Http\Controllers\Settings\PrivacyCheckController;
use App\Http\Controllers\Settings\ProfileController as SettingsProfileController;
use App\Http\Controllers\Settings\ProfileSkinController;
use App\Http\Controllers\Settings\SectionsController;
use App\Http\Controllers\Settings\SecurityCenterController;
use App\Http\Controllers\Settings\StreamController;
use App\Http\Controllers\SetupController;
use App\Http\Controllers\SiteEventController;
use App\Http\Controllers\SpotifyController;
use App\Http\Controllers\StartController;
use App\Http\Controllers\StatusController;
use App\Http\Controllers\StatusPageController;
use App\Http\Controllers\SteamImportController;
use App\Http\Controllers\StoryController;
use App\Http\Controllers\StreamAiController;
use App\Http\Controllers\StreamerMediaController;
use App\Http\Controllers\SupportController;
use App\Http\Controllers\TeammateController;
use App\Http\Controllers\ThanksController;
use App\Http\Controllers\TierListController;
use App\Http\Controllers\TimePollController;
use App\Http\Controllers\TopicController;
use App\Http\Controllers\TournamentController;
use App\Http\Controllers\TrackController;
use App\Http\Controllers\TrackImportController;
use App\Http\Controllers\TranslateController;
use App\Http\Controllers\TransparencyController;
use App\Http\Controllers\TrashController;
use App\Http\Controllers\UkraineAlarmWebhookController;
use App\Http\Controllers\UndoController;
use App\Http\Controllers\UploadController;
use App\Http\Controllers\VitalsController;
use App\Http\Controllers\VoiceController;
use App\Http\Controllers\VoiceGuestController;
use App\Http\Controllers\VoiceLiveController;
use App\Http\Controllers\WaitingController;
use App\Http\Controllers\WatchPartyController;
use App\Http\Controllers\WrappedController;
use App\Http\Middleware\BridgeSiteAction;
use App\Http\Middleware\MeasureDeveloperApi;
use App\Models\PlaylistShare;
use App\Models\VoiceRoom;
use App\Services\Account\Trash;
use App\Services\Chat\GroupStickers;
use App\Services\System\SiteUpdate;
use App\Services\Voice\RoomLive;
use App\Support\AuthImages;
use App\Support\SettingsDefaults;
use Illuminate\Support\Facades\Route;

// Вебхук сервера голосу LiveKit (підпис перевіряє контролер).
Route::post('livekit/webhook', [VoiceController::class, 'webhook'])->middleware('throttle:600,1');

// «Перевірка зв’язку»: чи живі ми самі. Без входу: перевіряють і тоді, коли увійти не виходить.
Route::get('v1/connection', ConnectionController::class)->middleware('throttle:60,1');

// Вебхук UkraineAlarm v3 (миттєві тривоги й відбої): лише сигнал перевірити API.
// Публічний API для сторонніх застосунків (OAuth-токен людини або ключ застосунку).
Route::prefix('developer/v1')->middleware(MeasureDeveloperApi::class)->group(function () {
    // Публічний стан API (без ключа): для моніторингу у розробників.
    Route::get('status', [DeveloperApiController::class, 'health'])->middleware('throttle:60,1');
    Route::get('catalog', [DeveloperApiController::class, 'catalog'])->middleware('throttle:60,1');

    // Дзвіночок сповіщень на сайтах розробників (токен з userinfo, лише кількість).
    Route::get('bell', [EmbedKitController::class, 'bell'])->middleware('throttle:120,1');
    Route::middleware('oauth')->group(function () {
        Route::get('me/capabilities', [DeveloperApiController::class, 'capabilities'])->middleware('oauth:capabilities');
        Route::get('groups/families/forum', [DeveloperApiController::class, 'forum'])->middleware('oauth:forum:read');
        Route::get('me', [DeveloperApiController::class, 'me'])->middleware('oauth:profile');
        Route::get('userinfo', [DeveloperApiController::class, 'userinfo'])->middleware('oauth:profile');
        Route::get('users/{username}', [DeveloperApiController::class, 'user'])->middleware('oauth:profile');
        Route::get('me/friends', [DeveloperApiController::class, 'friends'])->middleware('oauth:friends');
        Route::get('me/posts', [DeveloperApiController::class, 'posts'])->middleware('oauth:posts:read');
        Route::post('me/posts', [DeveloperApiController::class, 'createPost'])->middleware(['oauth:posts:write', 'throttle:10,1']);
        Route::put('me/status', [DeveloperApiController::class, 'status'])->middleware('oauth:status');
        Route::delete('me/status', [DeveloperApiController::class, 'clearStatus'])->middleware('oauth:status');
        Route::get('me/notifications', [DeveloperApiController::class, 'notifications'])->middleware('oauth:notifications');
        // GameCon SDK для ігор і застосунків.
        Route::post('voice/rooms/{key}/join', [SdkApiController::class, 'voiceJoin'])->middleware(['oauth:voice', 'throttle:60,1']);
        Route::get('chat/conversations', [SdkApiController::class, 'conversations'])->middleware('oauth:chat');
        Route::get('chat/conversations/{conversation}/messages', [SdkApiController::class, 'messages'])->whereNumber('conversation')->middleware('oauth:chat');
        Route::get('chat/conversations/{conversation}/search', [SdkApiController::class, 'search'])->whereNumber('conversation')->middleware(['oauth:chat', 'throttle:30,1']);
        Route::post('chat/conversations/{conversation}/messages', [SdkApiController::class, 'send'])->whereNumber('conversation')->middleware(['oauth:chat', 'throttle:30,1']);
        Route::post('chat/direct/{username}', [SdkApiController::class, 'direct'])->middleware(['oauth:chat', 'throttle:20,1']);
        Route::get('groups', [SdkApiController::class, 'groups'])->middleware('oauth:groups');
        Route::get('groups/clans/{clan}/members', [SdkApiController::class, 'clanMembers'])->whereNumber('clan')->middleware('oauth:groups');
        Route::get('groups/families/{family}/members', [SdkApiController::class, 'familyMembers'])->whereNumber('family')->middleware('oauth:groups');
        Route::post('groups/clans/{clan}/members/{member}', [SdkApiController::class, 'clanManage'])->whereNumber(['clan', 'member'])->middleware(['oauth:groups:manage', 'throttle:30,1']);
        Route::get('music/now', [SdkApiController::class, 'nowPlaying'])->middleware('oauth:music');
        Route::post('music/command', [SdkApiController::class, 'musicCommand'])->middleware(['oauth:music', 'throttle:60,1']);
        Route::get('overlay/prefs', [SdkGameController::class, 'overlayPrefs']);
        Route::put('overlay/prefs', [SdkGameController::class, 'saveOverlayPrefs'])->middleware('throttle:30,1');
        Route::delete('overlay/prefs', [SdkGameController::class, 'resetOverlayPrefs'])->middleware('throttle:30,1');
        Route::get('friends/online', [SdkGameController::class, 'friends'])->middleware('oauth:friends');
        Route::put('presence', [SdkGameController::class, 'presence'])->middleware(['oauth:presence', 'throttle:60,1']);
        Route::post('invites', [SdkGameController::class, 'invite'])->middleware(['oauth:invites', 'throttle:30,1']);
        Route::get('achievements', [SdkGameController::class, 'achievements'])->middleware('oauth:achievements');
        Route::post('achievements/{key}/unlock', [SdkGameController::class, 'unlock'])->middleware(['oauth:achievements', 'throttle:60,1']);
        Route::get('leaderboards/{board}', [SdkGameController::class, 'leaderboard'])->middleware('oauth:achievements');
        Route::post('leaderboards/{board}/scores', [SdkGameController::class, 'submitScore'])->middleware(['oauth:achievements', 'throttle:60,1']);
    });
    Route::get('sdk/config/{clientId}', [SdkGameController::class, 'config'])->middleware('throttle:120,1');
    // Сервер гри (client_id + client_secret): досягнення, результати, сповіщення гравцям.
    Route::prefix('server')->middleware('throttle:600,1')->group(function () {
        Route::put('achievements/{key}', [SdkGameController::class, 'defineAchievement']);
        Route::post('achievements/{key}/unlock', [SdkGameController::class, 'serverUnlock']);
        Route::post('leaderboards/{board}/scores', [SdkGameController::class, 'serverScore']);
        Route::post('notify', [SdkGameController::class, 'notify']);
        // Dev Pro (№305): ШІ-відповідь для форуму, бота чи сайту розробника.
        Route::post('ai/reply', [SdkGameController::class, 'aiReply'])->middleware('throttle:30,1');
    });
    Route::middleware('appkey')->prefix('public')->group(function () {
        Route::get('app', [DeveloperApiController::class, 'app']);
        Route::get('users/{username}', [DeveloperApiController::class, 'publicUser']);
        Route::get('users/{username}/posts', [DeveloperApiController::class, 'publicPosts']);
    });
});
// API ботів GameCon — шляхи й об’єкти Discord API v10. Токен бота: «Authorization: Bot gcb_…».
Route::prefix('bot/v10')->group(function () {
    // Відповіді на взаємодії — за токеном взаємодії (15 хвилин), без токена бота.
    Route::post('interactions/{interaction}/{token}/callback', [BotApiController::class, 'callback'])->whereNumber('interaction')->middleware('throttle:300,1');
    Route::post('webhooks/{application}/{token}', [BotApiController::class, 'followup'])->whereNumber('application')->middleware('throttle:300,1');
    Route::patch('webhooks/{application}/{token}/messages/@original', [BotApiController::class, 'editOriginal'])->whereNumber('application')->middleware('throttle:300,1');
    Route::delete('webhooks/{application}/{token}/messages/@original', [BotApiController::class, 'deleteOriginal'])->whereNumber('application')->middleware('throttle:300,1');
    Route::middleware('appkey:bot')->group(function () {
        Route::get('users/@me', [BotApiController::class, 'me']);
        // Шлюз реального часу (WebSocket через Reverb) і дочитування пропущених подій.
        Route::get('gateway/bot', [BotApiController::class, 'gateway'])->middleware('throttle:30,1');
        Route::post('gateway/auth', [BotApiController::class, 'gatewayAuth'])->middleware('throttle:30,1');
        Route::get('gateway/events', [BotApiController::class, 'gatewayEvents'])->middleware('throttle:120,1');
        Route::get('applications/@me', [BotApiController::class, 'application']);
        Route::get('users/@me/guilds', [BotApiController::class, 'guilds']);
        Route::post('users/@me/channels', [BotApiController::class, 'dm'])->middleware('throttle:60,1');
        Route::get('guilds/{guild}', [BotApiController::class, 'guild'])->whereNumber('guild');
        Route::get('guilds/{guild}/channels', [BotApiController::class, 'guildChannels'])->whereNumber('guild');
        Route::get('guilds/{guild}/members/{user}', [BotApiController::class, 'member'])->whereNumber(['guild', 'user']);
        Route::patch('guilds/{guild}/members/{user}', [BotApiController::class, 'modifyMember'])->whereNumber(['guild', 'user'])->middleware('throttle:60,1');
        Route::post('channels/{channel}/messages/bulk-delete', [BotApiController::class, 'bulkDelete'])->whereNumber('channel')->middleware('throttle:30,1');
        Route::get('channels/{channel}', [BotApiController::class, 'channel'])->whereNumber('channel');
        Route::get('channels/{channel}/messages', [BotApiController::class, 'messages'])->whereNumber('channel');
        Route::get('channels/{channel}/messages/{message}', [BotApiController::class, 'message'])->whereNumber(['channel', 'message']);
        Route::post('channels/{channel}/messages', [BotApiController::class, 'send'])->whereNumber('channel')->middleware('throttle:120,1');
        Route::patch('channels/{channel}/messages/{message}', [BotApiController::class, 'edit'])->whereNumber(['channel', 'message'])->middleware('throttle:120,1');
        Route::delete('channels/{channel}/messages/{message}', [BotApiController::class, 'destroy'])->whereNumber(['channel', 'message'])->middleware('throttle:120,1');
        Route::get('applications/{application}/commands', [BotApiController::class, 'commands'])->whereNumber('application');
        Route::put('applications/{application}/commands', [BotApiController::class, 'overwriteCommands'])->whereNumber('application')->middleware('throttle:20,1');
        Route::post('applications/{application}/commands', [BotApiController::class, 'createCommand'])->whereNumber('application')->middleware('throttle:60,1');
        Route::delete('applications/{application}/commands/{command}', [BotApiController::class, 'deleteCommand'])->whereNumber(['application', 'command']);
        Route::get('applications/{application}/guilds/{guild}/commands', [BotApiController::class, 'commands'])->whereNumber(['application', 'guild']);
        Route::put('applications/{application}/guilds/{guild}/commands', [BotApiController::class, 'overwriteCommands'])->whereNumber(['application', 'guild'])->middleware('throttle:20,1');
        Route::post('applications/{application}/guilds/{guild}/commands', [BotApiController::class, 'createCommand'])->whereNumber(['application', 'guild'])->middleware('throttle:60,1');
        Route::delete('applications/{application}/guilds/{guild}/commands/{command}', [BotApiController::class, 'deleteGuildCommand'])->whereNumber(['application', 'guild', 'command']);
    });
});
Route::post('webhooks/ukraine-alarm', UkraineAlarmWebhookController::class)->middleware('throttle:120,1')->name('alerts.ukraine-alarm.webhook');
// LiveCast: колбеки Donatik / Donatello (X-Key / Bearer) → чат стріму.
Route::post('webhooks/livecast/{provider}/{hook}', LiveCastDonationWebhookController::class)
    ->whereIn('provider', ['donatik', 'donatello'])
    ->where('hook', '[A-Za-z0-9]{16,64}')
    ->middleware('throttle:300,1')
    ->name('livecast.webhooks');

// «Увійти через GameCon» для серверів: обмін коду, профіль гравця, синхронізація онлайну.
Route::prefix('oauth')->group(function () {
    Route::post('token', [OAuthTokenController::class, 'token'])->middleware('throttle:60,1');
    Route::get('userinfo', [OAuthTokenController::class, 'userinfo'])->middleware('throttle:300,1');
    Route::post('server/sync', [OAuthTokenController::class, 'sync'])->middleware('throttle:30,1');
    Route::post('server/assets', [OAuthTokenController::class, 'assets'])->middleware('throttle:30,1');
    Route::post('server/quests/{quest}/progress', [OAuthTokenController::class, 'questProgress'])->whereNumber('quest')->middleware('throttle:600,1');
    Route::get('server/quests/rewards', [OAuthTokenController::class, 'questRewards'])->middleware('throttle:60,1');
    Route::post('server/quests/rewards/{reward}/ack', [OAuthTokenController::class, 'questRewardAck'])->whereNumber('reward')->middleware('throttle:600,1');
    Route::get('server/whitelist/{user}', [OAuthTokenController::class, 'whitelist'])->whereNumber('user')->middleware('throttle:600,1');
});

// Публічна картка сервера (онлайн, аптайм, черга) для сайтів серверів і Discord-ботів.
Route::get('servers/{server}/card', [ServerStatusController::class, 'card'])->middleware(['module:servers', 'throttle:120,1'])->name('api.servers.card');

// Заміри швидкості сторінок сайту з браузера (sendBeacon): без сесії, cookie й акаунта.
Route::post('vitals', [VitalsController::class, 'store'])->middleware('throttle:30,1');

Route::prefix('v1')->group(function () {
    // Автооновлення ПК-програми — з того ж посилання, що й завантаження установника.
    Route::get('pc/update', PcUpdateController::class)->middleware('throttle:60,1');
    // Тест швидкості інтернету для ПК-студії (порада бітрейту трансляції).
    Route::post('pc/speedtest', PcSpeedTestController::class)->middleware('throttle:6,1');
    // Коли сайт оновиться за розкладом: відкриті вкладки й ПК-програма питають раз на кілька хвилин.
    Route::get('site-update', fn (SiteUpdate $update) => ['at' => $update->plannedAt()])->middleware('throttle:60,1');
    // «Є нова версія» для застосунку, встановленого файлом із сайту.
    Route::get('app/update', AppUpdateController::class)->middleware('throttle:60,1');
    // Звіти про помилки й падіння застосунку (і до входу в акаунт): Адмінка → Помилки застосунку.
    Route::post('app/errors', [AppErrorController::class, 'store'])->middleware('throttle:20,1');
    // Замір запуску застосунку (1 з 10, без акаунта): Адмінка → Швидкість.
    Route::post('app/start', AppStartController::class)->middleware('throttle:20,1');
    // Мова застосунку: словник його рядків (мова — з X-Locale або Accept-Language).
    Route::get('i18n', [LocaleController::class, 'app'])->middleware('throttle:60,1');
    // «Що нового»: та сама історія, що й на сайті; ?on=android|pc — лише своє.
    Route::get('changelog', [ChangelogController::class, 'entries'])->middleware('throttle:60,1');
    // Фони екрана входу застосунку (Адмінка → Дизайн) — без авторизації.
    Route::get('auth-images', fn () => response()->json(collect(AuthImages::urls())->only(['app_phone', 'app_tablet'])))->middleware('throttle:60,1');
    // Довідка відкрита й без входу — застосунок показує її на екрані «Довідка».
    Route::prefix('help')->controller(HelpController::class)->middleware('throttle:60,1')->where(['category' => '[a-z0-9-]+', 'article' => '[a-z0-9-]+'])->group(function () {
        Route::get('/', 'index');
        Route::get('{category}', 'category');
        Route::get('{category}/{article}', 'article');
    });
    Route::prefix('auth')->middleware('throttle:20,1')->group(function () {
        Route::post('login', [AuthController::class, 'login']);
        Route::get('passkey/status', [AuthController::class, 'passkeyStatus']);
        Route::post('passkey/options', [AuthController::class, 'passkeyOptions']);
        Route::post('passkey/verify', [AuthController::class, 'passkeyVerify']);
        Route::post('password/code', [PasswordCodeController::class, 'send'])->middleware('throttle:5,1,password-code');
        Route::post('password/reset', [PasswordCodeController::class, 'reset']);
        // Play Integrity: одноразовий ключ перевірки застосунку (сигнал для антиспаму, вхід не блокує).
        Route::post('integrity', [AuthController::class, 'integrity'])->withoutMiddleware('throttle:20,1')->middleware('throttle:30,1,play-integrity');
        Route::post('register', [AuthController::class, 'register']);
        Route::post('google', [AuthController::class, 'google']);
        Route::post('discord', [AuthController::class, 'discordStart']);
        // GC ID: завершення реєстрації через Google чи Discord.
        Route::get('social/{token}', [AuthController::class, 'pending'])->where('token', '[A-Za-z0-9]{48}');
        Route::post('social/complete', [AuthController::class, 'completeSocial']);
        Route::post('exchange', [AuthController::class, 'exchange']);
        Route::post('two-factor', [AuthController::class, 'twoFactor']);
        // Програма для ПК: вхід через смартфон (QR + код, підтвердження в застосунку).
        Route::post('phone', [AuthController::class, 'phoneStart'])->middleware('throttle:app-login');
        Route::get('phone/{id}', [AuthController::class, 'phoneStatus'])->whereUuid('id')->withoutMiddleware('throttle:20,1')->middleware('throttle:app-login-poll');
    });

    // Без підтвердженої пошти: профіль і повторний лист — щоб застосунок показав екран «Підтвердіть пошту».
    Route::middleware(['auth.api', 'parental'])->group(function () {
        Route::get('me', [AuthController::class, 'me']);
        Route::post('email/verification-notification', [AuthController::class, 'resendVerification'])->middleware('throttle:6,1');
    });

    Route::middleware(['auth.api', 'verified.site', 'parental', 'uploads'])->group(function () {
        // «Увійти через застосунок GameCon»: застосунок підтверджує або відхиляє вхід браузера.
        Route::prefix('auth/app-login/{id}')->whereUuid('id')->middleware('throttle:app-login-app')->group(function () {
            Route::get('/', [AppLoginApiController::class, 'show']);
            Route::post('approve', [AppLoginApiController::class, 'approve']);
            Route::post('deny', [AppLoginApiController::class, 'deny']);
        });
        // GameCon+ у застосунку: лише статус доступу, без жодних цін і посилань на оплату.
        Route::get('user/subscription-status', SubscriptionStatusController::class)->middleware('throttle:60,1');
        // APK із сайту. Збірки Play використовують окрему перевірку покупок Google.
        Route::prefix('direct/billing')->controller(BillingController::class)->group(function () {
            Route::post('orders/{order}', 'directStatus')->middleware('throttle:30,1');
            $products = [
                'plans' => ['plus_month', 'plus_year', 'studio_month', 'clan_month'],
                'phone' => ['phone_regular', 'phone_bronze', 'phone_silver', 'phone_gold', 'phone_platinum', 'phone_diamond'],
            ];
            foreach ($products as $prefix => $keys) {
                Route::prefix($prefix)->middleware($prefix === 'phone' ? ['module:phone'] : [])->group(function () use ($keys) {
                    Route::post('{product}/quote', 'directQuote')->whereIn('product', $keys)->middleware('throttle:30,1');
                    Route::post('{product}/purchase', 'directPurchase')->whereIn('product', $keys)->middleware('throttle:10,1');
                });
            }
        });
        Route::get('google-play', [GooglePlayController::class, 'show'])->middleware('throttle:60,1');
        Route::post('google-play/verify', [GooglePlayController::class, 'verify'])->middleware('throttle:30,1');
        Route::post('google-play/phone/hold', [GooglePlayController::class, 'phoneHold'])->middleware(['throttle:20,1', 'module:phone']);
        Route::post('google-play/phone/verify', [GooglePlayController::class, 'phoneVerify'])->middleware(['throttle:30,1', 'module:phone']);
        Route::post('google-play/item/verify', [GooglePlayController::class, 'itemVerify'])->middleware('throttle:30,1');
        Route::post('me/locale', [LocaleController::class, 'update'])->middleware('throttle:30,1');
        Route::post('translate', TranslateController::class)->middleware('throttle:60,1');
        Route::post('logout', [AuthController::class, 'logout']);
        Route::patch('me', [SocialApiController::class, 'updateProfile']);
        Route::put('me/password', [SocialApiController::class, 'password']);
        Route::get('me/connections', [SocialApiController::class, 'connections']);
        Route::delete('me/connections/{provider}', [SocialApiController::class, 'unlink'])->whereIn('provider', ['discord', 'google']);

        Route::delete('user/two-factor-recovery-codes', [TwoFactorApiController::class, 'forgetRecoveryCodes'])->middleware('throttle:6,1');
        // Двофакторний захист: ті самі шляхи, що Fortify на сайті (/user/two-factor-…).
        Route::post('user/two-factor-authentication', [TwoFactorApiController::class, 'store'])->middleware('throttle:6,1');
        Route::delete('user/two-factor-authentication', [TwoFactorApiController::class, 'destroy'])->middleware('throttle:6,1');
        Route::post('user/confirmed-two-factor-authentication', [TwoFactorApiController::class, 'confirm'])->middleware('throttle:6,1');
        Route::get('user/two-factor-qr-code', [TwoFactorApiController::class, 'qrCode']);
        Route::get('user/two-factor-secret-key', [TwoFactorApiController::class, 'secretKey']);
        Route::match(['get', 'post'], 'user/two-factor-recovery-codes', [TwoFactorApiController::class, 'recoveryCodes'])->middleware('throttle:6,1');

        // Акаунт: пристрої й сесії, журнал входів, заморожування, оскарження, скарги й відгуки.
        Route::get('me/security', [AccountApiController::class, 'show']);
        Route::delete('me/sessions/{session}', [AccountApiController::class, 'revokeSession'])->whereNumber('session');
        Route::delete('me/tokens/{token}', [AccountApiController::class, 'revokeToken'])->whereNumber('token');
        Route::delete('me/sessions', [AccountApiController::class, 'revokeOthers']);
        Route::put('me/profanity', [AccountApiController::class, 'profanity']);
        Route::post('me/freeze', [AccountApiController::class, 'freeze'])->middleware('throttle:6,1');
        Route::post('me/appeals', [AccountApiController::class, 'appeal'])->middleware('throttle:5,60');
        Route::post('users/{target}/report', [AccountApiController::class, 'report'])->middleware('throttle:10,10');
        Route::post('feedback', [AccountApiController::class, 'feedback'])->middleware('throttle:5,10');

        // Історії на 24 години.
        Route::prefix('stories')->middleware('module:feed')->group(function () {
            Route::get('/', [StoryController::class, 'index']);
            Route::post('/', [StoryController::class, 'store'])->middleware('throttle:20,1');
            Route::get('u/{user}', [StoryController::class, 'ofUser']);
            Route::post('{story}/view', [StoryController::class, 'view'])->whereNumber('story')->middleware('throttle:240,1');
            Route::post('{story}/react', [StoryController::class, 'react'])->whereNumber('story')->middleware('throttle:30,1');
            Route::post('{story}/reply', [StoryController::class, 'reply'])->whereNumber('story')->middleware('throttle:30,1');
            Route::post('{story}/vote', [StoryController::class, 'vote'])->whereNumber('story')->middleware('throttle:30,1');
            Route::get('{story}/poll', [StoryController::class, 'poll'])->whereNumber('story')->middleware('throttle:120,1');
            Route::get('{story}/viewers', [StoryController::class, 'viewers'])->whereNumber('story');
            Route::delete('{story}', [StoryController::class, 'destroy'])->whereNumber('story');
        });

        // Голосові кімнати сімей і спільнот (звук — через LiveKit).
        Route::prefix('voice')->group(function () {
            Route::get('{type}/{id}', [VoiceController::class, 'index'])->whereIn('type', VoiceRoom::OWNERS)->whereNumber('id');
            Route::post('{type}/{id}', [VoiceController::class, 'store'])->whereIn('type', VoiceRoom::OWNERS)->whereNumber('id')->middleware('throttle:20,1');
            Route::patch('rooms/{room}', [VoiceController::class, 'update'])->whereNumber('room');
            Route::delete('rooms/{room}', [VoiceController::class, 'destroy'])->whereNumber('room');
            Route::post('rooms/{room}/join', [VoiceController::class, 'join'])->whereNumber('room')->middleware('throttle:30,1');
            Route::post('rooms/{room}/hand', [VoiceController::class, 'hand'])->whereNumber('room')->middleware('throttle:30,1');
            Route::post('rooms/{room}/members/{user:id}', [VoiceController::class, 'moderate'])->whereNumber(['room', 'user'])->withoutScopedBindings();
            Route::get('live/{key}', [VoiceLiveController::class, 'live'])->where('key', RoomLive::KEY)->middleware('throttle:120,1');
            Route::post('live/{key}/captions', [VoiceLiveController::class, 'captions'])->where('key', RoomLive::KEY)->middleware('throttle:30,1');
            Route::post('live/{key}/caption', [VoiceLiveController::class, 'caption'])->where('key', RoomLive::KEY)->middleware('throttle:40,1');
            Route::post('live/{key}/sound', [VoiceLiveController::class, 'play'])->where('key', RoomLive::KEY)->middleware('throttle:30,1');
            Route::get('sounds', [VoiceLiveController::class, 'sounds']);
            Route::post('sounds', [VoiceLiveController::class, 'upload'])->middleware('throttle:10,1');
            Route::delete('sounds/{sound}', [VoiceLiveController::class, 'deleteSound'])->whereNumber('sound');
            Route::post('rooms/{room}/music', [VoiceLiveController::class, 'music'])->whereNumber('room')->middleware('throttle:20,1');
            Route::get('rooms/{room}/karaoke', [VoiceLiveController::class, 'karaoke'])->whereNumber('room')->middleware('throttle:120,1');
            Route::post('rooms/{room}/record', [VoiceLiveController::class, 'record'])->whereNumber('room')->middleware('throttle:10,1');
            Route::get('settings', [VoiceLiveController::class, 'settings']);
            Route::put('settings', [VoiceLiveController::class, 'saveSettings'])->middleware('throttle:60,1');
            Route::get('join-sound', [VoiceLiveController::class, 'joinSound']);
            Route::put('join-sound', [VoiceLiveController::class, 'chooseJoinSound'])->middleware('throttle:30,1');
            Route::post('join-sound', [VoiceLiveController::class, 'uploadJoinSound'])->middleware('throttle:10,10');
            Route::delete('join-sound', [VoiceLiveController::class, 'deleteJoinSound'])->middleware('throttle:20,1');
            Route::get('for-game', [VoiceLiveController::class, 'forGame'])->middleware('throttle:30,1');
        });

        Route::get('notifications', [SocialApiController::class, 'notifications']);
        Route::post('push/devices', [PushApiController::class, 'store'])->middleware('throttle:30,1');
        Route::delete('push/devices', [PushApiController::class, 'destroy']);
        Route::post('notifications/read', [SocialApiController::class, 'readNotifications']);
        Route::post('notifications/read-section', [NotificationController::class, 'markSectionRead'])->middleware('throttle:30,1');
        Route::post('notifications/{notification}/read', [NotificationController::class, 'markOneRead'])->whereUuid('notification')->middleware('throttle:60,1');
        Route::get('search', [SocialApiController::class, 'search'])->middleware('throttle:60,1');

        Route::middleware('module:feed')->group(function () {
            Route::get('feed', [FeedApiController::class, 'index']);
            Route::post('posts', [FeedApiController::class, 'store'])->middleware('throttle:30,1');
            Route::get('posts/{post}', [FeedApiController::class, 'show'])->whereNumber('post');
            Route::delete('posts/{post}', [FeedApiController::class, 'destroy'])->whereNumber('post');
            Route::post('posts/{post}/like', [FeedApiController::class, 'like'])->whereNumber('post')->middleware('throttle:120,1');
            Route::get('posts/{post}/comments', [FeedApiController::class, 'comments'])->whereNumber('post');
            Route::post('posts/{post}/comments', [FeedApiController::class, 'comment'])->whereNumber('post')->middleware(['throttle:30,1', 'once']);
            Route::post('posts/{post}/slow-mode', [CommentController::class, 'slowMode'])->whereNumber('post')->middleware('throttle:20,1');
        });

        Route::middleware('module:friends')->group(function () {
            Route::get('friends', [SocialApiController::class, 'friends']);
            Route::post('friends/{user}', [SocialApiController::class, 'requestFriend'])->middleware('throttle:60,1');
            Route::post('friends/{user}/accept', [SocialApiController::class, 'acceptFriend']);
            Route::delete('friends/{user}', [SocialApiController::class, 'removeFriend']);
        });

        Route::get('people', [SocialApiController::class, 'people'])->middleware('module:people');
        Route::get('users/{user}', [SocialApiController::class, 'profile'])->middleware('profile.preview');

        Route::prefix('messages')->middleware('module:messages')->group(function () {
            Route::get('/', [ChatApiController::class, 'index']);
            Route::get('contacts', [ChatApiController::class, 'contacts']);
            Route::get('stickers', [ChatApiController::class, 'stickers']);
            Route::get('cards', [ChatApiController::class, 'cards'])->middleware('throttle:60,1');
            Route::post('groups', [ChatApiController::class, 'group'])->middleware('throttle:10,1');
            Route::post('with/{user}', [ChatApiController::class, 'direct']);
            Route::get('attachments/{attachment}', [ChatApiController::class, 'download'])->whereNumber('attachment');
            Route::get('{conversation}', [ChatApiController::class, 'show'])->whereNumber('conversation')->missing(fn () => abort(404, MessengerController::CLOSED));
            Route::get('{conversation}/history', [ChatApiController::class, 'history'])->whereNumber('conversation');
            Route::post('{conversation}', [ChatApiController::class, 'send'])->whereNumber('conversation')->middleware(['throttle:60,1', 'once']);
            Route::post('{conversation}/read', [ChatApiController::class, 'read'])->whereNumber('conversation');
            Route::post('{conversation}/mute', [ChatApiController::class, 'mute'])->whereNumber('conversation');
            Route::get('{conversation}/call', [CallController::class, 'show'])->whereNumber('conversation');
            Route::post('{conversation}/call', [CallController::class, 'start'])->whereNumber('conversation')->middleware('throttle:20,1');
        });

        // Каталог мультиплеєрних ігор.
        Route::prefix('games')->middleware('module:games')->group(function () {
            Route::get('/', [GameController::class, 'index']);
            Route::get('search', [GameController::class, 'search'])->middleware('throttle:120,1');
            Route::get('{game}', [GameController::class, 'show']);
        });

        // Спільний перегляд у застосунку: ті самі дії, стан — опитуванням.
        Route::middleware('module:cinema')->group(function () {
            Route::post('cinema/{movie}/watch', [WatchPartyController::class, 'store'])->middleware('throttle:10,1');
            Route::prefix('watch/{party}')->group(function () {
                Route::get('/', [WatchPartyController::class, 'show']);
                Route::get('state', [WatchPartyController::class, 'poll']);
                Route::post('state', [WatchPartyController::class, 'control'])->middleware('throttle:240,1');
                Route::post('shared', [WatchPartyController::class, 'shared']);
                Route::post('messages', [WatchPartyController::class, 'message'])->middleware('throttle:30,1');
                Route::post('voice', [WatchPartyController::class, 'voice'])->middleware('throttle:20,1');
                Route::post('invite', [WatchPartyController::class, 'invite'])->middleware('throttle:10,1');
                Route::post('leave', [WatchPartyController::class, 'leave']);
                Route::delete('/', [WatchPartyController::class, 'end']);
            });
        });

        // Спільне прослуховування в застосунку: ті самі дії, стан — опитуванням.
        Route::middleware('module:music')->group(function () {
            Route::post('music/together', [ListenPartyController::class, 'store'])->middleware('throttle:10,1');
            Route::match(['get', 'put'], 'music/jam', [ListenPartyController::class, 'jamPrefs'])->middleware('throttle:30,1');
            Route::prefix('listen/{party}')->group(function () {
                Route::get('/', [ListenPartyController::class, 'show']);
                Route::get('state', [ListenPartyController::class, 'poll']);
                Route::post('state', [ListenPartyController::class, 'control'])->middleware('throttle:240,1');
                Route::post('queue', [ListenPartyController::class, 'enqueue'])->middleware('throttle:60,1');
                Route::delete('queue/{index}', [ListenPartyController::class, 'dequeue'])->whereNumber('index');
                Route::post('next', [ListenPartyController::class, 'next'])->middleware('throttle:60,1');
                Route::post('shared', [ListenPartyController::class, 'shared']);
                Route::post('invite', [ListenPartyController::class, 'invite'])->middleware('throttle:10,1');
                Route::post('share', [ListenPartyController::class, 'share'])->middleware('throttle:10,1');
                Route::post('suggest', [ListenRoomController::class, 'suggest'])->middleware('throttle:30,1');
                Route::post('suggestions/{index}', [ListenRoomController::class, 'review'])->whereNumber('index')->middleware('throttle:60,1');
                Route::post('react', [ListenRoomController::class, 'react'])->middleware('throttle:40,1');
                Route::post('chat', [ListenRoomController::class, 'chat'])->middleware('throttle:30,1');
                Route::post('kick', [ListenRoomController::class, 'kick'])->middleware('throttle:30,1');
                Route::post('host', [ListenRoomController::class, 'host'])->middleware('throttle:20,1');
                Route::post('leave', [ListenPartyController::class, 'leave']);
                Route::delete('/', [ListenPartyController::class, 'end']);
            });
        });

        Route::get('calls/incoming', [CallController::class, 'incoming'])->middleware(['module:messages', 'throttle:120,1']);
        Route::get('calls/current', [CallController::class, 'current'])->middleware(['module:messages', 'throttle:60,1']);
        Route::prefix('calls/{call}')->whereNumber('call')->middleware('module:messages')->group(function () {
            Route::post('join', [CallController::class, 'join'])->middleware('throttle:30,1');
            Route::post('decline', [CallController::class, 'decline']);
            Route::post('leave', [CallController::class, 'leave']);
        });

        Route::middleware('module:communities')->group(function () {
            Route::get('communities', [GroupsApiController::class, 'communities']);
            Route::post('communities', [GroupsApiController::class, 'storeCommunity'])->middleware('throttle:10,1');
            Route::get('communities/{community}', [GroupsApiController::class, 'community']);
            Route::post('communities/{community}/join', [GroupsApiController::class, 'joinCommunity']);
            Route::delete('communities/{community}/join', [GroupsApiController::class, 'leaveCommunity']);
        });

        Route::middleware('module:photos')->group(function () {
            Route::get('users/{user}/photos', [MediaApiController::class, 'photos']);
            Route::post('albums', [MediaApiController::class, 'storeAlbum'])->middleware('throttle:20,1');
            Route::get('albums/{album}', [MediaApiController::class, 'album'])->whereNumber('album');
            Route::post('albums/{album}/photos', [MediaApiController::class, 'uploadPhotos'])->whereNumber('album')->middleware('throttle:20,1');
            // Скриншот із гри (гаряча клавіша ПК-програми) — в альбом «Скріни з гри».
            Route::post('me/game-shots', [MediaApiController::class, 'gameShot'])->middleware('throttle:30,1');
            Route::get('photos/{photo}', [MediaApiController::class, 'photo'])->whereNumber('photo');
            Route::post('photos/{photo}/like', [MediaApiController::class, 'likePhoto'])->whereNumber('photo');
        });

        Route::prefix('music')->middleware('module:music')->group(function () {
            Route::get('/', [MediaApiController::class, 'music']);
            Route::post('tracks', [MediaApiController::class, 'storeTrack'])->middleware('throttle:10,1');
            Route::post('playlists', [MediaApiController::class, 'storePlaylist'])->middleware('throttle:20,1');
            Route::post('now-playing', [MediaApiController::class, 'nowPlaying'])->middleware('throttle:60,1');
            Route::post('spotify/connect', [MediaApiController::class, 'spotifyStart']);
            Route::delete('spotify', [MediaApiController::class, 'spotifyDisconnect']);
            Route::get('spotify/{section}', [MediaApiController::class, 'spotifyLibrary']);
            Route::post('tracks/{track}/library', [MediaApiController::class, 'addTrack'])->whereNumber('track');
            Route::delete('tracks/{track}/library', [MediaApiController::class, 'removeTrack'])->whereNumber('track');
            Route::get('playlists/{playlist}', [MediaApiController::class, 'playlist'])->whereNumber('playlist');
        });

        Route::prefix('cinema')->middleware('module:cinema')->group(function () {
            Route::get('/', [MediaApiController::class, 'cinema']);
            Route::get('{movie}', [MediaApiController::class, 'movie']);
            Route::post('{movie}/status', [MediaApiController::class, 'movieStatus']);
            Route::post('{movie}/rate', [MediaApiController::class, 'movieRate']);
        });

        Route::prefix('servers')->middleware('module:servers')->group(function () {
            Route::get('/', [GroupsApiController::class, 'servers']);
            Route::post('/', [GroupsApiController::class, 'suggestServer'])->middleware('throttle:10,1');
            Route::get('{server}', [GroupsApiController::class, 'server']);
            Route::post('{server}/vote', [GroupsApiController::class, 'voteServer'])->middleware('throttle:10,1');
        });

        // Пульс для віджета й годинника (друзі онлайн, завдання, сезон) — у будь-якому режимі; розділи всередині сервер фільтрує сам.
        Route::get('me/pulse-widget', [WidgetApiController::class, 'pulse'])->middleware('throttle:30,1');

        // «Граю в…» з телефона й ПК — статус для друзів, не залежить від того, чи є в людини «Сім’я».
        Route::post('me/playing/mobile', [PlayingController::class, 'mobile'])->middleware('throttle:30,1');
        Route::post('me/playing/pc', [PlayingController::class, 'pc'])->middleware('throttle:30,1');
        Route::get('me/playing/packages', [PlayingController::class, 'packages']);

        Route::middleware('module:families')->group(function () {
            Route::get('me/family-widget', [GroupsApiController::class, 'familyWidget']);
            Route::get('families', [GroupsApiController::class, 'families']);
            Route::get('families/{family}', [GroupsApiController::class, 'family']);
            Route::post('families/{family}/apply', [GroupsApiController::class, 'applyFamily'])->middleware('throttle:10,1');
            Route::get('families/{family}/members', [GroupsApiController::class, 'members']);
            Route::get('families/{family}/bank', [GroupsApiController::class, 'bank']);
            Route::post('families/{family}/cashouts', [GroupsApiController::class, 'requestCashout'])->middleware('throttle:20,1');
            Route::post('families/{family}/deposits', [GroupsApiController::class, 'openDeposit'])->middleware('throttle:20,1');
            Route::post('families/{family}/bank/manual', [GroupsApiController::class, 'manualBank'])->middleware('throttle:30,1');
            Route::get('families/{family}/warehouse', [GroupsApiController::class, 'warehouse']);
            Route::get('families/{family}/discipline', [GroupsApiController::class, 'discipline']);
            Route::post('families/{family}/discipline', [GroupsApiController::class, 'issuePunishment'])->middleware('throttle:30,1');
            Route::get('families/{family}/events', [GroupsApiController::class, 'events']);
            Route::get('families/{family}/rating', [GroupsApiController::class, 'rating']);
            Route::get('families/{family}/settings', [GroupsApiController::class, 'settings']);
            Route::patch('families/{family}/settings/profile', [GroupsApiController::class, 'updateProfile']);
            Route::put('families/{family}/settings', [GroupsApiController::class, 'updateSettings']);
            Route::get('families/{family}/reports', [GroupsApiController::class, 'reports']);
            Route::post('families/{family}/reports', [GroupsApiController::class, 'storeReport'])->middleware(['throttle:20,1', 'once']);
            Route::get('families/{family}/queue', [GroupsApiController::class, 'queue']);
            Route::post('families/{family}/reports/{report}/review', [GroupsApiController::class, 'reviewReport'])->whereNumber('report');
            Route::get('families/{family}/proofs/{proof}', [GroupsApiController::class, 'proof'])->whereNumber('proof');
            Route::get('families/{family}/audit', [GroupsApiController::class, 'audit']);
        });

        /*
         * Дії й сторінки сайту для застосунку: ті самі контролери, що й у routes/web.php, за тими самими
         * шляхами з префіксом /api/v1/site. BridgeSiteAction перетворює редиректи й Inertia-сторінки на JSON.
         */
        // Обговорення (застосунок і програма для ПК).
        require __DIR__.'/discussions.php';

        // ПК-програма купує пакети карткою через monobank (не застосунок Android — там лише Google Play).
        Route::post('pc/billing/purchase', [BillingController::class, 'purchaseFromPc'])->middleware('throttle:10,1');
        Route::prefix('site')->middleware(BridgeSiteAction::class)->group(function () {
            require __DIR__.'/admin-app.php';
            // Великі файли частинами (мобільний клієнт і сайт користуються тим самим).
            Route::prefix('uploads')->middleware('throttle:600,1')->group(function () {
                Route::post('/', [UploadController::class, 'store'])->middleware('throttle:60,1');
                Route::get('{upload}', [UploadController::class, 'show'])->whereUuid('upload');
                Route::post('{upload}', [UploadController::class, 'append'])->whereUuid('upload');
                Route::delete('{upload}', [UploadController::class, 'destroy'])->whereUuid('upload');
            });
            Route::get('bots', [BotController::class, 'catalog'])->middleware('throttle:120,1');
            Route::get('bots/installed', [BotController::class, 'installed'])->middleware('throttle:60,1');
            Route::get('bots/{client}/install', [BotController::class, 'show'])->middleware('throttle:60,1');
            Route::post('bots/{client}/install', [BotController::class, 'install'])->middleware('throttle:20,1');
            Route::post('bots/{client}/report', [BotController::class, 'report'])->middleware('throttle:10,1');
            Route::delete('bot-installs/{install}', [BotController::class, 'destroy'])->whereNumber('install');
            Route::prefix('hub')->middleware('module:messages')->group(function () {
                Route::get('data', [ChatHubController::class, 'data'])->middleware('throttle:120,1');
                Route::get('spaces/{space}', [ChatHubController::class, 'space'])->middleware('throttle:120,1');
                Route::get('sections', [ChatHubController::class, 'sections'])->middleware('throttle:60,1');
            });
            require __DIR__.'/discussions.php';
            // Група 10: профіль і соціальне (голосовий статус, питання, картки гравців, добірки, вітрина).
            require __DIR__.'/profile_social.php';
            require __DIR__.'/communities.php';
            // ШІ: зведення дня й помічник по сайту (ті самі контролери, що й на сайті).
            Route::get('today', [AiToolsController::class, 'today'])->middleware('throttle:30,1');
            Route::post('help-assistant', [AiToolsController::class, 'assistant'])->middleware('throttle:20,1');
            // Один пошук на весь сайт: люди, кіно, музика, ігри, сервери, спільноти, клани, сім'ї.
            Route::get('search', [SearchController::class, 'index'])->middleware('throttle:120,1');
            Route::post('search/assisted', [SearchController::class, 'assisted'])->middleware('throttle:10,1');
            Route::post('search/screenshot', [SearchController::class, 'screenshot'])->middleware('throttle:10,1');
            Route::get('search/quick', [PeopleController::class, 'quick'])->middleware('throttle:120,1');
            // Імпорт друзів зі Steam (№279).
            Route::get('friends/import/steam', [FriendImportController::class, 'steam'])->middleware(['module:friends', 'throttle:20,1']);
            Route::post('friends/{user}/call', [FriendController::class, 'call'])->middleware(['module:friends', 'module:party', 'throttle:30,1']);
            Route::post('voice/rooms/{room}/invite-link', [InviteLinkController::class, 'voice'])->whereNumber('room')->middleware('throttle:20,1');
            Route::post('voice/rooms/{room}/guest-link', [VoiceGuestController::class, 'store'])->whereNumber('room')->middleware('throttle:20,1');
            Route::delete('voice/rooms/{room}/guest-link', [VoiceGuestController::class, 'destroy'])->whereNumber('room')->middleware('throttle:20,1');
            Route::delete('voice/rooms/{room}/guests/{guest}', [VoiceGuestController::class, 'kick'])->whereNumber(['room', 'guest'])->withoutScopedBindings()->middleware('throttle:30,1');
            Route::get('people', [PeopleController::class, 'index'])->middleware('module:people');
            Route::post('people/saved', [PeopleController::class, 'saveSearch'])->middleware(['module:people', 'throttle:30,1']);
            Route::put('friends/{user}/mark', [FriendController::class, 'mark'])->middleware(['module:friends', 'throttle:60,1']);
            Route::post('friends/import/steam', [FriendImportController::class, 'add'])->middleware(['module:friends', 'throttle:10,1']);
            // GameCon SDK: документація й пісочниця оверлею (той самий контролер, що на сайті).
            Route::get('developers/sdk', [SdkPageController::class, 'index']);
            Route::post('search/recent', [PeopleController::class, 'remember'])->middleware('throttle:60,1');
            Route::delete('search/recent', [PeopleController::class, 'forgetSearch'])->middleware('throttle:60,1');
            Route::get('games/steam-import', [SteamImportController::class, 'show'])->middleware(['module:games', 'throttle:20,1']);
            Route::post('games/steam-import', [SteamImportController::class, 'store'])->middleware(['module:games', 'throttle:10,1']);
            // Беклог ігор — ті самі дії, що й на сайті.
            Route::prefix('games')->middleware('module:games')->controller(GameBacklogController::class)->group(function () {
                Route::get('backlog', 'mine');
                Route::get('backlog/{user:username}', 'show');
                Route::put('{game}/backlog', 'update')->middleware('throttle:60,1');
            });
            // Роздачі, бажане й знижки — розділ «Знижки» застосунку.
            Route::prefix('games')->middleware('module:games')->controller(GameDealsController::class)->group(function () {
                Route::get('deals', 'index');
                Route::post('deals/subscribe', 'subscribe');
                Route::post('{game}/wish', 'wish')->middleware('throttle:60,1');
                Route::get('{game}/prices', 'prices')->middleware('throttle:60,1');
            });
            // Статті: огляди, історії й гайди — читання й написання з телефона.
            Route::prefix('articles')->middleware('module:articles')->controller(ArticleController::class)->group(function () {
                Route::get('/', 'index');
                Route::post('/', 'store')->middleware('throttle:10,1');
                Route::post('preview/render', 'preview')->middleware('throttle:60,1');
                Route::post('images', 'image')->middleware('throttle:30,1');
                Route::get('{article}/edit', 'edit');
                Route::get('{article}', 'show');
                Route::post('{article}', 'update')->middleware('throttle:20,1');
                Route::delete('{article}', 'destroy');
            });
            Route::get('games/{game}/news', [GameNewsController::class, 'index'])->middleware(['module:games', 'throttle:60,1']);
            Route::post('newcomer/hide', [NewcomerController::class, 'hide']);
            Route::post('tour/done', [NewcomerController::class, 'tourDone']);
            Route::put('settings/setup', [SetupController::class, 'update'])->middleware('throttle:30,1');
            Route::get('ideas', [IdeaController::class, 'index']);
            Route::get('series/mine', [PostSeriesController::class, 'mine']);
            Route::post('series', [PostSeriesController::class, 'store'])->middleware('throttle:10,1');
            Route::get('series/{series}', [PostSeriesController::class, 'show'])->whereNumber('series');
            Route::delete('series/{series}', [PostSeriesController::class, 'destroy'])->whereNumber('series');
            Route::post('posts/{post}/series', [PostSeriesController::class, 'attach'])->middleware('throttle:30,1');
            Route::get('status', StatusPageController::class)->middleware('throttle:60,1');
            Route::get('configs', [GameConfigController::class, 'index']);
            Route::post('configs', [GameConfigController::class, 'store'])->middleware('throttle:10,1');
            Route::post('configs/{config}/like', [GameConfigController::class, 'like'])->whereNumber('config')->middleware('throttle:60,1');
            Route::post('configs/{config}/copied', [GameConfigController::class, 'copied'])->whereNumber('config')->middleware('throttle:60,1');
            Route::delete('configs/{config}', [GameConfigController::class, 'destroy'])->whereNumber('config');
            Route::middleware('module:communities')->group(function () {
                Route::get('c/{community}/events/{event}/meetup', [CommunityMeetupController::class, 'show'])->whereNumber('event')->withoutScopedBindings();
                Route::post('c/{community}/events/{event}/meetup/register', [CommunityMeetupController::class, 'register'])->whereNumber('event')->withoutScopedBindings()->middleware('throttle:20,1');
                Route::delete('c/{community}/events/{event}/meetup/register', [CommunityMeetupController::class, 'cancel'])->whereNumber('event')->withoutScopedBindings();
                Route::post('c/{community}/events/{event}/meetup/check-in', [CommunityMeetupController::class, 'checkIn'])->whereNumber('event')->withoutScopedBindings()->middleware('throttle:240,1');
                Route::post('c/{community}/events/{event}/meetup/album', [CommunityMeetupController::class, 'album'])->whereNumber('event')->withoutScopedBindings()->middleware('throttle:10,1');
                Route::get('community-season', [CommunityGrowthController::class, 'season']);
                Route::get('c/{community}/roles', [CommunityGrowthController::class, 'roles']);
                Route::put('c/{community}/roles/mine', [CommunityGrowthController::class, 'saveMine'])->middleware('throttle:30,1');
                Route::post('c/{community}/roles', [CommunityGrowthController::class, 'storeRole'])->middleware('throttle:30,1');
                Route::post('c/{community}/roles/{role}/assign', [CommunityGrowthController::class, 'assign'])->whereNumber('role')->withoutScopedBindings()->middleware('throttle:120,1');
                Route::put('c/{community}/roles/{role}', [CommunityGrowthController::class, 'updateRole'])->whereNumber('role')->withoutScopedBindings()->middleware('throttle:30,1');
                Route::delete('c/{community}/roles/{role}', [CommunityGrowthController::class, 'destroyRole'])->whereNumber('role')->withoutScopedBindings();
                Route::get('c/{community}/insights', [CommunityGrowthController::class, 'insights']);
                Route::get('c/{community}/partners', [CommunityGrowthController::class, 'partners']);
                Route::post('c/{community}/partners', [CommunityGrowthController::class, 'proposePartner'])->middleware('throttle:10,1');
                Route::post('c/{community}/partners/{partnership}/accept', [CommunityGrowthController::class, 'acceptPartner'])->whereNumber('partnership')->withoutScopedBindings();
                Route::delete('c/{community}/partners/{partnership}', [CommunityGrowthController::class, 'destroyPartner'])->whereNumber('partnership')->withoutScopedBindings();
                Route::get('c/{community}/ama', [CommunityAmaController::class, 'index']);
                Route::post('c/{community}/ama', [CommunityAmaController::class, 'store'])->middleware('throttle:10,1');
                Route::put('c/{community}/ama/{ama}/status', [CommunityAmaController::class, 'status'])->whereNumber('ama')->withoutScopedBindings();
                Route::post('c/{community}/ama/{ama}/questions', [CommunityAmaController::class, 'ask'])->whereNumber('ama')->withoutScopedBindings()->middleware('throttle:20,1');
                Route::post('c/{community}/ama/{ama}/questions/{question}/vote', [CommunityAmaController::class, 'vote'])->whereNumber(['ama', 'question'])->withoutScopedBindings()->middleware('throttle:120,1');
                Route::post('c/{community}/ama/{ama}/questions/{question}/answer', [CommunityAmaController::class, 'answer'])->whereNumber(['ama', 'question'])->withoutScopedBindings()->middleware('throttle:60,1');
                Route::delete('c/{community}/ama/{ama}/questions/{question}', [CommunityAmaController::class, 'destroy'])->whereNumber(['ama', 'question'])->withoutScopedBindings();
                Route::get('c/{community}/quiz', [CommunityQuizController::class, 'show']);
                Route::post('c/{community}/quiz', [CommunityQuizController::class, 'store'])->middleware('throttle:20,1');
                Route::post('c/{community}/quiz/{quiz}/advance', [CommunityQuizController::class, 'advance'])->whereNumber('quiz')->withoutScopedBindings()->middleware('throttle:120,1');
                Route::post('c/{community}/quiz/{quiz}/answer', [CommunityQuizController::class, 'answer'])->whereNumber('quiz')->withoutScopedBindings()->middleware('throttle:120,1');
                Route::get('c/{community}/stickers', [CommunityStickerController::class, 'show']);
                Route::post('c/{community}/stickers', [CommunityStickerController::class, 'upload'])->middleware('throttle:10,1');
                Route::delete('c/{community}/stickers/{sticker}', [CommunityStickerController::class, 'destroy'])->whereNumber('sticker')->withoutScopedBindings();
            });
            Route::get('memories', [MemoriesController::class, 'memories']);
            Route::get('settings/notify-sounds', [NotifySoundController::class, 'show']);
            Route::patch('settings/notify-sounds', [NotifySoundController::class, 'update'])->middleware('throttle:30,1');
            Route::post('settings/notify-sound-file', [NotifySoundController::class, 'upload'])->middleware('throttle:10,1');
            Route::delete('settings/notify-sound-file', [NotifySoundController::class, 'destroy']);
            Route::post('memories/{post}/reshare', [MemoriesController::class, 'reshare'])->middleware('throttle:10,1');
            Route::get('map', [MemoriesController::class, 'map']);
            Route::put('settings/event-frame', [MemoriesController::class, 'eventFrame'])->middleware('throttle:20,1');
            Route::put('settings/home-widgets', [MemoriesController::class, 'homeWidgets'])->middleware('throttle:30,1');
            Route::put('settings/home-layout', [MemoriesController::class, 'homeLayout'])->middleware('throttle:30,1');
            Route::put('settings/lobby-categories', [MemoriesController::class, 'lobbyCategories'])->middleware('throttle:30,1');
            // Порядок значків біля ніка (сім'я, клани, гільдії).
            Route::get('settings/badges', [BadgeOrderController::class, 'show']);
            Route::put('settings/badges', [BadgeOrderController::class, 'update'])->middleware('throttle:30,1');
            // Рулетка кіно, «Вгадай пісню», вікторина дня й ігровий щоденник — ті самі дії, що й на сайті.
            Route::get('cinema/roulette', [MovieRouletteController::class, 'index'])->middleware('module:cinema');
            Route::get('cinema/overview', [CinemaController::class, 'overview'])->middleware('module:cinema');
            Route::get('cinema/for-you', [CinemaController::class, 'forYou'])->middleware(['module:cinema', 'throttle:60,1']);
            Route::get('cinema/handoff', [CinemaController::class, 'handoff'])->middleware(['module:cinema', 'throttle:60,1']);
            Route::delete('cinema/handoff', [CinemaController::class, 'dismissHandoff'])->middleware('module:cinema');
            Route::post('cinema/{movie}/dismiss', [CinemaController::class, 'dismiss'])->middleware(['module:cinema', 'throttle:60,1']);
            Route::get('cinema/schedule', [CinemaController::class, 'schedule'])->middleware('module:cinema');
            Route::get('cinema/my', [CinemaController::class, 'my'])->middleware('module:cinema');
            Route::get('cinema/waiting', [WaitingController::class, 'index'])->middleware('module:cinema');
            Route::get('cinema/nights', [MovieNightController::class, 'index'])->middleware('module:cinema');
            Route::post('cinema/nights', [MovieNightController::class, 'store'])->middleware(['module:cinema', 'throttle:10,1']);
            Route::get('cinema/nights/{night}', [MovieNightController::class, 'show'])->whereNumber('night')->middleware('module:cinema');
            Route::post('cinema/nights/{night}/vote', [MovieNightController::class, 'vote'])->whereNumber('night')->middleware(['module:cinema', 'throttle:60,1']);
            Route::post('cinema/nights/{night}/start', [MovieNightController::class, 'start'])->whereNumber('night')->middleware('module:cinema');
            Route::delete('cinema/nights/{night}', [MovieNightController::class, 'destroy'])->whereNumber('night')->middleware('module:cinema');
            Route::post('cinema/{movie}/waiting', [WaitingController::class, 'store'])->middleware(['module:cinema', 'throttle:60,1']);
            Route::delete('cinema/{movie}/waiting', [WaitingController::class, 'destroy'])->middleware(['module:cinema', 'throttle:60,1']);
            Route::get('cinema/random', [CinemaController::class, 'random'])->middleware(['module:cinema', 'throttle:60,1']);
            Route::get('cinema/side', [CinemaController::class, 'side'])->middleware('module:cinema');
            Route::get('cinema/roulette/spin', [MovieRouletteController::class, 'spin'])->middleware(['module:cinema', 'throttle:60,1']);
            Route::get('music/quiz', [QuizController::class, 'music'])->middleware('module:music');
            Route::post('music/quiz', [QuizController::class, 'musicStart'])->middleware(['module:music', 'throttle:20,1']);
            Route::post('music/quiz/{round}', [QuizController::class, 'musicAnswer'])->whereUuid('round')->middleware(['module:music', 'throttle:120,1']);
            Route::get('games/trivia', [QuizController::class, 'trivia'])->middleware('module:games');
            // Лобі «Зараз», рейка, меню, трек профілю, тривоги й підключені застосунки — як на сайті, у будь-якому режимі
            // (раніше випадково стояли під module:games: у режимах без ігор у застосунку й на годиннику вони не працювали).
            Route::put('settings/profile-track', [SetupController::class, 'saveTrack'])->middleware('throttle:30,1');
            Route::get('settings/profile-track', [SetupController::class, 'tracks'])->middleware('throttle:60,1');
            Route::get('me/rail', RailController::class)->middleware('throttle:60,1');
            Route::get('me/now', LobbyNowController::class)->middleware('throttle:60,1');
            Route::get('me/hub', HubController::class)->middleware('throttle:60,1');
            Route::get('alerts', [AirAlertController::class, 'state'])->middleware('throttle:120,1');
            Route::get('alerts/state', [AirAlertController::class, 'state'])->middleware('throttle:120,1');
            Route::put('alerts/preferences', [AirAlertController::class, 'preferences'])->middleware('throttle:30,1');
            Route::get('alerts/units', [AirAlertController::class, 'units'])->middleware('throttle:60,1');
            Route::get('alerts/search', [AirAlertController::class, 'search'])->middleware('throttle:60,1');
            Route::get('alerts/places', [AirAlertController::class, 'places'])->middleware('throttle:120,1');
            Route::get('alerts/history', [AirAlertController::class, 'history'])->middleware('throttle:60,1');
            Route::get('alerts/shelters', [AirAlertController::class, 'shelters'])->middleware('throttle:20,1');
            // Підключені застосунки (OAuth розробників).
            Route::get('settings/connected-apps', [ConnectedAppsController::class, 'index']);
            Route::delete('settings/connected-apps/{app}', [ConnectedAppsController::class, 'destroy'])->whereNumber('app');
            Route::put('settings/connected-apps/{app}/overlay', [ConnectedAppsController::class, 'overlay'])->whereNumber('app');
            Route::get('settings/connected-apps/{app}/overlay-prefs', [ConnectedAppsController::class, 'overlayPrefs'])->whereNumber('app');
            Route::put('settings/connected-apps/{app}/overlay-prefs', [ConnectedAppsController::class, 'saveOverlayPrefs'])->whereNumber('app')->middleware('throttle:30,1');
            Route::delete('settings/connected-apps/{app}/overlay-prefs', [ConnectedAppsController::class, 'resetOverlayPrefs'])->whereNumber('app');
            Route::middleware('module:games')->group(function () {
                Route::get('games/news', [MyGameNewsController::class, 'index'])->middleware('module:games');
                Route::put('games/news/prefs', [MyGameNewsController::class, 'prefs'])->middleware('module:games');
                Route::get('games/awards', [GameAwardsController::class, 'index']);
                Route::get('games/awards/candidates', [GameAwardsController::class, 'candidates'])->middleware('throttle:120,1');
                Route::post('games/awards/vote', [GameAwardsController::class, 'vote'])->middleware('throttle:60,1');
                Route::get('games/awards/{year}', [GameAwardsController::class, 'index'])->whereNumber('year');
                Route::get('games/trailers', [GameReviewController::class, 'trailers']);
                Route::post('games/reviews/{review}/helpful', [GameReviewController::class, 'helpful'])->whereNumber('review')->middleware('throttle:60,1');
                Route::get('games/{game}/reviews', [GameReviewController::class, 'index'])->middleware('throttle:60,1');
                Route::post('games/{game}/reviews', [GameReviewController::class, 'store'])->middleware('throttle:10,1');
                Route::delete('games/{game}/reviews', [GameReviewController::class, 'destroy']);
            });
            Route::post('clans/{clan}/mvp', [ClanController::class, 'mvp'])->middleware(['module:clans', 'throttle:20,1']);
            Route::post('games/trivia', [QuizController::class, 'triviaSubmit'])->middleware(['module:games', 'throttle:20,1']);
            Route::middleware('module:games')->group(function () {
                Route::get('journal', [GameJournalController::class, 'index']);
                Route::post('journal', [GameJournalController::class, 'store'])->middleware('throttle:30,1');
                Route::delete('journal/{entry}', [GameJournalController::class, 'destroy'])->whereNumber('entry');
                Route::get('journal/{user:username}', [GameJournalController::class, 'show']);
            });
            Route::get('evening', [EveningController::class, 'show']);
            Route::post('evening', [EveningController::class, 'store'])->middleware('throttle:10,1');
            Route::get('game-nights', [GameNightController::class, 'index']);
            Route::post('game-nights', [GameNightController::class, 'store'])->middleware('throttle:10,1');
            Route::get('game-nights/{night}', [GameNightController::class, 'show'])->whereNumber('night');
            Route::post('game-nights/{night}/options/{option}/vote', [GameNightController::class, 'vote'])->whereNumber(['night', 'option'])->middleware('throttle:60,1');
            Route::post('game-nights/{night}/respond', [GameNightController::class, 'respond'])->whereNumber('night');
            Route::post('game-nights/{night}/finalize', [GameNightController::class, 'finalize'])->whereNumber('night');
            Route::delete('game-nights/{night}', [GameNightController::class, 'cancel'])->whereNumber('night');
            Route::get('t/{tag}', [TopicController::class, 'show']);
            Route::post('t/{tag}/follow', [TopicController::class, 'toggle'])->middleware('throttle:60,1');
            Route::get('settings/links', [BioLinksController::class, 'edit']);
            Route::put('settings/links', [BioLinksController::class, 'update'])->middleware('throttle:20,1');
            Route::get('tierlists', [TierListController::class, 'index']);
            Route::post('tierlists', [TierListController::class, 'store'])->middleware('throttle:10,1');
            Route::get('tierlists/{tierList}', [TierListController::class, 'show'])->whereNumber('tierList');
            Route::put('tierlists/{tierList}', [TierListController::class, 'update'])->whereNumber('tierList');
            Route::delete('tierlists/{tierList}', [TierListController::class, 'destroy'])->whereNumber('tierList');
            Route::post('tools/nicknames/check', [NicknameController::class, 'check'])->middleware('throttle:30,1');
            Route::get('duels', [GamePlayController::class, 'duels']);
            Route::get('podcasts', [PodcastController::class, 'index']);
            Route::get('podcasts/{podcast}', [PodcastController::class, 'show'])->whereNumber('podcast');
            Route::post('podcasts/{podcast}/subscribe', [PodcastController::class, 'subscribe'])->whereNumber('podcast')->middleware('throttle:30,1');
            Route::post('podcasts/{podcast}/episodes', [PodcastController::class, 'storeEpisode'])->whereNumber('podcast')->middleware('throttle:10,1');
            Route::delete('podcasts/{podcast}/episodes/{episode}', [PodcastController::class, 'destroyEpisode'])->whereNumber(['podcast', 'episode']);
            Route::post('podcasts/{podcast}/episodes/{episode}/play', [PodcastController::class, 'play'])->whereNumber(['podcast', 'episode'])->withoutScopedBindings()->middleware('throttle:60,1');
            Route::get('gifs', [GifController::class, 'index'])->middleware('throttle:60,1');
            // Картка гри, сервера чи події в новому записі (як «Картка» в редакторі сайту).
            Route::get('cards/search', [FollowController::class, 'cards'])->middleware('throttle:120,1');
            Route::post('duels', [GamePlayController::class, 'challenge'])->middleware('throttle:20,1');
            Route::post('duels/{duel}', [GamePlayController::class, 'act'])->whereNumber('duel')->middleware('throttle:60,1');
            Route::prefix('games/{game}')->middleware('module:games')->withoutScopedBindings()->group(function () {
                Route::get('questions', [GameQaController::class, 'questions'])->middleware('throttle:60,1');
                Route::post('questions', [GameQaController::class, 'ask'])->middleware('throttle:5,1');
                Route::delete('questions/{question}', [GameQaController::class, 'destroyQuestion'])->whereNumber('question');
                Route::post('questions/{question}/answers', [GameQaController::class, 'answer'])->whereNumber('question')->middleware('throttle:20,1');
                Route::post('questions/{question}/solve', [GameQaController::class, 'solve'])->whereNumber('question');
                Route::post('answers/{answer}/vote', [GameQaController::class, 'vote'])->whereNumber('answer')->middleware('throttle:60,1');
                Route::get('mentors', [GameQaController::class, 'mentors'])->middleware('throttle:60,1');
                Route::get('goals', [GamePlayController::class, 'goals']);
                Route::post('goals', [GamePlayController::class, 'storeGoal'])->middleware('throttle:30,1');
                Route::patch('goals/{goal}', [GamePlayController::class, 'updateGoal'])->whereNumber('goal');
                Route::delete('goals/{goal}', [GamePlayController::class, 'destroyGoal'])->whereNumber('goal');
                Route::get('fps', [GamePlayController::class, 'fps'])->middleware('throttle:60,1');
                Route::post('fps', [GamePlayController::class, 'storeFps'])->middleware('throttle:10,1');
                Route::post('mentors', [GameQaController::class, 'becomeMentor'])->middleware('throttle:10,1');
                Route::delete('mentors', [GameQaController::class, 'leaveMentors']);
                // Сторінка гри в застосунку: оцінка спільноти, «грав», «чи потягне ПК», саундтреки.
                Route::post('rating', [GameRatingController::class, 'rate'])->middleware('throttle:30,1');
                Route::post('played', [GameRatingController::class, 'played'])->middleware('throttle:30,1');
                Route::get('pc-check', [GameDealsController::class, 'pcCheck'])->middleware('throttle:60,1');
                Route::get('playlists/mine', [GameSoundtrackController::class, 'mine']);
                Route::post('playlists', [GameSoundtrackController::class, 'store'])->middleware('throttle:20,1');
                Route::delete('playlists/{playlist}', [GameSoundtrackController::class, 'destroy'])->whereNumber('playlist');
            });
            // Сповіщення, тихі години, близькі, заглушені слова, спойлери, прикраси — ті самі, що на сайті.
            Route::get('settings/appearance', [AppearanceController::class, 'edit']);
            Route::get('settings/defaults/{section}', [DefaultsController::class, 'show'])->whereIn('section', SettingsDefaults::SECTIONS)->middleware('throttle:120,1');
            Route::post('settings/defaults/{section}', [DefaultsController::class, 'reset'])->whereIn('section', SettingsDefaults::SECTIONS)->middleware('throttle:10,1');
            Route::post('settings/defaults/{section}/undo', [DefaultsController::class, 'restore'])->whereIn('section', SettingsDefaults::SECTIONS)->middleware('throttle:10,1');
            Route::put('settings/appearance', [AppearanceController::class, 'update']);
            Route::put('settings/appearance/background', [AppearanceController::class, 'background'])->middleware('throttle:30,1');
            Route::patch('settings/notify-sound', [GameThemeController::class, 'sound'])->middleware('throttle:30,1');
            Route::patch('settings/streamer-mode', [GameThemeController::class, 'streamerMode'])->middleware('throttle:30,1');
            Route::patch('settings/data-saver', [GameThemeController::class, 'dataSaver'])->middleware('throttle:30,1');
            Route::patch('settings/night-feed', [GameThemeController::class, 'nightFeed'])->middleware('throttle:30,1');
            Route::patch('settings/color-vision', [GameThemeController::class, 'colorVision'])->middleware('throttle:30,1');
            Route::get('settings/profile-skin', [ProfileSkinController::class, 'index']);
            Route::put('settings/profile-skin', [ProfileSkinController::class, 'update'])->middleware('throttle:30,1');
            // Група «Повернення»: розумні сповіщення, «Мій тиждень», капсула часу.
            Route::get('notifications/snoozed', [NotificationController::class, 'snoozed']);
            Route::post('notifications/{notification}/snooze', [NotificationController::class, 'snooze'])->whereUuid('notification')->middleware('throttle:60,1');
            Route::delete('notifications/snoozed/{notification}', [NotificationController::class, 'unsnooze'])->whereUuid('notification')->middleware('throttle:60,1');
            Route::post('notifications/read-section', [NotificationController::class, 'markSectionRead'])->middleware('throttle:30,1');
            Route::get('settings/notify-smart', [RecapController::class, 'settings']);
            Route::patch('settings/notify-smart', [RecapController::class, 'updateSettings'])->middleware('throttle:30,1');
            Route::get('my-week', [RecapController::class, 'week']);
            Route::get('day-card', [DayCardController::class, 'show'])->middleware('throttle:60,1');
            Route::get('day-card/{style}.jpg', [DayCardController::class, 'image'])->whereIn('style', ['poster', 'receipt', 'minimal'])->middleware('throttle:60,1');
            Route::get('day-recap', [RecapController::class, 'day'])->middleware('throttle:60,1');
            Route::post('day-recap/hide', [RecapController::class, 'hideDay'])->middleware('throttle:20,1');
            Route::get('play-balance', [RecapController::class, 'balance']);
            Route::put('play-balance', [RecapController::class, 'saveBalance']);
            Route::get('capsules', [RecapController::class, 'capsules']);
            Route::post('capsules', [RecapController::class, 'storeCapsule'])->middleware('throttle:10,1');
            Route::delete('capsules/{capsule}', [RecapController::class, 'destroyCapsule'])->whereNumber('capsule');
            Route::put('settings/account/profanity', [SettingsAccountController::class, 'profanity']);
            Route::put('settings/account/teen-mode', [SettingsAccountController::class, 'teenMode']);
            // «Зв’язки й дані»: сервери з входом через GameCon, вивантаження даних.
            Route::get('settings/account', [SettingsAccountController::class, 'edit']);
            Route::delete('settings/account/connections/{client}', [SettingsAccountController::class, 'disconnect'])->whereNumber('client');
            Route::get('settings/account/export', [SettingsAccountController::class, 'export'])->middleware('throttle:3,60');
            Route::post('settings/account/exports', [SettingsAccountController::class, 'requestArchive'])->middleware('throttle:3,60');
            Route::get('settings/account/exports/{export}', [SettingsAccountController::class, 'downloadArchive'])->whereNumber('export')->middleware('throttle:10,1');
            Route::put('settings/account/login-alerts', [SettingsAccountController::class, 'loginAlerts']);
            // «Вигляд профілю»: тема за грою (порядок блоків — у settings/appearance).
            Route::put('settings/game-theme', [GameThemeController::class, 'update'])->middleware('throttle:20,1');
            // GameCon+: оформлення (колір і анімація ніку, рамка, кольори сторінки, ефект шапки).
            // Ціни залежать від каналу дистрибуції, тут їх не показуємо.
            Route::get('plus', [PlusController::class, 'index']);
            Route::get('plus/gifts/{gift}', [PlusController::class, 'gift'])->whereNumber('gift');
            Route::get('plus/compare', [PlusController::class, 'compare']);
            Route::get('plus/gift-targets', [PlusController::class, 'giftTargets'])->middleware('throttle:60,1');
            Route::put('plus/style', [PlusController::class, 'style'])->middleware('throttle:30,1');
            Route::put('plus/title', [PlusController::class, 'title'])->middleware('throttle:20,1');
            // GameCon+ на 5 акаунтів (№215).
            // Магазин оформлення (№255): рамки, кольори ніку, значки, ефекти шапки за баланс.
            Route::get('shop', [CosmeticsShopController::class, 'index']);
            Route::post('shop/buy', [CosmeticsShopController::class, 'buy'])->middleware('throttle:20,1');
            Route::post('shop/equip', [CosmeticsShopController::class, 'equip'])->middleware('throttle:60,1');
            Route::get('plus/household', [PlusController::class, 'household']);
            Route::post('plus/household', [PlusController::class, 'householdInvite'])->middleware('throttle:20,1');
            Route::post('plus/household/{member}/accept', [PlusController::class, 'householdAccept'])->whereNumber('member');
            Route::delete('plus/household/{member}', [PlusController::class, 'householdRemove'])->whereNumber('member');
            // Перші кроки новачка: номер → режим → ігри й сервери.
            Route::get('start', [StartController::class, 'index']);
            Route::post('start', [StartController::class, 'store']);
            Route::post('start/skip', [StartController::class, 'skip']);
            Route::post('start/phone', [StartController::class, 'phoneDone']);
            // ПК-програма: бібліотека ігор, FPS за залізом, «Не турбувати» в грі (ті самі дії, що на сайті).
            Route::get('pc', [PcController::class, 'index']);
            Route::get('pc/library', [PcController::class, 'library'])->middleware('module:games');
            Route::put('pc/library', [PcController::class, 'syncLibrary'])->middleware(['module:games', 'throttle:20,1']);
            Route::delete('pc/library/{device}', [PcController::class, 'forgetComputer'])->whereUuid('device')->middleware(['module:games', 'throttle:20,1']);
            Route::post('pc/fps', [PcController::class, 'fps'])->middleware(['module:games', 'throttle:30,1']);
            Route::get('pc/focus', [PcController::class, 'focus']);
            Route::post('pc/focus', [PcController::class, 'setFocus'])->middleware('throttle:30,1');
            Route::put('pc/focus/settings', [PcController::class, 'focusSettings'])->middleware('throttle:30,1');
            // Ігри на телефоні: знаходить їх лише застосунок, тому на сайті цих маршрутів немає.
            Route::get('phone/games', [PhoneGamesController::class, 'index'])->middleware(['module:games', 'throttle:60,1']);
            Route::put('phone/games', [PhoneGamesController::class, 'share'])->middleware(['module:games', 'throttle:30,1']);
            Route::delete('phone/games', [PhoneGamesController::class, 'forget'])->middleware(['module:games', 'throttle:30,1']);
            // Чати поверх гри: опитує лише ПК-програма, тому на сайті цього маршруту немає.
            Route::get('pc/chat-overlay', [PcController::class, 'chatOverlay'])->middleware(['module:messages', 'throttle:40,1']);
            // Копія налаштувань ПК-програми: потрібна лише їй, тому на сайті цих маршрутів немає.
            // Запуск гри на ПК з телефона: ПК каже «я тут» і забирає команду, телефон просить і питає, що вийшло.
            Route::get('pc/remote', [PcRemoteController::class, 'index'])->middleware(['module:games', 'throttle:60,1']);
            Route::post('pc/remote/beat', [PcRemoteController::class, 'beat'])->middleware(['module:games', 'throttle:120,1']);
            Route::post('pc/remote/launch', [PcRemoteController::class, 'launch'])->middleware(['module:games', 'throttle:20,1']);
            Route::get('pc/remote/commands/{command}', [PcRemoteController::class, 'status'])->whereUuid('command')->middleware(['module:games', 'throttle:120,1']);
            Route::post('pc/remote/commands/{command}', [PcRemoteController::class, 'result'])->whereUuid('command')->middleware(['module:games', 'throttle:60,1']);
            Route::delete('pc/remote/{device}', [PcRemoteController::class, 'forget'])->whereUuid('device')->middleware('throttle:20,1');
            Route::get('pc/copies', [PcController::class, 'copies'])->middleware('throttle:30,1');
            Route::put('pc/copies', [PcController::class, 'saveCopy'])->middleware('throttle:20,1');
            Route::delete('pc/copies/{device}', [PcController::class, 'deleteCopy'])->whereUuid('device')->middleware('throttle:20,1');
            // Мій ПК для «чи потягне» і повна сторінка гри (ті самі дані, що й сайт).
            Route::get('games/pc', [GameDealsController::class, 'pcShow'])->middleware('module:games');
            Route::put('games/pc', [GameDealsController::class, 'pcSave'])->middleware(['module:games', 'throttle:30,1']);
            Route::get('games/{game}', [GameController::class, 'show'])->middleware('module:games');
            // Гайди на сторінці гри й «Дякую» під гайдом або коментарем — ті самі дії, що на сайті.
            Route::post('games/{game}/guides', [GameController::class, 'guide'])->middleware(['module:games', 'throttle:20,1']);
            Route::delete('games/{game}/guides/{guide}', [GameController::class, 'deleteGuide'])->whereNumber('guide')->middleware('module:games');
            Route::post('games/{game}/guides/{guide}/vote', [GameController::class, 'voteGuide'])->whereNumber('guide')->middleware('throttle:60,1')->middleware('module:games');
            Route::post('thanks', [ThanksController::class, 'store'])->middleware('throttle:60,1');
            Route::post('ideas', [IdeaController::class, 'store'])->middleware('throttle:5,1');
            Route::post('ideas/{idea}/vote', [IdeaController::class, 'toggleVote'])->middleware('throttle:60,1');
            Route::get('settings/account-type', [AccountTypeController::class, 'edit']);
            Route::put('settings/account-type', [AccountTypeController::class, 'update'])->middleware('throttle:20,1');
            Route::post('settings/account-type/roster', [AccountTypeController::class, 'invite'])->middleware('throttle:30,1');
            Route::post('settings/account-type/links/{link}', [AccountTypeController::class, 'answer'])->whereNumber('link');
            Route::delete('settings/account-type/links/{link}', [AccountTypeController::class, 'remove'])->whereNumber('link');
            Route::post('settings/verification', [AccountTypeController::class, 'verify'])->middleware('throttle:5,1');
            Route::get('me/best-hours', [CreatorController::class, 'bestHours'])->middleware('throttle:60,1');
            Route::match(['put', 'delete'], 'gifts/{user:username}/{game}', [ProfileController::class, 'gift'])->withoutScopedBindings()->middleware('throttle:30,1');
            Route::get('me/author-stats', [CreatorController::class, 'stats'])->middleware('throttle:30,1');
            Route::get('settings/stream-schedule', [SetupController::class, 'scheduleShow'])->middleware('throttle:60,1');
            Route::put('settings/stream-schedule', [SetupController::class, 'schedule'])->middleware('throttle:30,1');
            // Рівні автора. Купівля підписки лишається на сайті (правила Google Play).
            Route::get('settings/subscriptions', [AuthorSubscriptionController::class, 'settings']);
            Route::put('settings/subscriptions/tiers', [AuthorSubscriptionController::class, 'saveTiers'])->middleware('throttle:20,1');
            Route::patch('author-subscriptions/{user}', [AuthorSubscriptionController::class, 'autoRenew']);
            Route::get('games/{game}/achievements', [SetupController::class, 'game'])->middleware(['module:games', 'throttle:30,1']);
            Route::get('u/{user:username}/achievements', [SetupController::class, 'achievements'])->middleware(['throttle:30,1', 'profile.preview']);
            Route::middleware('module:games')->controller(GameStatsController::class)->group(function () {
                Route::get('u/{user:username}/matches', 'matches')->middleware(['throttle:30,1', 'profile.preview']);
                Route::get('u/{user:username}/matches/compare', 'compare')->middleware('throttle:20,1');
                Route::post('matches/share', 'share')->middleware('throttle:10,1');
                Route::get('u/{user:username}/inventory', 'inventory')->middleware(['throttle:30,1', 'profile.preview']);
                Route::put('settings/inventory', 'inventoryVisibility')->middleware('throttle:20,1');
            });
            // «Телефон»: свій номер, набирач, дзвінки й повідомлення за номером, подарунки й передача.
            // Для покупок є маршрути google-play/phone та direct/billing/phone.
            Route::prefix('phone')->middleware('module:phone')->controller(PhoneController::class)->group(function () {
                Route::get('/', 'index');
                Route::post('random', 'random')->middleware('throttle:10,1');
                Route::get('lookup', 'lookup')->middleware('throttle:60,1');
                Route::get('check', 'check')->middleware('throttle:120,1');
                Route::get('suggest', 'suggest')->middleware('throttle:60,1');
                Route::post('dial', 'dial')->middleware('throttle:30,1');
                Route::put('settings', 'settings');
                Route::post('dismiss', 'dismiss');
                Route::post('transfer', 'transfer')->middleware('throttle:20,1');
                Route::post('offers/{offer}/accept', 'accept')->whereNumber('offer');
                Route::post('offers/{offer}/decline', 'decline')->whereNumber('offer');
                Route::delete('offers/{offer}', 'cancel')->whereNumber('offer');
                Route::post('gifts/{number}/give', 'regift')->whereNumber('number')->middleware('throttle:20,1');
                Route::post('gifts/{number}/claim', 'claim')->whereNumber('number');
            });
            Route::middleware('module:feed')->group(function () {
                // Активність друзів — окрема вкладка стрічки.
                Route::get('feed/activity', [FeedController::class, 'activity'])->middleware('throttle:60,1');
                Route::get('feed/fresh', [FeedController::class, 'fresh'])->middleware('throttle:30,1');
                Route::get('feed/widgets', [FeedController::class, 'widgets'])->middleware('throttle:60,1');
                Route::get('promo/slot/{placement}', [PromoController::class, 'show'])->where('placement', '[a-z]+')->middleware('throttle:60,1');
                Route::post('promo/dismiss/{banner}', [PromoController::class, 'dismiss'])->whereNumber('banner')->middleware('throttle:30,1');
                Route::get('posts/{post}/reactions', [PostController::class, 'reactors'])->whereNumber('post')->middleware('throttle:60,1');
                Route::post('posts/{post}/pin', [PostController::class, 'pin'])->whereNumber('post');
                Route::get('posts/drafts', [PostController::class, 'drafts']);
                Route::post('posts/{post}/publish', [PostController::class, 'release'])->whereNumber('post');
                Route::get('posts/{post}/coauthor', [PostCoauthorController::class, 'index'])->whereNumber('post')->middleware('throttle:60,1');
                Route::post('posts/{post}/coauthor', [PostCoauthorController::class, 'store'])->whereNumber('post')->middleware('throttle:20,1');
                Route::post('posts/{post}/coauthor/accept', [PostCoauthorController::class, 'accept'])->whereNumber('post')->middleware('throttle:20,1');
                Route::delete('posts/{post}/coauthor', [PostCoauthorController::class, 'destroy'])->whereNumber('post')->middleware('throttle:20,1');
                Route::get('posts/{post}/history', [PostController::class, 'history'])->whereNumber('post')->middleware('throttle:60,1');
                Route::patch('posts/{post}', [PostController::class, 'update'])->whereNumber('post')->middleware('throttle:30,1');
                Route::post('posts/{post}/share', [PostController::class, 'share'])->whereNumber('post')->middleware('throttle:30,1');
                Route::post('posts/{post}/quote', [PostController::class, 'quote'])->whereNumber('post')->middleware('throttle:30,1');
                Route::post('posts/{post}/hide', [PostController::class, 'hide'])->whereNumber('post');
                Route::delete('posts/{post}/hide', [PostController::class, 'unhide'])->whereNumber('post');
                Route::get('feed/less', [PostController::class, 'taste']);
                Route::delete('feed/less', [PostController::class, 'restoreTaste'])->middleware('throttle:60,1');
                Route::post('posts/{post}/mute', [PostController::class, 'mute'])->whereNumber('post');
                Route::post('posts/{post}/poll', [PostController::class, 'vote'])->whereNumber('post')->middleware('throttle:60,1');
                // Опитування в історії: голос і живі результати — ті самі дії, що stories.vote / stories.poll на сайті.
                Route::post('stories/{story}/vote', [StoryController::class, 'vote'])->whereNumber('story')->middleware('throttle:30,1');
                Route::get('stories/{story}/poll', [StoryController::class, 'poll'])->whereNumber('story')->middleware('throttle:120,1');
                Route::delete('comments/{comment}', [CommentController::class, 'destroy'])->whereNumber('comment');
                Route::post('comments/{comment}/like', [CommentController::class, 'like'])->whereNumber('comment')->middleware('throttle:120,1');
                Route::post('comments/{comment}/pin', [CommentController::class, 'pin'])->whereNumber('comment')->middleware('throttle:60,1');
                Route::post('comments/{comment}/visibility', [CommentController::class, 'visibility'])->whereNumber('comment')->middleware('throttle:60,1');
                Route::post('posts/{post}/slow-mode', [CommentController::class, 'slowMode'])->whereNumber('post')->middleware('throttle:20,1');
            });

            // Шапка профілю як на сайті: статистика, друзі, фото, аудіо, права (canPost, canMessage).
            Route::get('u/{user}', [ProfileController::class, 'show'])->middleware('profile.preview');
            Route::get('u/{user}/tab/{tab}', [ProfileController::class, 'tab'])->whereIn('tab', ['activity', 'wishlist'])->middleware(['throttle:60,1', 'profile.preview']);
            Route::get('u/{user}/card', [ProfileController::class, 'card']);
            Route::post('me/avatar', [ProfileController::class, 'updateAvatar']);
            Route::delete('me/avatar', [ProfileController::class, 'destroyAvatar']);
            Route::post('me/cover', [ProfileController::class, 'updateCover']);
            Route::post('me/cover-video', [ProfileController::class, 'updateCoverVideo'])->middleware('throttle:10,1');
            Route::delete('me/cover-video', [ProfileController::class, 'destroyCoverVideo']);
            Route::post('me/together', [ProfileController::class, 'together'])->middleware('throttle:30,1');
            Route::put('me/wishlist-visibility', [ProfileController::class, 'wishlistVisibility'])->middleware('throttle:30,1');
            Route::delete('settings/profile', [SettingsProfileController::class, 'destroy'])->middleware('throttle:6,1');
            Route::post('settings/profile/delete-code', [SettingsProfileController::class, 'deleteCode'])->middleware('throttle:3,10');
            Route::put('settings/navigation', [NavigationController::class, 'update']);
            Route::put('settings/navigation/header', [NavigationController::class, 'header']);
            Route::put('settings/navigation/order', [NavigationController::class, 'order']);
            Route::get('settings/partner', [PartnerController::class, 'show']);
            Route::post('settings/partner', [PartnerController::class, 'store'])->middleware('throttle:5,10');
            Route::put('settings/theme', [AppearanceController::class, 'theme']);
            Route::put('settings/reaction', [AppearanceController::class, 'reaction'])->middleware('throttle:30,1');
            Route::put('settings/density', [AppearanceController::class, 'density'])->middleware('throttle:30,1');
            Route::get('settings/security-check', [SecurityCenterController::class, 'check']);
            Route::post('settings/security/not-me', [SecurityCenterController::class, 'notMe'])->middleware('throttle:5,1');
            Route::get('settings/trusted-friends', [SecurityCenterController::class, 'trusted']);
            Route::put('settings/trusted-friends', [SecurityCenterController::class, 'saveTrusted'])->middleware('throttle:10,1');
            Route::get('recovery/vouch/{recovery}', [SecurityCenterController::class, 'vouch'])->whereNumber('recovery');
            Route::post('recovery/vouch/{recovery}', [SecurityCenterController::class, 'reveal'])->whereNumber('recovery')->middleware('throttle:10,1');
            Route::get('settings/privacy-check', [PrivacyCheckController::class, 'show']);
            Route::put('settings/privacy-check', [PrivacyCheckController::class, 'update'])->middleware('throttle:60,1,privacy-check');
            Route::get('settings/parental', [ParentalController::class, 'show']);
            Route::post('settings/parental', [ParentalController::class, 'invite'])->middleware('throttle:10,1');
            Route::post('settings/parental/{link}/accept', [ParentalController::class, 'accept'])->whereNumber('link');
            Route::put('settings/parental/{link}', [ParentalController::class, 'update'])->whereNumber('link');
            Route::put('settings/parental/{link}/pin', [ParentalController::class, 'pin'])->whereNumber('link')->middleware('throttle:10,1');
            Route::delete('settings/parental/{link}', [ParentalController::class, 'destroy'])->whereNumber('link');
            Route::put('settings/simple-ui', [AppearanceController::class, 'simple'])->middleware('throttle:30,1');
            Route::put('settings/accent', [AppearanceController::class, 'accent'])->middleware('throttle:30,1');
            Route::put('settings/mode', [AppearanceController::class, 'mode']);
            Route::get('settings/sections', [SectionsController::class, 'show']);
            Route::put('settings/sections', [SectionsController::class, 'update'])->middleware('throttle:30,1');
            Route::post('settings/sections/add', [SectionsController::class, 'add'])->middleware('throttle:30,1');
            Route::put('settings/sections/rules', [SectionsController::class, 'rules'])->middleware('throttle:30,1');
            Route::put('settings/sections/devices', [SectionsController::class, 'devices'])->middleware('throttle:30,1');
            Route::put('settings/sections/simple', [SectionsController::class, 'simple'])->middleware('throttle:30,1');
            Route::delete('settings/sections/simple', [SectionsController::class, 'showAll'])->middleware('throttle:30,1');
            Route::post('settings/sections/switch', [SectionsController::class, 'switch'])->middleware('throttle:60,1');
            Route::delete('settings/sections/switch', [SectionsController::class, 'resume'])->middleware('throttle:60,1');
            Route::put('settings/sections/look', [SectionsController::class, 'look'])->middleware('throttle:30,1');
            Route::post('settings/sections/hint/dismiss', [SectionsController::class, 'dismissHint'])->middleware('throttle:30,1');
            Route::get('settings/sections/share', [SectionsController::class, 'share']);
            Route::get('settings/sections/shared/{code}', [SectionsController::class, 'shared'])->where('code', '[A-Za-z0-9_-]{1,1200}');
            Route::post('settings/sections/import', [SectionsController::class, 'import'])->middleware('throttle:30,1');
            // Свій канал Twitch/YouTube і позначка LIVE у профілі.
            Route::put('settings/stream', [StreamController::class, 'update'])->middleware('throttle:10,1');
            Route::delete('settings/stream', [StreamController::class, 'destroy']);
            Route::post('settings/stream/live', [StreamController::class, 'live'])->middleware('throttle:20,1');
            // «Показувати, що я слухаю» — те саме налаштування, що й на сайті.
            Route::patch('settings/digest', [DigestController::class, 'update'])->middleware('throttle:30,1');
            Route::patch('settings/listening', [ListeningController::class, 'update'])->middleware('throttle:30,1');

            // Збережене: пости, фільми, ігри й сервери.
            Route::get('saved', [SavedController::class, 'index']);
            Route::get('later', [ReadingController::class, 'later']);
            Route::get('archive', [PostArchiveController::class, 'index']);
            Route::post('posts/{post}/archive', [PostArchiveController::class, 'toggle'])->middleware('throttle:60,1');
            Route::put('settings/archive', [PostArchiveController::class, 'settings'])->middleware('throttle:20,1');
            Route::get('help', [HelpController::class, 'index']);
            Route::get('help/{category}', [HelpController::class, 'category'])->where('category', '[a-z0-9-]+');
            Route::get('help/{category}/{article}', [HelpController::class, 'article'])->where(['category' => '[a-z0-9-]+', 'article' => '[a-z0-9-]+']);
            Route::get('support', [SupportController::class, 'index']);
            Route::post('support', [SupportController::class, 'store'])->middleware('throttle:6,10');
            Route::get('support/{ticket}', [SupportController::class, 'show'])->whereNumber('ticket');
            Route::post('support/{ticket}/reply', [SupportController::class, 'reply'])->whereNumber('ticket')->middleware('throttle:20,1');
            Route::post('support/{ticket}/close', [SupportController::class, 'close'])->whereNumber('ticket');
            Route::post('support/{ticket}/rate', [SupportController::class, 'rate'])->whereNumber('ticket');
            Route::get('support/{ticket}/files/{message}/{index}', [SupportController::class, 'file'])->whereNumber(['ticket', 'message', 'index'])->withoutScopedBindings();
            Route::post('posts/{post}/later', [ReadingController::class, 'toggleLater'])->middleware('throttle:60,1');
            Route::post('report', [ReportController::class, 'store'])->middleware('throttle:20,10');
            Route::get('settings/reports', [ReportController::class, 'index']);
            Route::get('settings/trash', [TrashController::class, 'index']);
            Route::delete('settings/trash', [TrashController::class, 'empty'])->middleware('throttle:10,1');
            Route::post('settings/trash/{kind}/{id}', [TrashController::class, 'restore'])->whereIn('kind', Trash::KINDS)->whereNumber('id')->middleware('throttle:60,1');
            Route::delete('settings/trash/{kind}/{id}', [TrashController::class, 'destroy'])->whereIn('kind', Trash::KINDS)->whereNumber('id')->middleware('throttle:60,1');
            Route::get('settings/keyword-alerts', [ReadingController::class, 'alerts']);
            Route::post('settings/keyword-alerts', [ReadingController::class, 'addAlert'])->middleware('throttle:30,1');
            Route::delete('settings/keyword-alerts', [ReadingController::class, 'removeAlert']);
            Route::post('c/{community}/welcome-seen', [ReadingController::class, 'welcomeSeen']);
            Route::post('undo', UndoController::class)->middleware('throttle:60,1');
            Route::post('saved', [SavedController::class, 'toggle'])->middleware('throttle:60,1');
            // «Стежити» (сповіщення про новини гри, сервера чи фільму) і «Закріпити в профілі».
            Route::post('follows', [FollowController::class, 'toggle'])->middleware('throttle:60,1');
            Route::post('me/pin', [ProfileController::class, 'pin']);
            Route::get('ready', [ReadyToPlayController::class, 'show']);
            Route::put('ready', [ReadyToPlayController::class, 'update'])->middleware('throttle:30,1');
            Route::delete('ready', [ReadyToPlayController::class, 'destroy']);
            Route::put('me/status', [StatusController::class, 'update'])->middleware('throttle:30,1');
            Route::put('me/presence', [StatusController::class, 'presence'])->middleware('throttle:30,1');
            Route::put('me/pause', [StatusController::class, 'pause'])->middleware('throttle:30,1');
            // LiveCast — нативні відеостріми (окремо від GameCast).
            Route::prefix('livecast')->whereNumber('livecast')->group(function () {
                Route::controller(LiveCastIntegrationController::class)->group(function () {
                    Route::get('integrations', 'index');
                    Route::put('integrations/{provider}', 'update')->whereIn('provider', ['donatik', 'donatello'])->middleware('throttle:30,1');
                    Route::post('integrations/{provider}/test', 'test')->whereIn('provider', ['donatik', 'donatello'])->middleware('throttle:10,1');
                });
                Route::controller(LiveCastController::class)->group(function () {
                    Route::get('/', 'index');
                    Route::get('pulse', 'pulse')->middleware('throttle:60,1');
                    Route::post('/', 'store')->middleware('throttle:6,1');
                    Route::get('{livecast}', 'show');
                    Route::get('{livecast}/state', 'state')->middleware('throttle:120,1');
                    Route::post('{livecast}/join', 'join')->middleware('throttle:20,1');
                    Route::post('{livecast}/leave', 'leave');
                    Route::post('{livecast}/end', 'end');
                    Route::post('{livecast}/messages', 'message')->middleware('throttle:60,1');
                    Route::post('{livecast}/gifts', 'gift')->middleware('throttle:30,1');
                    Route::post('{livecast}/like', 'like')->middleware('throttle:60,1');
                    Route::put('{livecast}/donations', 'donations')->middleware('throttle:20,1');
                    Route::post('{livecast}/ai/watch', [StreamAiController::class, 'watchLiveCast'])->middleware('throttle:20,1');
                    Route::post('{livecast}/ai/promo', [StreamAiController::class, 'promoLiveCast'])->middleware('throttle:20,1');
                });
                Route::put('{livecast}/goals', [LiveCastExtrasController::class, 'goals'])->middleware('throttle:30,1');
                Route::post('{livecast}/poll', [LiveCastExtrasController::class, 'openPoll'])->middleware('throttle:20,1');
                Route::post('{livecast}/poll/vote', [LiveCastExtrasController::class, 'vote'])->middleware('throttle:30,1');
                Route::delete('{livecast}/poll', [LiveCastExtrasController::class, 'closePoll']);
                Route::post('{livecast}/guests', [LiveCastExtrasController::class, 'requestGuest'])->middleware('throttle:10,1');
                Route::delete('{livecast}/guests', [LiveCastExtrasController::class, 'cancelGuest']);
                Route::post('{livecast}/guests/{guest}', [LiveCastExtrasController::class, 'invite'])->whereNumber('guest')->middleware('throttle:30,1');
                Route::delete('{livecast}/guests/{guest}', [LiveCastExtrasController::class, 'dropGuest'])->whereNumber('guest');
                Route::get('{livecast}/raid-targets', [LiveCastExtrasController::class, 'raidTargets'])->middleware('throttle:30,1');
                Route::post('{livecast}/raid', [LiveCastExtrasController::class, 'raid'])->middleware('throttle:6,1');
                Route::get('{livecast}/summary', [LiveCastExtrasController::class, 'summary'])->middleware('throttle:30,1');
                Route::post('{livecast}/summary/publish', [LiveCastExtrasController::class, 'publishSummary'])->middleware('throttle:5,1');
                Route::get('schedule', [LiveCastExtrasController::class, 'schedule']);
                Route::post('schedule', [LiveCastExtrasController::class, 'storeSchedule'])->middleware('throttle:20,1');
                Route::delete('schedule/{schedule}', [LiveCastExtrasController::class, 'destroySchedule'])->whereNumber('schedule');
                Route::get('{livecast}/highlights', [StreamerMediaController::class, 'highlights'])->middleware('throttle:30,1');
                Route::post('{livecast}/highlights', [StreamerMediaController::class, 'detectHighlights'])->middleware('throttle:6,1');
                Route::post('{livecast}/highlights/{index}/cut', [StreamerMediaController::class, 'cutHighlight'])->whereNumber('index')->middleware('throttle:20,1');
                Route::get('{livecast}/costream/friends', [LiveCastExtrasController::class, 'costreamCandidates'])->middleware('throttle:30,1');
                Route::post('{livecast}/costream/invite/{user}', [LiveCastExtrasController::class, 'costreamInvite'])->whereNumber('user')->middleware('throttle:20,1');
                Route::post('{livecast}/costream/accept', [LiveCastExtrasController::class, 'costreamAccept'])->middleware('throttle:20,1');
                Route::delete('{livecast}/costream', [LiveCastExtrasController::class, 'costreamLeave']);
                Route::delete('{livecast}/costream/{user}', [LiveCastExtrasController::class, 'costreamLeave'])->whereNumber('user');
                Route::patch('{livecast}/costream/layout', [LiveCastExtrasController::class, 'costreamLayout'])->middleware('throttle:60,1');
                Route::get('costream/invites', [LiveCastExtrasController::class, 'costreamInvites'])->middleware('throttle:60,1');
                Route::put('{livecast}/restream', [LiveCastExtrasController::class, 'restream'])->middleware('throttle:20,1');
            });
            // Записи ефірів (VOD) LiveCast і GameCast.
            Route::prefix('recordings')->whereNumber(['recording', 'mark'])->controller(RecordingController::class)->group(function () {
                Route::get('/', 'index')->middleware('throttle:60,1');
                Route::get('{recording}', 'show');
                Route::get('{recording}/media', 'media')->middleware('throttle:60,1');
                Route::post('{recording}/marks', 'mark')->middleware('throttle:30,1');
                Route::delete('{recording}/marks/{mark}', 'unmark');
                Route::post('{recording}/cut', 'cut')->middleware('throttle:10,1');
                Route::delete('{recording}', 'destroy');
            });
            // Шоу наживо: сцена, гості з питанням на таймері, слухачі.
            Route::prefix('shows')->whereNumber(['show', 'user'])->group(function () {
                Route::controller(LiveShowController::class)->group(function () {
                    Route::get('/', 'index');
                    Route::get('pulse', 'pulse')->middleware('throttle:60,1');
                    Route::post('/', 'store')->middleware('throttle:6,1');
                    Route::get('{show}', 'show');
                    Route::get('{show}/state', 'state')->middleware('throttle:120,1');
                    Route::post('{show}/join', 'join')->middleware('throttle:20,1');
                    Route::post('{show}/leave', 'leave');
                    Route::post('{show}/hand', 'hand')->middleware('throttle:30,1');
                    Route::post('{show}/floor/{user:id}', 'floor')->withoutScopedBindings()->middleware('throttle:60,1');
                    Route::delete('{show}/floor/{user:id}', 'unfloor')->withoutScopedBindings();
                    Route::post('{show}/speakers', 'addSpeaker')->middleware('throttle:30,1');
                    Route::delete('{show}/speakers/{user:id}', 'removeSpeaker')->withoutScopedBindings();
                    Route::post('{show}/start', 'start');
                    Route::post('{show}/end', 'end');
                });
                Route::get('gifts/shop', [GcGiftController::class, 'shop'])->middleware('throttle:60,1');
                Route::post('gifts/packs/{pack}', [GcGiftController::class, 'buy'])->whereNumber('pack')->middleware('throttle:20,1');
                Route::post('{show}/like/{user:id}', [GcGiftController::class, 'like'])->withoutScopedBindings()->middleware('throttle:60,1');
                Route::post('{show}/gift/{user:id}', [GcGiftController::class, 'gift'])->withoutScopedBindings()->middleware('throttle:30,1');
                Route::post('{show}/ai/watch', [StreamAiController::class, 'watchShow'])->middleware('throttle:20,1');
                Route::post('{show}/ai/promo', [StreamAiController::class, 'promoShow'])->middleware('throttle:20,1');
            });
            // Персонаж-аватар: той самий конструктор, що й на сайті.
            Route::get('settings/character', [AvatarCharacterController::class, 'edit']);
            Route::put('me/character', [AvatarCharacterController::class, 'update'])->middleware('throttle:30,1');
            Route::delete('me/character', [AvatarCharacterController::class, 'destroy']);
            Route::delete('me/status', [StatusController::class, 'destroy']);

            // Запросити друзів (реферальна програма) і вступ за посиланням-запрошенням у клан, сім’ю чи спільноту.
            Route::get('invite', [ReferralController::class, 'index']);
            Route::get('join/{token}', [InviteLinkController::class, 'show']);
            Route::post('join/{token}', [InviteLinkController::class, 'accept'])->middleware('throttle:20,1');

            Route::post('ai/rewrite', [AiController::class, 'rewrite'])->middleware('throttle:30,1');

            Route::prefix('stickers/group/{type}/{id}')->whereIn('type', GroupStickers::OWNERS)->whereNumber('id')->middleware('module:messages')->group(function () {
                Route::get('/', [GroupStickerController::class, 'show']);
                Route::post('/', [GroupStickerController::class, 'upload'])->middleware('throttle:10,1');
                Route::patch('{sticker}', [GroupStickerController::class, 'update'])->whereNumber('sticker');
                Route::delete('{sticker}', [GroupStickerController::class, 'destroy'])->whereNumber('sticker');
            });

            Route::prefix('messages')->middleware('module:messages')->whereNumber(['conversation', 'message'])->group(function () {
                Route::get('saved', [MessengerController::class, 'saved']);
                Route::get('{conversation}/catch-up', [MessengerController::class, 'catchUp'])->middleware('throttle:60,1');
                Route::put('{conversation}/bot', [BotController::class, 'direct'])->middleware('throttle:20,1');
                Route::get('{conversation}/commands', [BotController::class, 'commands'])->middleware('throttle:120,1');
                Route::post('{conversation}/commands/{command}', [BotController::class, 'run'])->middleware('throttle:30,1');
                Route::post('components/{message}', [BotController::class, 'component'])->middleware('throttle:60,1');
                Route::post('{conversation}/settings', [MessengerController::class, 'update']);
                Route::post('{conversation}/request', [MessageRequestController::class, 'accept']);
                Route::delete('{conversation}/request', [MessageRequestController::class, 'destroy']);
                Route::post('{conversation}/request/block', [MessageRequestController::class, 'block']);
                Route::post('{conversation}/pin', [MessengerController::class, 'pin']);
                Route::put('{conversation}/sound', [MessengerController::class, 'sound']);
                Route::post('{conversation}/unread', [MessengerController::class, 'markUnread']);
                Route::post('{conversation}/slow', [MessengerController::class, 'slow']);
                Route::post('{conversation}/automod', [MessengerController::class, 'automod']);
                Route::post('{conversation}/receipts', [MessengerController::class, 'receipts']);
                Route::put('folders/mute', [MessengerController::class, 'folderMute']);
                Route::put('{conversation}/folder', [MessengerController::class, 'folder']);
                Route::post('{conversation}/members/{user}/role', [MessengerController::class, 'memberRole']);
                Route::post('{conversation}/forward', [MessageBatchController::class, 'forward'])->middleware('throttle:15,1');
                Route::post('{conversation}/delete', [MessageBatchController::class, 'destroy'])->middleware('throttle:15,1');
                Route::post('{conversation}/messages/{message}/forward', [MessageController::class, 'forward'])->middleware('throttle:30,1');
                Route::post('{conversation}/messages/{message}/favorite', [MessageController::class, 'favorite'])->middleware('throttle:60,1');
                Route::post('{conversation}/members', [MessengerController::class, 'addMembers']);
                Route::delete('{conversation}/members/{user}', [MessengerController::class, 'removeMember']);
                Route::get('reminders', [MessageReminderController::class, 'index'])->middleware('throttle:60,1');
                Route::delete('reminders/{reminder}', [MessageReminderController::class, 'destroy'])->whereNumber('reminder');
                Route::post('{conversation}/messages/{message}/remind', [MessageReminderController::class, 'store'])->middleware('throttle:30,1');
                Route::get('{conversation}/history', [MessengerController::class, 'history'])->whereNumber('conversation')->middleware('throttle:60,1');
                Route::get('{conversation}/day', [MessengerController::class, 'day'])->whereNumber('conversation')->middleware('throttle:60,1');
                Route::get('{conversation}/around/{message}', [MessengerController::class, 'around'])->whereNumber(['conversation', 'message'])->middleware('throttle:60,1')->missing(fn () => abort(404, MessengerController::CLOSED));
                Route::get('exports/{export}', [ChatExportController::class, 'download'])->whereNumber('export')->middleware('throttle:20,1');
                Route::get('{conversation}/exports', [ChatExportController::class, 'index'])->whereNumber('conversation')->middleware('throttle:60,1');
                Route::post('{conversation}/exports', [ChatExportController::class, 'store'])->whereNumber('conversation')->middleware('throttle:10,1');
                Route::get('{conversation}/shared', [ChatToolsController::class, 'shared'])->middleware('throttle:120,1');
                Route::post('{conversation}/members/{user}/restrict', [ChatToolsController::class, 'restrict']);
                Route::delete('{conversation}/members/{user}/restrict', [ChatToolsController::class, 'lift']);
                Route::post('{conversation}/background', [ChatToolsController::class, 'background'])->middleware('throttle:30,1');
                Route::get('{conversation}/bots', [ChatBotController::class, 'index']);
                Route::put('{conversation}/bots/ai', [ChatBotController::class, 'ai'])->middleware('throttle:30,1');
                Route::post('{conversation}/ai/summary', [AiController::class, 'summary'])->middleware('throttle:20,1');
                Route::put('{conversation}/bots/welcome', [ChatBotController::class, 'welcome'])->middleware('throttle:30,1');
                Route::post('{conversation}/bots/posts', [ChatBotController::class, 'store'])->middleware('throttle:30,1');
                Route::patch('{conversation}/bots/posts/{automation}', [ChatBotController::class, 'update'])->whereNumber('automation');
                Route::delete('{conversation}/bots/posts/{automation}', [ChatBotController::class, 'destroy'])->whereNumber('automation');
                Route::get('attachments/{attachment}/preview', [ChatToolsController::class, 'preview'])->whereNumber('attachment')->middleware('throttle:120,1');
                // Гілки, закріплені, нотатка до бесіди, фото на один перегляд.
                Route::get('{conversation}/messages/{message}/thread', [ChatExtrasController::class, 'thread']);
                Route::post('{conversation}/messages/{message}/transcribe', [ChatExtrasController::class, 'transcribe'])->middleware('throttle:20,1');
                Route::post('{conversation}/messages/{message}/thread', [ChatExtrasController::class, 'reply'])->middleware('throttle:60,1');
                Route::post('{conversation}/messages/{message}/pin', [ChatExtrasController::class, 'pin'])->middleware('throttle:30,1');
                Route::post('{conversation}/games', [ChatFunController::class, 'game'])->middleware('throttle:10,1');
                Route::post('{conversation}/messages/{message}/game', [ChatFunController::class, 'move'])->middleware('throttle:60,1');
                Route::get('{conversation}/replies', [ChatFunController::class, 'replies'])->middleware('throttle:30,1');
                Route::get('{conversation}/streak', [ChatFunController::class, 'streak'])->middleware('throttle:60,1');
                Route::get('{conversation}/search', [ChatFunController::class, 'search'])->middleware('throttle:30,1');
                Route::put('{conversation}/note', [ChatExtrasController::class, 'note'])->middleware('throttle:30,1');
                Route::get('attachments/{attachment}/once', [ChatExtrasController::class, 'once'])->whereNumber('attachment')->middleware('throttle:30,1');
                Route::patch('{conversation}/messages/{message}', [MessageController::class, 'update']);
                Route::delete('{conversation}/messages/{message}', [MessageController::class, 'destroy']);
                Route::post('{conversation}/messages/{message}/report', [MessageController::class, 'report'])->middleware('throttle:20,1');
                // Реакція на повідомлення — той самий контролер і набір емодзі, що й на сайті.
                Route::get('{conversation}/messages/{message}/reactions', [MessageController::class, 'reactors'])->middleware('throttle:60,1');
                Route::post('{conversation}/messages/{message}/react', [MessageController::class, 'react'])->middleware('throttle:60,1');
                Route::get('{conversation}/call-plans/events', [CallPlanController::class, 'events'])->middleware('throttle:60,1');
                Route::post('{conversation}/call-plans', [CallPlanController::class, 'store'])->middleware('throttle:10,1');
                Route::patch('{conversation}/messages/{message}/call-plan', [CallPlanController::class, 'update'])->middleware('throttle:20,1');
                Route::delete('{conversation}/messages/{message}/call-plan', [CallPlanController::class, 'destroy'])->middleware('throttle:20,1');
                Route::post('{conversation}/messages/{message}/call-plan', [CallPlanController::class, 'answer'])->middleware('throttle:60,1');
                Route::post('{conversation}/time-polls', [TimePollController::class, 'store'])->middleware('throttle:10,1');
                Route::post('{conversation}/messages/{message}/time-poll', [TimePollController::class, 'answer'])->middleware('throttle:60,1');
                Route::post('{conversation}/messages/{message}/time-poll/decide', [TimePollController::class, 'decide'])->middleware('throttle:20,1');
                Route::delete('{conversation}/messages/{message}/time-poll', [TimePollController::class, 'destroy'])->middleware('throttle:20,1');
                Route::post('{conversation}/polls', [MessageController::class, 'poll'])->middleware('throttle:10,1');
                Route::post('{conversation}/messages/{message}/vote', [MessageController::class, 'vote'])->middleware('throttle:60,1');
                Route::post('{conversation}/messages/{message}/close-poll', [MessageController::class, 'closePoll'])->middleware('throttle:20,1');
                Route::post('{conversation}/messages/{message}/ban-guest', [GuestBanController::class, 'store'])->middleware('throttle:20,1');
            });

            Route::prefix('cinema')->middleware('module:cinema')->group(function () {
                Route::get('import', [AnimeImportController::class, 'show']);
                Route::post('import/preview', [AnimeImportController::class, 'preview'])->middleware('throttle:10,1');
                Route::post('import', [AnimeImportController::class, 'store'])->middleware('throttle:10,1');
                Route::post('import/requests', [AnimeImportController::class, 'requestMissing'])->middleware('throttle:5,1');
                // «Тайтл тижня» — те саме, що на сайті.
                Route::get('week', [CinemaController::class, 'week']);
                Route::post('week/{movie}', [CinemaController::class, 'voteWeek'])->middleware('throttle:20,1');
                Route::get('lists', [MovieListController::class, 'index']);
                Route::post('lists', [MovieListController::class, 'store'])->middleware('throttle:20,1');
                Route::get('lists/{list}', [MovieListController::class, 'show'])->whereNumber('list');
                Route::put('lists/{list}', [MovieListController::class, 'update'])->whereNumber('list')->middleware('throttle:30,1');
                Route::delete('lists/{list}', [MovieListController::class, 'destroy'])->whereNumber('list');
                Route::post('lists/{list}/items', [MovieListController::class, 'item'])->whereNumber('list')->middleware('throttle:60,1');
                Route::post('lists/{list}/like', [MovieListController::class, 'like'])->whereNumber('list')->middleware('throttle:60,1');
                Route::post('lists/{list}/follow', [MovieListController::class, 'follow'])->whereNumber('list')->middleware('throttle:60,1');
                Route::post('lists/{list}/members', [MovieListController::class, 'addMember'])->whereNumber('list')->middleware('throttle:30,1');
                Route::delete('lists/{list}/members/{user:id}', [MovieListController::class, 'removeMember'])->whereNumber(['list', 'user'])->withoutScopedBindings();
                Route::get('lists/{list}/comments', [MovieListController::class, 'comments'])->whereNumber('list');
                Route::post('lists/{list}/comments', [MovieListController::class, 'comment'])->whereNumber('list')->middleware('throttle:20,1');
                Route::delete('lists/{list}/comments/{comment}', [MovieListController::class, 'destroyComment'])->whereNumber(['list', 'comment']);
                Route::put('lists/{list}/order', [MovieListController::class, 'reorder'])->whereNumber('list')->middleware('throttle:30,1');
                Route::get('reviews', [MovieReviewController::class, 'feed']);
                Route::post('reviews/{review}/like', [MovieReviewController::class, 'like'])->whereNumber('review')->middleware('throttle:60,1');
                Route::get('{movie}/lists', [MovieListController::class, 'forMovie']);
                Route::get('{movie}/reviews', [MovieReviewController::class, 'index'])->middleware('throttle:60,1');
                Route::post('{movie}/reviews', [MovieReviewController::class, 'store'])->middleware('throttle:10,1');
                Route::delete('{movie}/reviews', [MovieReviewController::class, 'destroy']);
            });

            Route::prefix('me/playing')->group(function () {
                Route::get('/', [PlayingController::class, 'show']);
                Route::get('search', [PlayingController::class, 'search'])->middleware('throttle:120,1');
                Route::put('/', [PlayingController::class, 'update'])->middleware('throttle:30,1');
                Route::delete('/', [PlayingController::class, 'destroy']);
                Route::put('auto', [PlayingController::class, 'auto']);
                Route::post('steam', [PlayingController::class, 'linkSteam'])->middleware('throttle:10,1');
                Route::delete('steam', [PlayingController::class, 'unlinkSteam']);
                Route::put('consoles', [PlayingController::class, 'consoles'])->middleware('throttle:20,1');
                Route::get('friends', [PlayingController::class, 'friends'])->middleware('throttle:60,1');
                Route::post('voice', [PlayingController::class, 'voice'])->middleware(['throttle:6,1', 'module:party']);
            });

            // Панель лідера: сім’ї, клани й спільноти разом; зміна лідера за згодою.
            Route::prefix('leader')->group(function () {
                Route::get('/', [LeaderController::class, 'index']);
                Route::post('requests/{leadership}/{action}', [LeaderController::class, 'decide'])->whereNumber('leadership')->whereIn('action', ['accept', 'decline', 'cancel'])->middleware('throttle:20,1');
                Route::post('{kind}/{id}/claim', [LeaderController::class, 'claim'])->whereIn('kind', ['family', 'clan', 'community'])->whereNumber('id')->middleware('throttle:10,1');
                Route::post('{kind}/{id}/people/{user:id}', [LeaderController::class, 'answer'])->whereIn('kind', ['family', 'clan', 'community'])->whereNumber(['id', 'user'])->middleware('throttle:60,1');
                Route::post('{kind}/{id}/people/{user:id}/nudge', [LeaderController::class, 'nudge'])->whereIn('kind', ['family', 'clan', 'community'])->whereNumber(['id', 'user'])->middleware('throttle:20,1');
                Route::post('{kind}/{id}/blocks', [LeaderController::class, 'block'])->whereIn('kind', ['family', 'clan', 'community'])->whereNumber('id')->middleware('throttle:20,1');
                Route::delete('{kind}/{id}/blocks/{user:id}', [LeaderController::class, 'unblock'])->whereIn('kind', ['family', 'clan', 'community'])->whereNumber(['id', 'user']);
            });

            // Заступник на час: лідер передає права до певного дня.
            Route::prefix('deputy/{kind}/{id}')->whereIn('kind', ['family', 'clan'])->whereNumber('id')->group(function () {
                Route::post('/', [DeputyController::class, 'store'])->middleware('throttle:10,1');
                Route::delete('/', [DeputyController::class, 'destroy'])->middleware('throttle:10,1');
            });

            // Відпустка в сім’ї та клані: «Мене не буде з … до …».
            Route::prefix('absence/{kind}/{id}')->whereIn('kind', ['family', 'clan'])->whereNumber('id')->group(function () {
                Route::post('/', [AbsenceController::class, 'store'])->middleware('throttle:10,1');
                Route::delete('/', [AbsenceController::class, 'destroy'])->middleware('throttle:10,1');
                Route::put('limit', [AbsenceController::class, 'limit'])->middleware('throttle:20,1');
            });

            // Календар подій.
            Route::prefix('events')->middleware('module:events')->group(function () {
                Route::get('/', [EventController::class, 'index']);
                Route::get('releases', [EventController::class, 'releases'])->middleware('module:games');
                Route::put('reminder', [EventController::class, 'reminder']);
                Route::post('server/{server}', [EventController::class, 'storeServer'])->middleware('throttle:20,1');
                Route::post('server/{event}/rsvp', [EventController::class, 'rsvpServer'])->whereNumber('event');
                Route::delete('server/{event}', [EventController::class, 'destroyServer'])->whereNumber('event');
                Route::post('game/{game}', [EventController::class, 'storeGame'])->middleware('throttle:20,1');
                Route::post('game/{event}/rsvp', [EventController::class, 'rsvpGame'])->whereNumber('event');
                Route::delete('game/{event}', [EventController::class, 'destroyGame'])->whereNumber('event');
            });

            Route::get('hall-of-fame', HallOfFameController::class);

            // Клани й гільдії мультиплеєрних ігор.
            Route::prefix('clans')->middleware('module:clans')->group(function () {
                Route::get('/', [ClanController::class, 'index']);
                Route::get('create', [ClanController::class, 'create']);
                Route::post('/', [ClanController::class, 'store'])->middleware('throttle:10,1');
                Route::get('following', [ClanFollowController::class, 'index']);
                Route::get('league/matches/{match}/comments', [ClanFollowController::class, 'comments'])->whereNumber('match');
                Route::post('league/matches/{match}/comments', [ClanFollowController::class, 'comment'])->whereNumber('match')->middleware('throttle:20,1');
                Route::get('league', [ClanLeagueController::class, 'index']);
                Route::post('league/seasons', [ClanLeagueController::class, 'storeSeason'])->middleware('throttle:10,1');
                Route::post('league/seasons/{season}/finish', [ClanLeagueController::class, 'finishSeason'])->whereNumber('season');
                Route::post('league/matches/{match}/resolve', [ClanLeagueController::class, 'resolve'])->whereNumber('match');
                Route::post('league/matches/{match}/predict', [ClanLeagueController::class, 'predict'])->whereNumber('match')->middleware('throttle:60,1');
                Route::prefix('{clan}')->group(function () {
                    Route::get('/', [ClanController::class, 'show']);
                    // Скріми: пропозиція, відповідь, перенесення, рахунок.
                    Route::post('matches', [ClanScrimController::class, 'store'])->middleware('throttle:20,1');
                    Route::post('matches/{match}/{action}', [ClanScrimController::class, 'act'])->whereNumber('match')->whereIn('action', ClanScrimController::ACTIONS)->middleware('throttle:30,1');
                    Route::post('league/join', [ClanLeagueController::class, 'join'])->middleware('throttle:10,1');
                    Route::post('league/challenge', [ClanLeagueController::class, 'challenge'])->middleware('throttle:20,1');
                    Route::post('league/matches/{match}/report', [ClanLeagueController::class, 'report'])->whereNumber('match')->middleware('throttle:30,1');
                    Route::post('follow', [ClanFollowController::class, 'toggle'])->middleware('throttle:30,1');
                    Route::get('team-stats', [ClanTeamStatsController::class, 'show'])->middleware('throttle:30,1');
                    Route::post('team-stats/members/{member}/role', [ClanTeamStatsController::class, 'role'])->whereNumber('member')->middleware('throttle:30,1');
                    Route::get('raids', [GuildRaidController::class, 'index'])->middleware('throttle:60,1');
                    Route::post('raids', [GuildRaidController::class, 'store'])->middleware('throttle:10,1');
                    Route::post('raids/dkp', [GuildRaidController::class, 'adjust'])->middleware('throttle:30,1');
                    Route::post('raids/{raid}/signup', [GuildRaidController::class, 'signup'])->whereNumber('raid')->middleware('throttle:30,1');
                    Route::post('raids/{raid}/leave', [GuildRaidController::class, 'leave'])->whereNumber('raid')->middleware('throttle:30,1');
                    Route::post('raids/{raid}/complete', [GuildRaidController::class, 'complete'])->whereNumber('raid')->middleware('throttle:30,1');
                    Route::post('raids/{raid}/loot', [GuildRaidController::class, 'loot'])->whereNumber('raid')->middleware('throttle:30,1');
                    Route::post('raids/{raid}/cancel', [GuildRaidController::class, 'cancel'])->whereNumber('raid')->middleware('throttle:30,1');
                    Route::post('league/matches/{match}/faceit', [ClanLeagueController::class, 'faceit'])->whereNumber('match')->middleware('throttle:20,1');
                    Route::post('league/matches/{match}/lineup', [ClanLeagueController::class, 'lineup'])->whereNumber('match')->middleware('throttle:30,1');
                    Route::post('league/matches/{match}/lineup/respond', [ClanLeagueController::class, 'respond'])->whereNumber('match')->middleware('throttle:30,1');
                    Route::post('league/matches/{match}/{action}', [ClanLeagueController::class, 'act'])->whereNumber('match')->whereIn('action', ['accept', 'decline', 'cancel', 'confirm', 'dispute'])->middleware('throttle:30,1');
                    Route::post('join', [ClanController::class, 'join'])->middleware('throttle:20,1');
                    Route::post('leave', [ClanController::class, 'leave']);
                    Route::post('invite-link', [InviteLinkController::class, 'clan'])->middleware('throttle:20,1');
                    Route::post('allies', [ClanController::class, 'ally']);
                    Route::post('allies/{alliance}/accept', [ClanController::class, 'acceptAlly'])->whereNumber('alliance');
                    Route::post('members/{member}/nudge', [ClanController::class, 'nudge'])->whereNumber('member')->middleware('throttle:20,1');
                    Route::post('members/{member}', [ClanController::class, 'member'])->whereNumber('member');
                    Route::put('decline-replies', [ClanController::class, 'declineReplies']);
                    Route::post('settings', [ClanController::class, 'update']);
                    Route::post('ai/rules', [ClanController::class, 'aiRules'])->middleware('throttle:10,1');
                    Route::post('ai/ranks', [ClanController::class, 'aiRanks'])->middleware('throttle:10,1');
                    Route::delete('/', [ClanController::class, 'destroy']);
                    Route::post('news', [ClanController::class, 'news'])->middleware('throttle:20,1');
                    Route::delete('news/{news}', [ClanController::class, 'deleteNews'])->whereNumber('news');
                    Route::post('events', [ClanController::class, 'event'])->middleware('throttle:20,1');
                    Route::post('events/{event}/rsvp', [ClanController::class, 'rsvp'])->whereNumber('event');
                    Route::post('events/{event}/bracket', [ClanController::class, 'bracket'])->whereNumber('event')->middleware('throttle:30,1');
                    Route::get('events/{event}/bracket', [ClanController::class, 'bracketState'])->whereNumber('event')->middleware('throttle:120,1');
                    Route::delete('events/{event}', [ClanController::class, 'deleteEvent'])->whereNumber('event');
                    Route::post('shifts', [ClanController::class, 'shift'])->middleware('throttle:20,1');
                    Route::post('shifts/{shift}', [ClanController::class, 'shiftAction'])->whereNumber('shift')->middleware('throttle:60,1');
                    Route::post('contributions', [ClanController::class, 'contribute'])->middleware('throttle:30,1');
                    Route::post('contributions/{contribution}', [ClanController::class, 'review'])->whereNumber('contribution');
                    Route::post('spend', [ClanController::class, 'spend'])->middleware('throttle:30,1');
                    Route::get('chat', [ClanController::class, 'chat']);
                });
            });

            Route::middleware('module:communities')->group(function () {
                Route::get('communities', [CommunityController::class, 'index']);
                Route::get('community-templates', [CommunityController::class, 'templates']);
                Route::post('communities', [CommunityController::class, 'store'])->middleware('throttle:10,1');
            });

            Route::middleware('module:communities')->prefix('c/{community}')->group(function () {
                Route::get('/', [CommunityController::class, 'show']);
                Route::get('hub', [CommunityHubController::class, 'hub']);
                Route::get('calendar', [CommunityHubController::class, 'calendar']);
                Route::post('events', [CommunityHubController::class, 'storeEvent'])->middleware('throttle:20,1');
                Route::post('events/{event}/rsvp', [CommunityHubController::class, 'rsvp'])->whereNumber('event')->withoutScopedBindings();
                Route::get('events/{event}/attendees', [CommunityHubController::class, 'attendees'])->whereNumber('event')->withoutScopedBindings();
                Route::get('events/{event}/stories', [CommunityHubController::class, 'eventStories'])->whereNumber('event')->withoutScopedBindings();
                Route::post('events/{event}/stories', [CommunityHubController::class, 'storeEventStory'])->whereNumber('event')->withoutScopedBindings()->middleware('throttle:20,1');
                // Файлообмінник: список, завантаження, доступ (T151).
                Route::get('files', [CommunityFileController::class, 'index']);
                Route::post('files', [CommunityFileController::class, 'store'])->middleware('throttle:20,1');
                Route::put('files/settings', [CommunityFileController::class, 'settings'])->middleware('throttle:30,1');
                Route::put('files/person', [CommunityFileController::class, 'person'])->middleware('throttle:30,1');
                Route::post('files/{file}', [CommunityFileController::class, 'update'])->whereNumber('file')->withoutScopedBindings()->middleware('throttle:20,1');
                Route::delete('files/{file}', [CommunityFileController::class, 'destroy'])->whereNumber('file')->withoutScopedBindings();
                Route::put('files/{file}/access', [CommunityFileController::class, 'access'])->whereNumber('file')->withoutScopedBindings()->middleware('throttle:60,1');
                Route::get('files/{file}/download', [CommunityFileController::class, 'download'])->whereNumber('file')->withoutScopedBindings()->middleware('throttle:60,1');
                Route::get('wiki', [CommunityHubController::class, 'wikiIndex']);
                Route::post('wiki', [CommunityHubController::class, 'wikiSave'])->middleware('throttle:30,1');
                Route::get('wiki/{slug}', [CommunityHubController::class, 'wikiShow']);
                Route::post('wiki/{slug}/revert/{revision}', [CommunityHubController::class, 'wikiRevert'])->whereNumber('revision')->middleware('throttle:20,1');
                Route::post('points/{user:id}', [CommunityHubController::class, 'grantPoints'])->whereNumber('user')->withoutScopedBindings()->middleware('throttle:60,1');
                Route::post('invite-link', [InviteLinkController::class, 'community'])->middleware('throttle:20,1');
                Route::post('queue/{post}', [CommunityController::class, 'approvePost'])->whereNumber('post')->withoutScopedBindings();
                Route::delete('queue/{post}', [CommunityController::class, 'rejectPost'])->whereNumber('post')->withoutScopedBindings();
                Route::get('channels', [CommunityChannelController::class, 'index']);
                Route::post('channels', [CommunityChannelController::class, 'store'])->middleware('throttle:30,1');
                Route::put('channels/order', [CommunityChannelController::class, 'reorder']);
                Route::get('channels/members', [CommunityChannelController::class, 'members'])->middleware('throttle:60,1');
                Route::get('channels/{channel}', [CommunityChannelController::class, 'show'])->whereNumber('channel');
                Route::patch('channels/{channel}', [CommunityChannelController::class, 'update'])->whereNumber('channel');
                Route::delete('channels/{channel}', [CommunityChannelController::class, 'destroy'])->whereNumber('channel');
                // Форум-канали: теми з відповідями; вибір ролі за реакцією.
                Route::get('channels/{channel}/topics', [CommunityForumController::class, 'index'])->whereNumber('channel');
                Route::post('channels/{channel}/topics', [CommunityForumController::class, 'store'])->whereNumber('channel')->middleware('throttle:10,1');
                Route::get('channels/{channel}/topics/{topic}', [CommunityForumController::class, 'show'])->whereNumber(['channel', 'topic'])->withoutScopedBindings();
                Route::patch('channels/{channel}/topics/{topic}', [CommunityForumController::class, 'update'])->whereNumber(['channel', 'topic'])->withoutScopedBindings();
                Route::delete('channels/{channel}/topics/{topic}', [CommunityForumController::class, 'destroy'])->whereNumber(['channel', 'topic'])->withoutScopedBindings();
                Route::post('channels/{channel}/topics/{topic}/replies', [CommunityForumController::class, 'reply'])->whereNumber(['channel', 'topic'])->withoutScopedBindings()->middleware('throttle:30,1');
                Route::delete('channels/{channel}/topics/{topic}/replies/{reply}', [CommunityForumController::class, 'destroyReply'])->whereNumber(['channel', 'topic', 'reply'])->withoutScopedBindings();
                Route::post('channels/{channel}/role-pick', [CommunityChannelController::class, 'rolePick'])->whereNumber('channel')->middleware('throttle:10,1');
                Route::post('channel-categories', [CommunityChannelController::class, 'storeCategory'])->middleware('throttle:30,1');
                Route::patch('channel-categories/{category}', [CommunityChannelController::class, 'updateCategory'])->whereNumber('category');
                Route::delete('channel-categories/{category}', [CommunityChannelController::class, 'destroyCategory'])->whereNumber('category');
                Route::post('join', [CommunityController::class, 'join'])->middleware('throttle:60,1');
                Route::post('rules/accept', [CommunityController::class, 'acceptRules'])->middleware('throttle:30,1');
                Route::get('log', [CommunityController::class, 'log']);
                // Правила й довідник спільноти (застосунок показує їх у шторці).
                Route::get('rules', [CommunityController::class, 'page'])->defaults('page', 'rules');
                Route::get('handbook', [CommunityController::class, 'page'])->defaults('page', 'handbook');
                Route::delete('join', [CommunityController::class, 'leave']);
                Route::get('photos', [PhotoController::class, 'community'])->middleware('module:photos');
                Route::delete('/', [CommunityController::class, 'destroy']);
                Route::get('settings', [CommunityController::class, 'edit']);
                Route::patch('settings', [CommunityController::class, 'update']);
                Route::patch('settings/rules', [CommunityController::class, 'updateRules']);
                Route::put('settings/access', [CommunityController::class, 'updateAccess']);
                Route::post('ai/description', [AiController::class, 'description'])->middleware('throttle:10,1');
                Route::post('images/{field}', [CommunityController::class, 'updateImage'])->whereIn('field', ['avatar', 'cover']);
                Route::get('members', [CommunityMemberController::class, 'index']);
                Route::put('raid', [CommunityMemberController::class, 'raid'])->middleware('throttle:20,1');
                Route::delete('raid/newcomers', [CommunityMemberController::class, 'clean'])->middleware('throttle:10,1');
                Route::post('members/{user}/approve', [CommunityMemberController::class, 'approve']);
                Route::delete('members/{user}/request', [CommunityMemberController::class, 'decline']);
                Route::patch('members/{user}', [CommunityMemberController::class, 'role']);
                Route::delete('members/{user}', [CommunityMemberController::class, 'destroy']);
            });

            Route::middleware('module:photos')->group(function () {
                Route::get('photos', [PhotoController::class, 'index']);
                Route::get('photos/u/{user}', [PhotoController::class, 'user']);
                Route::post('photos/upload', [PhotoController::class, 'quickUpload'])->middleware('throttle:30,1');
                Route::put('photos/signature', [PhotoController::class, 'signature'])->middleware('throttle:30,1');
                Route::get('photos/{photo}/clean', [PhotoController::class, 'clean'])->whereNumber('photo')->middleware('throttle:30,1');
                Route::post('photos/sort', [PhotoController::class, 'sort'])->middleware('throttle:6,1');
                Route::post('photos/sort/apply', [PhotoController::class, 'applySort'])->middleware('throttle:20,1');
                Route::get('photos/duplicates', [PhotoController::class, 'duplicates'])->middleware('throttle:10,1');
                Route::get('photos/map', [PhotoController::class, 'memoriesMap']);
                Route::get('screenshots', [ScreenshotController::class, 'index']);
                Route::post('albums', [PhotoAlbumController::class, 'store'])->middleware('throttle:20,1');
            });

            Route::middleware('module:photos')->whereNumber(['album', 'photo'])->group(function () {
                Route::get('albums/{album}', [PhotoAlbumController::class, 'show']);
                Route::post('albums/{album}/photos', [PhotoAlbumController::class, 'upload'])->middleware('throttle:30,1');
                Route::get('photos/{photo}', [PhotoController::class, 'show']);
                Route::post('photos/{photo}/like', [PhotoController::class, 'like'])->middleware('throttle:120,1');
                Route::get('albums/{album}/slides', [PhotoAlbumController::class, 'slides'])->middleware('throttle:60,1');
                Route::patch('albums/{album}', [PhotoAlbumController::class, 'update']);
                Route::delete('albums/{album}', [PhotoAlbumController::class, 'destroy']);
                Route::post('albums/{album}/contributors', [PhotoAlbumController::class, 'storeContributor'])->middleware('throttle:30,1');
                Route::delete('albums/{album}/contributors/{user}', [PhotoAlbumController::class, 'destroyContributor'])->withoutScopedBindings();
                Route::post('photos/{photo}/tags', [PhotoController::class, 'tag'])->middleware('throttle:30,1');
                Route::delete('photos/{photo}/tags/{user}', [PhotoController::class, 'untag'])->withoutScopedBindings();
                Route::patch('photos/{photo}', [PhotoController::class, 'update']);
                Route::delete('photos/{photo}', [PhotoController::class, 'destroy']);
                Route::post('photos/{photo}/cover', [PhotoController::class, 'cover']);
                Route::get('photos/{photo}/comments', [PhotoController::class, 'comments']);
                Route::post('photos/{photo}/comments', [PhotoController::class, 'comment'])->middleware('throttle:30,1');
            });

            Route::prefix('music')->middleware('module:music')->group(function () {
                Route::get('/', [MusicController::class, 'index']);
                // Розділ у стилі Apple Music (ті самі контролери, що й на сайті).
                Route::get('home', [MusicHubController::class, 'home']);
                Route::get('new', [MusicHubController::class, 'newest']);
                Route::get('radio', [MusicHubController::class, 'radio']);
                Route::get('library', [MusicHubController::class, 'library']);
                Route::post('library/sections', [MusicHubController::class, 'sections']);
                // «Джем»: застосунок читає й зберігає налаштування через міст (як на сайті /music/jam).
                Route::match(['get', 'put'], 'jam', [ListenPartyController::class, 'jamPrefs'])->middleware('throttle:30,1');
                Route::get('library/{section}', [MusicHubController::class, 'librarySection'])->where('section', '[a-z]+');
                Route::get('artist', [MusicHubController::class, 'artist']);
                Route::get('artist/info', [MusicHubController::class, 'artistInfo'])->middleware('throttle:60,1');
                Route::get('album', [MusicHubController::class, 'album']);
                Route::get('mix/{key}', [MusicHubController::class, 'mix'])->where('key', '[a-z]+');
                Route::get('mood/{key}', [MusicHubController::class, 'mood'])->where('key', '[a-z]+');
                Route::get('tracks/{track}/moods', [MusicHubController::class, 'trackMoodsShow'])->whereNumber('track');
                Route::post('tracks/{track}/moods', [MusicHubController::class, 'voteMood'])->whereNumber('track')->middleware('throttle:60,1');
                Route::get('genre', [MusicHubController::class, 'genre']);
                Route::get('charts', [MusicHubController::class, 'charts']);
                Route::get('replay/{year?}', [MusicHubController::class, 'replay'])->whereNumber('year');
                Route::get('station', [MusicHubController::class, 'station'])->middleware('throttle:120,1');
                Route::get('playlists/mine', [MusicHubController::class, 'myPlaylists']);
                // Кімнати «Слухати разом» (ті самі шляхи, що на сайті).
                Route::get('rooms', [ListenRoomController::class, 'index']);
                Route::post('rooms', [ListenRoomController::class, 'store'])->middleware('throttle:10,1');
                Route::get('rooms/{type}/{id}', [ListenRoomController::class, 'group'])->whereIn('type', ['family', 'clan', 'community'])->whereNumber('id');
                Route::put('rooms/{type}/{id}/policy', [ListenRoomController::class, 'policy'])->whereIn('type', ['family', 'clan', 'community'])->whereNumber('id');
                Route::get('find', [MusicHubController::class, 'search']);
                Route::post('tracks/{track}/favorite', [MusicHubController::class, 'favorite'])->whereNumber('track');
                Route::delete('tracks/{track}/favorite', [MusicHubController::class, 'unfavorite'])->whereNumber('track');
                Route::get('u/{user}', [MusicController::class, 'user']);
                Route::post('tracks', [TrackController::class, 'store'])->middleware('throttle:60,1');
                Route::post('tracks/import', [TrackImportController::class, 'store'])->middleware('throttle:10,1');
                Route::get('imports', [TrackImportController::class, 'index']);
                Route::delete('imports/{import}', [TrackImportController::class, 'destroy'])->whereNumber('import');
                Route::get('playlists/groups', [PlaylistController::class, 'groups']);
                Route::get('playlists/of/{scope}/{id}', [PlaylistController::class, 'ofGroup'])->whereIn('scope', PlaylistShare::SCOPES)->whereNumber('id')->middleware('throttle:60,1');
                Route::post('playlists/{playlist}/groups', [PlaylistController::class, 'shareGroup'])->whereNumber('playlist')->middleware('throttle:20,1');
                Route::delete('playlists/groups/{share}', [PlaylistController::class, 'unshareGroup'])->whereNumber('share');
                Route::post('playlists', [PlaylistController::class, 'store'])->middleware('throttle:20,1');
                Route::get('search', [MusicController::class, 'search'])->middleware('throttle:120,1');
                Route::delete('now-playing', [NowPlayingController::class, 'destroy']);
                Route::post('connect/heartbeat', [MusicConnectController::class, 'heartbeat'])->middleware('throttle:music-connect');
                Route::get('connect/resume', [MusicConnectController::class, 'resume'])->middleware('throttle:30,1');
                Route::delete('connect/resume', [MusicConnectController::class, 'forget'])->middleware('throttle:30,1');
                Route::post('connect/command', [MusicConnectController::class, 'command'])->middleware('throttle:60,1');
                Route::get('lyrics/find', [TrackController::class, 'findLyrics'])->middleware('throttle:60,1');
                Route::whereNumber(['track', 'playlist'])->group(function () {
                    Route::post('tracks/{track}/library', [TrackController::class, 'add']);
                    Route::get('tracks/{track}/lyrics', [TrackController::class, 'lyrics']);
                    // «Завантажити на пристрій» в оригінальній якості (офлайн-музика застосунку).
                    Route::get('tracks/{track}/download', [TrackController::class, 'download']);
                    Route::get('tracks/{track}/metadata', [TrackController::class, 'metadata'])->middleware('throttle:10,1');
                    Route::delete('tracks/{track}/library', [TrackController::class, 'remove']);
                    Route::get('playlists/{playlist}', [PlaylistController::class, 'show']);
                    Route::patch('tracks/{track}', [TrackController::class, 'update']);
                    Route::delete('tracks/{track}', [TrackController::class, 'destroy']);
                    Route::post('playlists/{playlist}', [PlaylistController::class, 'update']);
                    Route::delete('playlists/{playlist}', [PlaylistController::class, 'destroy']);
                    Route::post('playlists/{playlist}/tracks/{track}', [PlaylistController::class, 'attach']);
                    Route::delete('playlists/{playlist}/tracks/{track}', [PlaylistController::class, 'detach']);
                });
                Route::prefix('spotify')->middleware('throttle:120,1')->group(function () {
                    Route::patch('/', [SpotifyController::class, 'update']);
                    Route::get('search', [SpotifyController::class, 'search']);
                    Route::get('library/{section}', [SpotifyController::class, 'library']);
                    Route::get('playlists/{playlist}', [SpotifyController::class, 'playlist']);
                });
            });

            Route::prefix('cinema')->middleware('module:cinema')->group(function () {
                Route::get('/', [CinemaController::class, 'index']);
                Route::get('my', [CinemaController::class, 'my']);
                Route::get('ten/{user:username}', [CinemaController::class, 'ten']);
                Route::post('ten', [CinemaController::class, 'toggleTen']);
                Route::post('ratings/{user:username}', [CinemaController::class, 'followRatings']);
                Route::get('search', [CinemaController::class, 'search'])->middleware('throttle:120,1');
                Route::get('{movie}', [CinemaController::class, 'show']);
                Route::patch('{movie}/status', [CinemaController::class, 'status'])->middleware('throttle:60,1');
                Route::put('{movie}/rating', [CinemaController::class, 'rate'])->middleware('throttle:60,1');
                Route::post('{movie}/started', [CinemaController::class, 'started'])->middleware('throttle:30,1');
                // Плеєр застосунку: серії й озвучки, позначки «переглянуто», місце перегляду, прямі потоки.
                Route::get('{movie}/episodes', [CinemaController::class, 'episodeList'])->middleware('throttle:60,1');
                Route::post('{movie}/episodes', [CinemaController::class, 'episode'])->middleware('throttle:60,1');
                // Оцінки й обговорення серій без спойлерів (№271).
                Route::get('{movie}/episodes/{season}/{episode}/talk', [EpisodeTalkController::class, 'show'])->whereNumber(['season', 'episode'])->middleware('throttle:60,1');
                Route::post('{movie}/episodes/{season}/{episode}/rate', [EpisodeTalkController::class, 'rate'])->whereNumber(['season', 'episode'])->middleware('throttle:60,1');
                Route::post('{movie}/episodes/{season}/{episode}/comments', [EpisodeTalkController::class, 'comment'])->whereNumber(['season', 'episode'])->middleware('throttle:20,1');
                Route::delete('{movie}/episodes/{season}/{episode}/comments/{comment}', [EpisodeTalkController::class, 'destroy'])->whereNumber(['season', 'episode', 'comment']);
                Route::get('{movie}/episodes/{season}/{episode}/live', [LiveCommentController::class, 'index'])->whereNumber(['season', 'episode'])->middleware('throttle:60,1');
                Route::post('{movie}/episodes/{season}/{episode}/live', [LiveCommentController::class, 'store'])->whereNumber(['season', 'episode'])->middleware('throttle:30,1');
                Route::delete('{movie}/episodes/{season}/{episode}/live/{comment}', [LiveCommentController::class, 'destroy'])->whereNumber(['season', 'episode', 'comment']);
                Route::post('{movie}/broken', [CinemaController::class, 'brokenPlayer'])->middleware('throttle:20,1');
                Route::put('{movie}/progress', [CinemaController::class, 'progress'])->middleware('throttle:60,1');
                Route::get('{movie}/stream', [CinemaController::class, 'stream'])->middleware('throttle:60,1');
                Route::get('{movie}/comments', [CinemaController::class, 'comments']);
                Route::post('{movie}/comments', [CinemaController::class, 'comment'])->middleware('throttle:30,1');
            });

            Route::prefix('servers')->middleware('module:servers')->group(function () {
                Route::get('/', [ServerController::class, 'index']);
                Route::get('compare', [ServerController::class, 'compare']);
                Route::get('seek', [ServerCommunityController::class, 'seek']);
                Route::post('seek', [ServerCommunityController::class, 'seekPost'])->middleware('throttle:5,10');
                Route::post('seek/{post}/reply', [ServerCommunityController::class, 'seekReply'])->whereNumber('post')->middleware('throttle:20,1');
                Route::post('seek/{post}/close', [ServerCommunityController::class, 'seekClose'])->whereNumber('post');
                Route::get('{server}/community', [ServerCommunityController::class, 'hub'])->middleware('throttle:60,1');
                Route::post('{server}/petitions', [ServerCommunityController::class, 'petition'])->middleware('throttle:10,1');
                Route::post('{server}/petitions/{petition}/vote', [ServerCommunityController::class, 'vote'])->whereNumber('petition')->middleware('throttle:60,1');
                Route::post('{server}/petitions/{petition}/answer', [ServerCommunityController::class, 'answer'])->whereNumber('petition')->middleware('throttle:30,1');
                Route::post('{server}/bugs', [ServerCommunityController::class, 'bug'])->middleware('throttle:10,1');
                Route::post('{server}/bugs/{bug}/status', [ServerCommunityController::class, 'bugStatus'])->whereNumber('bug')->middleware('throttle:60,1');
                Route::post('{server}/schedule', [ServerScheduleController::class, 'store'])->middleware('throttle:20,1');
                Route::post('{server}/schedule/alerts', [ServerScheduleController::class, 'alerts'])->middleware('throttle:30,1');
                Route::put('{server}/schedule/{schedule}', [ServerScheduleController::class, 'update'])->whereNumber('schedule')->middleware('throttle:20,1');
                Route::delete('{server}/schedule/{schedule}', [ServerScheduleController::class, 'destroy'])->whereNumber('schedule')->middleware('throttle:20,1');
                Route::post('{server}/chronicle', [ServerCommunityController::class, 'chronicle'])->middleware('throttle:10,1');
                Route::post('{server}/chronicle/{entry}/decide', [ServerCommunityController::class, 'chronicleDecide'])->whereNumber('entry')->middleware('throttle:60,1');
                Route::post('{server}/admin-rating', [ServerCommunityController::class, 'rateAdmin'])->middleware('throttle:10,1');
                Route::get('{server}/manage', [ServerOwnerController::class, 'manage']);
                Route::post('{server}/whitelist/settings', [ServerOwnerController::class, 'whitelistSettings'])->middleware('throttle:20,1');
                Route::post('{server}/whitelist', [ServerOwnerController::class, 'whitelistApply'])->middleware('throttle:5,1');
                Route::post('{server}/whitelist/{app}/decide', [ServerOwnerController::class, 'whitelistDecide'])->whereNumber('app')->middleware('throttle:60,1');
                Route::post('{server}/quests', [ServerOwnerController::class, 'questStore'])->middleware('throttle:20,1');
                Route::post('{server}/quests/{quest}/toggle', [ServerOwnerController::class, 'questToggle'])->whereNumber('quest')->middleware('throttle:60,1');
                Route::post('{server}/quests/{quest}/code', [ServerOwnerController::class, 'questCode'])->whereNumber('quest')->middleware('throttle:20,1');
                Route::post('{server}/backstory', [ServerOwnerController::class, 'backstory'])->middleware('throttle:10,1');
                Route::post('{server}/backstory/save', [ServerOwnerController::class, 'backstorySave'])->middleware('throttle:20,1');
                Route::post('{server}/slot', [ServerSlotController::class, 'store'])->middleware('throttle:20,1');
                Route::delete('{server}/slot', [ServerSlotController::class, 'destroy']);
                Route::post('{server}/ping', [ServerStatusController::class, 'ping'])->middleware('throttle:10,1');
                Route::post('suggest', [ServerController::class, 'suggest'])->middleware('throttle:5,10');
                Route::get('{server}', [ServerController::class, 'show']);
                Route::get('{server}/families', [ServerFamiliesController::class, 'index']);
                Route::post('{server}/verify', [ServerController::class, 'verify'])->middleware('throttle:10,1');
                Route::post('{server}/news', [ServerController::class, 'news'])->middleware('throttle:20,1');
                Route::delete('{server}/news/{news}', [ServerController::class, 'destroyNews'])->whereNumber('news');
                Route::post('{server}/partnership', [ServerPartnershipController::class, 'store'])->middleware('throttle:5,10');
                Route::delete('{server}/partnership', [ServerPartnershipController::class, 'destroy']);
            });

            Route::post('servers/{server}/tournaments', [TournamentController::class, 'store'])->middleware(['module:servers', 'throttle:10,10']);
            Route::prefix('tournaments')->middleware('module:servers')->whereNumber(['tournament', 'match', 'submission', 'entry'])->group(function () {
                Route::get('/', [TournamentController::class, 'index']);
                Route::get('{tournament}', [TournamentController::class, 'show']);
                Route::post('{tournament}/join', [TournamentController::class, 'join'])->middleware('throttle:20,1');
                Route::delete('{tournament}/join', [TournamentController::class, 'leave']);
                Route::post('{tournament}/start', [TournamentController::class, 'start']);
                Route::post('{tournament}/matches/{match}', [TournamentController::class, 'report'])->middleware('throttle:60,1');
                Route::post('{tournament}/check-in', [TournamentController::class, 'checkIn'])->middleware('throttle:20,1');
                Route::delete('{tournament}/entries/{entry}', [TournamentController::class, 'removeEntry'])->middleware('throttle:60,1');
                Route::post('{tournament}/matches/{match}/no-show', [TournamentController::class, 'noShow'])->middleware('throttle:60,1');
                Route::post('{tournament}/matches/{match}/replay', [TournamentController::class, 'replay'])->middleware('throttle:30,1');
                Route::post('{tournament}/matches/{match}/dispute', [TournamentController::class, 'dispute'])->middleware('throttle:10,1');
                Route::delete('{tournament}/matches/{match}/dispute', [TournamentController::class, 'keepResult'])->middleware('throttle:30,1');
                Route::post('{tournament}/prize', [TournamentController::class, 'prize'])->middleware('throttle:10,1');
                Route::post('{tournament}/matches/{match}/predict', [TournamentController::class, 'predict'])->middleware('throttle:60,1');
                Route::post('{tournament}/submissions', [TournamentController::class, 'submit'])->middleware('throttle:10,1');
                Route::post('{tournament}/submissions/{submission}', [TournamentController::class, 'review'])->middleware('throttle:120,1');
                Route::post('{tournament}/finish', [TournamentController::class, 'finish']);
                Route::post('{tournament}/broadcast', [TournamentController::class, 'broadcast'])->middleware('throttle:20,1');
                Route::post('{tournament}/matches/{match}/live', [TournamentController::class, 'live'])->middleware('throttle:120,1');
                Route::post('{tournament}/matches/{match}/faceit', [TournamentController::class, 'faceit'])->middleware('throttle:20,1');
                Route::post('{tournament}/moments', [TournamentController::class, 'moment'])->middleware('throttle:10,1');
                Route::get('{tournament}/players/{entry}', [TournamentController::class, 'player']);
                Route::post('{tournament}/mvp', [TournamentController::class, 'mvp'])->middleware('throttle:20,1');
                Route::delete('{tournament}', [TournamentController::class, 'destroy']);
            });

            Route::get('wrapped', [WrappedController::class, 'show'])->middleware('throttle:30,1');

            Route::prefix('quests')->middleware('module:quests')->group(function () {
                Route::get('/', [QuestController::class, 'index']);
                Route::post('{quest}/claim', [QuestController::class, 'claim'])->where('quest', '[a-z]{2,24}')->middleware('throttle:30,1');
                Route::post('week/{quest}/claim', [QuestController::class, 'claimWeekly'])->where('quest', '[a-z]{2,20}')->middleware('throttle:30,1');
            });

            Route::get('level', [LevelController::class, 'index'])->middleware('throttle:30,1');
            // POST: відповідь одразу позначає моменти побаченими.
            Route::post('level/fresh', [LevelController::class, 'fresh'])->middleware('throttle:30,1');
            Route::get('streams/live', LiveNowController::class)->middleware('throttle:60,1');
            Route::get('transparency', TransparencyController::class)->middleware('throttle:60,1');
            Route::get('rewards', [LoginRewardController::class, 'index'])->middleware('module:quests');
            Route::post('rewards/claim', [LoginRewardController::class, 'claim'])->middleware(['module:quests', 'throttle:10,1']);
            Route::prefix('cards')->middleware('module:quests')->group(function () {
                Route::get('/', [CardController::class, 'index']);
                Route::get('list', [CardController::class, 'list'])->middleware('throttle:120,1');
                Route::post('open', [CardController::class, 'open'])->middleware('throttle:10,1');
                Route::post('dust', [CardController::class, 'dust'])->middleware('throttle:10,1');
                Route::get('chance', [CardController::class, 'chance'])->middleware('throttle:120,1');
                Route::post('drops/{drop}/open', [CardController::class, 'openDrop'])->whereNumber('drop')->middleware('throttle:30,1');
                Route::post('{card}/split', [CardController::class, 'split'])->where('card', '[gc]\d{1,10}')->middleware('throttle:60,1');
                Route::post('{card}/gift', [CardController::class, 'gift'])->where('card', '[gc]\d{1,10}')->middleware('throttle:20,1');
                Route::post('{card}/craft', [CardController::class, 'craft'])->where('card', '[gc]\d{1,10}')->middleware('throttle:20,1');
                Route::post('{card}/showcase', [CardController::class, 'showcase'])->where('card', '[gc]\d{1,10}')->middleware('throttle:30,1');
            });
            Route::prefix('season-events')->middleware('module:quests')->group(function () {
                Route::get('/', [SiteEventController::class, 'index']);
                Route::get('{slug}', [SiteEventController::class, 'show'])->where('slug', '[a-z0-9-]+');
                Route::post('{slug}/claim', [SiteEventController::class, 'claim'])->where('slug', '[a-z0-9-]+')->middleware('throttle:20,1');
            });
            Route::prefix('season')->middleware('module:quests')->group(function () {
                Route::get('/', [SeasonController::class, 'index']);
                Route::post('levels/{level}/{track}/claim', [SeasonController::class, 'claim'])->whereNumber('level')->whereIn('track', ['free', 'plus'])->middleware('throttle:60,1');
                Route::post('equip', [SeasonController::class, 'equip'])->middleware('throttle:60,1');
            });

            Route::post('covers', [StreamerMediaController::class, 'cover'])->middleware('throttle:10,1');
            Route::get('media-kit', [StreamerMediaController::class, 'mediaKit']);
            Route::patch('media-kit', [StreamerMediaController::class, 'shareMediaKit'])->middleware('throttle:20,1');

            Route::prefix('moments')->middleware('module:moments')->whereNumber('moment')->group(function () {
                Route::get('/', [MomentController::class, 'index']);
                Route::post('/', [MomentController::class, 'store'])->middleware('throttle:10,60');
                Route::post('upload', [MomentController::class, 'upload'])->middleware('throttle:10,60');
                Route::post('{moment}/like', [MomentController::class, 'like'])->middleware('throttle:120,1');
                Route::get('votes', [MomentController::class, 'votes']);
                Route::post('{moment}/vote', [MomentController::class, 'vote'])->middleware('throttle:60,1');
                Route::delete('votes/{game:id}', [MomentController::class, 'unvote'])->whereNumber('game');
                Route::post('{moment}/vertical', [MomentController::class, 'vertical'])->middleware('throttle:10,10');
                Route::patch('{moment}/visibility', [MomentController::class, 'visibility'])->middleware('throttle:60,1');
                Route::delete('{moment}', [MomentController::class, 'destroy']);
            });

            Route::prefix('party')->middleware('module:party')->whereNumber('party')->group(function () {
                Route::post('start', [PartyController::class, 'start'])->middleware('throttle:20,1');
                Route::get('hub', [PartyHubController::class, 'hub']);
                Route::get('play-now', [PartyHubController::class, 'playNow']);
                Route::post('play-now', [PartyHubController::class, 'playNowStart'])->middleware('throttle:20,1');
                Route::delete('play-now', [PartyHubController::class, 'playNowStop']);
                Route::put('hours', [PartyHubController::class, 'hours'])->middleware('throttle:30,1');
                Route::post('trainings', [PartyHubController::class, 'trainingStore'])->middleware('throttle:10,1');
                Route::post('trainings/{training}/checkin', [PartyHubController::class, 'trainingCheckin'])->whereNumber('training')->middleware('throttle:20,1');
                Route::delete('trainings/{training}', [PartyHubController::class, 'trainingLeave'])->whereNumber('training');
                Route::post('challenges', [PartyHubController::class, 'challengeStore'])->middleware('throttle:10,1');
                Route::post('challenges/{challenge}/score', [PartyHubController::class, 'challengeScore'])->whereNumber('challenge')->middleware('throttle:60,1');
                Route::post('friends-playing/{game:slug}', [PartyHubController::class, 'callFriends'])->middleware('throttle:10,1');
                Route::put('nearby', [PartyHubController::class, 'nearby'])->middleware('throttle:20,1');
                Route::delete('nearby', [PartyHubController::class, 'nearbyOff']);
                Route::get('finder/steam', [PartyHubController::class, 'findSteam'])->middleware('throttle:10,1');
                Route::post('finder', [PartyHubController::class, 'findHandles'])->middleware('throttle:20,1');
                Route::put('recruit', [PartyHubController::class, 'recruitProfile'])->middleware('throttle:20,1');
                Route::get('recruits', [PartyHubController::class, 'recruits']);
                Route::post('recruits/{player:id}', [PartyHubController::class, 'recruit'])->whereNumber('player')->middleware('throttle:20,1');
                Route::post('boards', [PartyRoomController::class, 'boardStore'])->middleware('throttle:20,1');
                Route::get('boards/{board}', [PartyRoomController::class, 'board'])->whereNumber('board')->middleware('throttle:240,1');
                Route::post('boards/{board}/strokes', [PartyRoomController::class, 'draw'])->whereNumber('board')->middleware('throttle:240,1');
                Route::post('boards/{board}/undo', [PartyRoomController::class, 'undo'])->whereNumber('board')->middleware('throttle:120,1');
                Route::delete('boards/{board}/strokes', [PartyRoomController::class, 'clear'])->whereNumber('board')->middleware('throttle:30,1');
                Route::post('boards/{board}/image', [PartyRoomController::class, 'boardImage'])->whereNumber('board')->middleware('throttle:20,1');
                Route::get('boards/{board}/image', [PartyRoomController::class, 'showBoardImage'])->whereNumber('board')->middleware('throttle:120,1');
                Route::post('boards/{board}/save', [PartyRoomController::class, 'saveBoard'])->whereNumber('board')->middleware('throttle:20,1');
                Route::delete('boards/{board}', [PartyRoomController::class, 'destroyBoard'])->whereNumber('board');
                Route::get('{party}/extras', [PartyRoomController::class, 'extras']);
                Route::post('{party}/pass', [PartyRoomController::class, 'pass'])->middleware('throttle:20,1');
                Route::put('{party}/repeat', [PartyRoomController::class, 'repeat'])->middleware('throttle:20,1');
                Route::put('{party}/summary-consent', [PartyRoomController::class, 'consent'])->middleware('throttle:20,1');
                Route::post('{party}/summary', [PartyRoomController::class, 'summary'])->middleware('throttle:5,1');
                Route::post('{party}/review/{mate:id}', [PartyRoomController::class, 'review'])->whereNumber('mate')->withoutScopedBindings()->middleware('throttle:30,1');
                Route::get('/', [PartyController::class, 'index']);
                Route::post('/', [PartyController::class, 'store'])->middleware('throttle:10,10');
                Route::get('match', [TeammateController::class, 'index']);
                Route::post('match/ai', [AiToolsController::class, 'teammates'])->middleware('throttle:10,1');
                Route::put('match/profile', [TeammateController::class, 'update'])->middleware('throttle:20,1');
                Route::post('match/looking', [TeammateController::class, 'looking'])->middleware('throttle:20,1');
                Route::post('{party}/invite', [TeammateController::class, 'invite'])->middleware('throttle:30,1');
                Route::get('{party}', [PartyController::class, 'show']);
                Route::post('{party}/join', [PartyController::class, 'join'])->middleware('throttle:20,1');
                Route::post('{party}/time', [PartyController::class, 'voteTime'])->middleware('throttle:30,1');
                Route::post('{party}/time/{slot}', [PartyController::class, 'pickTime'])->whereNumber('slot')->middleware('throttle:10,1');
                Route::delete('{party}/join', [PartyController::class, 'leave']);
                Route::post('{party}/bump', [PartyController::class, 'bump'])->middleware('throttle:10,1');
                Route::post('{party}/invite-link', [InviteLinkController::class, 'party'])->middleware('throttle:20,1');
                Route::delete('{party}', [PartyController::class, 'close']);
            });
            Route::post('pp/{code}', [PartyRoomController::class, 'enter'])->where('code', '[a-z0-9]{10}')->middleware(['module:party', 'throttle:20,1']);
            Route::put('settings/game-accounts', [PartyHubController::class, 'accountSave'])->middleware(['module:party', 'throttle:30,1']);
            Route::delete('settings/game-accounts/{platform}', [PartyHubController::class, 'accountDelete'])->where('platform', '[a-z0-9]+')->middleware('module:party');
            Route::get('u/{user:username}/player-card', [PartyHubController::class, 'playerCard']);

            Route::prefix('characters')->middleware('module:servers')->whereNumber('character')->group(function () {
                Route::get('create', [CharacterController::class, 'create']);
                Route::post('/', [CharacterController::class, 'store'])->middleware('throttle:10,1');
                Route::get('{character}', [CharacterController::class, 'show']);
                Route::get('{character}/edit', [CharacterController::class, 'edit']);
                Route::post('{character}', [CharacterController::class, 'update'])->middleware('throttle:20,1');
                Route::delete('{character}', [CharacterController::class, 'destroy']);
                Route::post('{character}/photos', [CharacterController::class, 'addPhoto'])->middleware('throttle:20,1');
                Route::delete('{character}/photos/{index}', [CharacterController::class, 'removePhoto'])->whereNumber('index');
            });

            Route::middleware('module:families')->group(function () {
                Route::get('families', [Families\FamilyController::class, 'index']);
                Route::get('families/create', [Families\FamilyController::class, 'create']);
                Route::post('families', [Families\FamilyController::class, 'store'])->middleware('throttle:5,10');

                Route::prefix('f/{family}')->scopeBindings()->group(function () {
                    // Сторінки сім’ї — props ті самі, що бачить сайт (права FamilyGate, гроші в копійках).
                    Route::get('/', [Families\FamilyController::class, 'show']);
                    Route::post('apply', [Families\FamilyController::class, 'apply'])->middleware('throttle:10,10');
                    // Вітальний шлях: посилання-запрошення й текст оголошення.
                    Route::post('invite-link', [InviteLinkController::class, 'family'])->middleware('throttle:20,1');
                    Route::get('chat', [Families\FamilyController::class, 'chat']);
                    // Союзи й війни (лише сім’ї одного сервера) та історія сім’ї.
                    Route::get('relations', [Families\FamilyRelationController::class, 'index']);
                    Route::post('relations', [Families\FamilyRelationController::class, 'propose'])->middleware('throttle:10,1');
                    Route::post('relations/{relation}/respond', [Families\FamilyRelationController::class, 'respond'])->whereNumber('relation')->withoutScopedBindings();
                    Route::post('relations/{relation}/end', [Families\FamilyRelationController::class, 'end'])->whereNumber('relation')->withoutScopedBindings();
                    Route::get('history', [Families\FamilyRelationController::class, 'history']);
                    Route::get('tasks', [Families\FamilyTaskController::class, 'index']);
                    Route::post('tasks', [Families\FamilyTaskController::class, 'store'])->middleware('throttle:30,1');
                    Route::put('tasks/{task}', [Families\FamilyTaskController::class, 'update'])->whereNumber('task')->withoutScopedBindings();
                    Route::delete('tasks/{task}', [Families\FamilyTaskController::class, 'destroy'])->whereNumber('task')->withoutScopedBindings();
                    Route::post('tasks/{task}/{action}', [Families\FamilyTaskController::class, 'act'])->whereNumber('task')->whereIn('action', ['take', 'drop', 'done', 'reopen'])->withoutScopedBindings()->middleware('throttle:60,1');
                    Route::get('promotions', [Families\FamilyPromotionController::class, 'index']);
                    Route::put('promotions/rules/{rank}', [Families\FamilyPromotionController::class, 'rule'])->whereNumber('rank');
                    Route::post('promotions/exam', [Families\FamilyPromotionController::class, 'start'])->middleware('throttle:20,1');
                    Route::put('promotions/exam', [Families\FamilyPromotionController::class, 'finish'])->middleware('throttle:20,1');
                    Route::post('promotions/{member}', [Families\FamilyPromotionController::class, 'decide'])->whereNumber('member')->withoutScopedBindings()->middleware('throttle:60,1');
                    Route::get('charter', [Families\FamilyCharterController::class, 'show']);
                    // ШІ-помічник сім’ї: чернетки статуту, рангів і звіту.
                    Route::post('ai/charter', [Families\FamilyAiController::class, 'charter'])->middleware('throttle:10,1');
                    Route::post('ai/ranks', [Families\FamilyAiController::class, 'ranks'])->middleware('throttle:10,1');
                    Route::post('ai/report', [Families\FamilyAiController::class, 'report'])->middleware('throttle:20,1');
                    Route::put('settings/charter', [Families\FamilyCharterController::class, 'update']);
                    Route::get('settings/backup', [Families\FamilyBackupController::class, 'download'])->middleware('throttle:5,10');
                    Route::post('settings/backup', [Families\FamilyBackupController::class, 'restore'])->middleware('throttle:5,10');
                    Route::post('settings/template', [Families\FamilyTemplateController::class, 'apply'])->middleware('throttle:10,10');
                    Route::post('settings/template/share', [Families\FamilyTemplateController::class, 'share'])->middleware('throttle:10,1');
                    Route::post('settings/charter/versions/{version}/restore', [Families\FamilyCharterController::class, 'restore'])->whereNumber('version')->withoutScopedBindings()->middleware('throttle:10,1');
                    Route::get('wiki', [Families\FamilyCharterController::class, 'wiki']);
                    Route::get('wiki/{slug}', [Families\FamilyCharterController::class, 'wiki'])->where('slug', '[a-z0-9-]{1,80}');
                    Route::post('wiki', [Families\FamilyCharterController::class, 'saveWiki'])->middleware('throttle:30,1');
                    Route::delete('wiki/{slug}', [Families\FamilyCharterController::class, 'deleteWiki'])->where('slug', '[a-z0-9-]{1,80}');
                    Route::get('reports', [Families\FamilyReportController::class, 'index']);
                    Route::post('reports', [Families\FamilyReportController::class, 'store'])->middleware(['throttle:30,1', 'once']);
                    Route::post('reports/templates', [Families\FamilyReportController::class, 'saveTemplate'])->middleware('throttle:20,1');
                    Route::delete('reports/templates/{index}', [Families\FamilyReportController::class, 'deleteTemplate'])->whereNumber('index');
                    Route::post('reports/drafts', [Families\FamilyReportDraftController::class, 'store'])->middleware('throttle:20,1');
                    Route::post('reports/drafts/{draft}', [Families\FamilyReportDraftController::class, 'update'])->whereNumber('draft')->middleware('throttle:30,1');
                    Route::delete('reports/drafts/{draft}', [Families\FamilyReportDraftController::class, 'destroy'])->whereNumber('draft');
                    Route::get('reports/drafts/{draft}/shots/{shot}', [Families\FamilyReportDraftController::class, 'shot'])->whereNumber(['draft', 'shot']);
                    Route::delete('reports/drafts/{draft}/shots/{shot}', [Families\FamilyReportDraftController::class, 'destroyShot'])->whereNumber(['draft', 'shot']);
                    Route::get('queue', [Families\FamilyReportController::class, 'queue']);
                    Route::post('reports/{report}/review', [Families\FamilyReportController::class, 'review'])->whereNumber('report');
                    Route::get('proofs/{proof}', [Families\FamilyReportController::class, 'proof'])->whereNumber('proof');
                    Route::get('bank', [Families\FamilyBankController::class, 'index']);
                    Route::get('bank/export', [Families\FamilyBankController::class, 'export'])->middleware('throttle:10,1');
                    Route::post('bank/cashouts', [Families\FamilyBankController::class, 'requestCashout'])->middleware('throttle:10,1');
                    Route::post('bank/deposits', [Families\FamilyBankController::class, 'openDeposit'])->middleware('throttle:10,1');
                    Route::post('bank/manual', [Families\FamilyBankController::class, 'manual'])->middleware('throttle:30,1');
                    Route::get('warehouse', [Families\FamilyWarehouseController::class, 'index'])->middleware('family.section:warehouse');
                    Route::get('warehouse/logs/{log}/proof', [Families\FamilyWarehouseController::class, 'proof'])->middleware('family.section:warehouse')->whereNumber('log');
                    Route::get('members', [Families\FamilyMemberController::class, 'index']);
                    Route::get('discipline', [Families\FamilyDisciplineController::class, 'index']);
                    Route::post('discipline', [Families\FamilyDisciplineController::class, 'store'])->middleware('throttle:30,1');
                    Route::get('events', [Families\FamilyEventController::class, 'index'])->middleware('family.section:events');
                    Route::put('settings/onboarding', [Families\FamilyOnboardingController::class, 'update']);
                    Route::post('onboarding/{step}', [Families\FamilyOnboardingController::class, 'tick'])->where('step', '[a-z0-9]{1,12}')->middleware('throttle:60,1');
                    Route::get('shifts', [Families\FamilyShiftController::class, 'index'])->middleware('family.section:shifts');
                    Route::post('shifts', [Families\FamilyShiftController::class, 'store'])->middleware('family.section:shifts')->middleware('throttle:30,1');
                    Route::post('shifts/{shift}/assign', [Families\FamilyShiftController::class, 'assign'])->middleware('family.section:shifts')->whereNumber('shift');
                    Route::post('shifts/{shift}/claim', [Families\FamilyShiftController::class, 'claim'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:30,1');
                    Route::post('shifts/{shift}/check-in', [Families\FamilyShiftController::class, 'checkIn'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:30,1');
                    Route::post('shifts/{shift}/check-out', [Families\FamilyShiftController::class, 'checkOut'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:30,1');
                    Route::post('shifts/{shift}/release', [Families\FamilyShiftController::class, 'release'])->middleware('family.section:shifts')->whereNumber('shift');
                    Route::post('shifts/{shift}/join', [Families\FamilyShiftController::class, 'join'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:30,1');
                    Route::post('shifts/{shift}/partners/{partner}', [Families\FamilyShiftController::class, 'partner'])->middleware('family.section:shifts')->whereNumber(['shift', 'partner']);
                    Route::post('shifts/{shift}/leave', [Families\FamilyShiftController::class, 'leave'])->middleware('family.section:shifts')->whereNumber('shift');
                    Route::post('shifts/{shift}/swap', [Families\FamilyShiftController::class, 'swap'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:20,1');
                    Route::post('shifts/{shift}/swap/offer', [Families\FamilyShiftController::class, 'swapOffer'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:20,1');
                    Route::post('shifts/{shift}/swap/decide', [Families\FamilyShiftController::class, 'swapDecide'])->middleware('family.section:shifts')->whereNumber('shift');
                    Route::delete('shifts/{shift}/swap', [Families\FamilyShiftController::class, 'swapCancel'])->middleware('family.section:shifts')->whereNumber('shift');
                    Route::delete('shifts/{shift}', [Families\FamilyShiftController::class, 'destroy'])->middleware('family.section:shifts')->whereNumber('shift');
                    Route::get('rating', [Families\FamilyEventController::class, 'rating'])->middleware('family.section:rating');
                    Route::get('rating/seasons/{number}.png', [Families\FamilyEventController::class, 'seasonImage'])->whereNumber('number')->middleware('family.section:rating');
                    Route::get('assets', [Families\FamilyAssetController::class, 'index']);
                    Route::post('assets', [Families\FamilyAssetController::class, 'store'])->middleware('throttle:30,1');
                    Route::patch('assets/{asset}', [Families\FamilyAssetController::class, 'update'])->whereNumber('asset')->withoutScopedBindings();
                    Route::post('assets/{asset}/take', [Families\FamilyAssetController::class, 'take'])->whereNumber('asset')->withoutScopedBindings()->middleware('throttle:30,1');
                    Route::post('assets/{asset}/return', [Families\FamilyAssetController::class, 'release'])->whereNumber('asset')->withoutScopedBindings()->middleware('throttle:30,1');
                    Route::delete('assets/{asset}', [Families\FamilyAssetController::class, 'destroy'])->whereNumber('asset')->withoutScopedBindings();
                    Route::get('rally', [Families\FamilyRallyController::class, 'show']);
                    Route::post('rally', [Families\FamilyRallyController::class, 'store'])->middleware('throttle:10,1');
                    Route::post('rally/{rally}/reply', [Families\FamilyRallyController::class, 'reply'])->whereNumber('rally')->withoutScopedBindings()->middleware('throttle:30,1');
                    Route::post('rally/{rally}/close', [Families\FamilyRallyController::class, 'close'])->whereNumber('rally')->withoutScopedBindings();
                    Route::get('map', [Families\FamilyMapController::class, 'index']);
                    Route::post('map', [Families\FamilyMapController::class, 'store'])->middleware('throttle:10,1');
                    Route::get('map/{map}/image', [Families\FamilyMapController::class, 'image'])->whereNumber('map')->withoutScopedBindings();
                    Route::post('map/{map}', [Families\FamilyMapController::class, 'update'])->whereNumber('map')->withoutScopedBindings()->middleware('throttle:20,1');
                    Route::delete('map/{map}', [Families\FamilyMapController::class, 'destroy'])->whereNumber('map')->withoutScopedBindings();
                    Route::post('map/{map}/marks', [Families\FamilyMapController::class, 'addMark'])->whereNumber('map')->withoutScopedBindings()->middleware('throttle:40,1');
                    Route::patch('map/marks/{mark}', [Families\FamilyMapController::class, 'updateMark'])->whereNumber('mark')->withoutScopedBindings()->middleware('throttle:60,1');
                    Route::delete('map/marks/{mark}', [Families\FamilyMapController::class, 'removeMark'])->whereNumber('mark')->withoutScopedBindings();
                    Route::post('map/marks/{mark}/restore', [Families\FamilyMapController::class, 'restoreMark'])->whereNumber('mark')->withoutScopedBindings();
                    Route::post('map/marks/{mark}/event', [Families\FamilyMapController::class, 'pin'])->whereNumber('mark')->withoutScopedBindings()->middleware('throttle:30,1');
                    Route::post('map/marks/{mark}/chat', [Families\FamilyMapController::class, 'chat'])->whereNumber('mark')->withoutScopedBindings()->middleware('throttle:10,1');
                    Route::get('polls', [Families\FamilyPollController::class, 'index']);
                    Route::post('polls', [Families\FamilyPollController::class, 'store'])->middleware('throttle:10,1');
                    Route::post('polls/{poll}/vote', [Families\FamilyPollController::class, 'vote'])->whereNumber('poll')->withoutScopedBindings()->middleware('throttle:30,1');
                    Route::post('polls/{poll}/close', [Families\FamilyPollController::class, 'close'])->whereNumber('poll')->withoutScopedBindings();
                    Route::get('audit', [Families\FamilyAuditController::class, 'index']);
                    Route::get('settings', [Families\FamilySettingsController::class, 'index']);
                    Route::put('settings', [Families\FamilySettingsController::class, 'update']);
                    Route::delete('/', [Families\FamilySettingsController::class, 'destroy'])->middleware('leader.2fa');

                    Route::delete('apply', [Families\FamilyController::class, 'withdraw']);
                    Route::post('leave', [Families\FamilyController::class, 'leave']);
                    Route::post('reports/bulk', [Families\FamilyReportController::class, 'bulk']);

                    Route::whereNumber(['cashout', 'deposit', 'item', 'member', 'punishment', 'event'])->group(function () {
                        Route::post('bank/cashouts/{cashout}/pay', [Families\FamilyBankController::class, 'payCashout']);
                        Route::post('bank/cashouts/{cashout}/cancel', [Families\FamilyBankController::class, 'cancelCashout']);
                        Route::get('bank/cashouts/{cashout}/proof', [Families\FamilyBankController::class, 'cashoutProof']);
                        Route::post('bank/deposits/{deposit}/close', [Families\FamilyBankController::class, 'closeDeposit']);

                        Route::post('warehouse/move', [Families\FamilyWarehouseController::class, 'move'])->middleware('family.section:warehouse')->middleware('throttle:60,1');
                        Route::post('warehouse/items', [Families\FamilyWarehouseController::class, 'storeItem'])->middleware('family.section:warehouse');
                        Route::patch('warehouse/items/{item}', [Families\FamilyWarehouseController::class, 'updateItem'])->middleware('family.section:warehouse');

                        Route::put('ranks', [Families\FamilyMemberController::class, 'ranks']);
                        Route::post('members/{member}/accept', [Families\FamilyMemberController::class, 'accept']);
                        Route::post('members/{member}/decline', [Families\FamilyMemberController::class, 'decline']);
                        Route::put('decline-replies', [Families\FamilyMemberController::class, 'declineReplies']);
                        Route::patch('members/{member}', [Families\FamilyMemberController::class, 'update']);
                        Route::post('members/{member}/kick', [Families\FamilyMemberController::class, 'kick']);
                        Route::post('members/{member}/transfer', [Families\FamilyMemberController::class, 'transfer'])->middleware('leader.2fa');
                        Route::post('members/{member}/mentor', [Families\FamilyMemberController::class, 'mentor']);
                        Route::post('members/{member}/probation', [Families\FamilyMemberController::class, 'probation'])->middleware('throttle:30,1');

                        Route::post('discipline/{punishment}/revoke', [Families\FamilyDisciplineController::class, 'revoke']);

                        Route::post('events', [Families\FamilyEventController::class, 'store'])->middleware('family.section:events')->middleware('throttle:20,1');
                        Route::post('events/{event}/rsvp', [Families\FamilyEventController::class, 'rsvp'])->middleware('family.section:events');
                        Route::post('events/{event}/checkin', [Families\FamilyEventController::class, 'checkIn'])->middleware(['family.section:events', 'throttle:10,1'])->whereNumber('event');
                        Route::post('events/{event}/close', [Families\FamilyEventController::class, 'close'])->middleware('family.section:events');
                    });

                    Route::post('settings/profile', [Families\FamilySettingsController::class, 'profile']);
                    Route::put('settings/server', [Families\FamilySettingsController::class, 'server'])->middleware('throttle:10,1');
                    Route::put('settings/webhooks', [Families\FamilySettingsController::class, 'webhooks']);
                    Route::post('settings/digest', [Families\FamilySettingsController::class, 'digest'])->middleware('throttle:3,10');
                });
            });
        });
    });
});
