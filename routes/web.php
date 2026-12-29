<?php

use App\Http\Controllers\AbsenceController;
use App\Http\Controllers\AccessRecoveryController;
use App\Http\Controllers\AccountSwitchController;
use App\Http\Controllers\Admin;
use App\Http\Controllers\AiController;
use App\Http\Controllers\AirAlertController;
use App\Http\Controllers\AiToolsController;
use App\Http\Controllers\AnimeImportController;
use App\Http\Controllers\AppDownloadController;
use App\Http\Controllers\AppLinksController;
use App\Http\Controllers\ArticleController;
use App\Http\Controllers\Auth\AppLoginController;
use App\Http\Controllers\Auth\SocialAuthController;
use App\Http\Controllers\AuthorSubscriptionController;
use App\Http\Controllers\AvatarCharacterController;
use App\Http\Controllers\BillingController;
use App\Http\Controllers\BioLinksController;
use App\Http\Controllers\Bots;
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
use App\Http\Controllers\CommunityGuestController;
use App\Http\Controllers\CommunityHubController;
use App\Http\Controllers\CommunityMeetupController;
use App\Http\Controllers\CommunityMemberController;
use App\Http\Controllers\CommunityQuizController;
use App\Http\Controllers\CommunityStickerController;
use App\Http\Controllers\CommunityWidgetController;
use App\Http\Controllers\CosmeticsShopController;
use App\Http\Controllers\CreatorController;
use App\Http\Controllers\DayCardController;
use App\Http\Controllers\DeputyController;
use App\Http\Controllers\DesktopWidgetController;
use App\Http\Controllers\Developer;
use App\Http\Controllers\DiscussionController;
use App\Http\Controllers\EmbedWidgetController;
use App\Http\Controllers\EpisodeTalkController;
use App\Http\Controllers\EveningController;
use App\Http\Controllers\EventController;
use App\Http\Controllers\Families;
use App\Http\Controllers\FeedbackController;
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
use App\Http\Controllers\GameWallpaperController;
use App\Http\Controllers\GcGiftController;
use App\Http\Controllers\GifController;
use App\Http\Controllers\GooglePlayRtdnController;
use App\Http\Controllers\GroupStickerController;
use App\Http\Controllers\GuestBanController;
use App\Http\Controllers\GuildRaidController;
use App\Http\Controllers\HallOfFameController;
use App\Http\Controllers\HelpController;
use App\Http\Controllers\HubController;
use App\Http\Controllers\HumanCheckController;
use App\Http\Controllers\IdeaController;
use App\Http\Controllers\InviteLinkController;
use App\Http\Controllers\LeaderController;
use App\Http\Controllers\LegalController;
use App\Http\Controllers\LevelController;
use App\Http\Controllers\ListenPartyController;
use App\Http\Controllers\ListenRoomController;
use App\Http\Controllers\LiveCastController;
use App\Http\Controllers\LiveCastExtrasController;
use App\Http\Controllers\LiveCastIntegrationController;
use App\Http\Controllers\LiveCommentController;
use App\Http\Controllers\LiveNowController;
use App\Http\Controllers\LiveShowController;
use App\Http\Controllers\LobbyNowController;
use App\Http\Controllers\LocaleController;
use App\Http\Controllers\LoginRewardController;
use App\Http\Controllers\Mail\UnsubscribeController;
use App\Http\Controllers\MessageBatchController;
use App\Http\Controllers\MessageController;
use App\Http\Controllers\MessageReminderController;
use App\Http\Controllers\MessageRequestController;
use App\Http\Controllers\MessengerController;
use App\Http\Controllers\MomentController;
use App\Http\Controllers\MonobankWebhookController;
use App\Http\Controllers\MovieNightController;
use App\Http\Controllers\MusicConnectController;
use App\Http\Controllers\MusicController;
use App\Http\Controllers\MusicHubController;
use App\Http\Controllers\MyGameNewsController;
use App\Http\Controllers\NewcomerController;
use App\Http\Controllers\NicknameController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\NowPlayingController;
use App\Http\Controllers\OAuth;
use App\Http\Controllers\OgImageController;
use App\Http\Controllers\PartyController;
use App\Http\Controllers\PartyHubController;
use App\Http\Controllers\PartyRoomController;
use App\Http\Controllers\PcController;
use App\Http\Controllers\PeopleController;
use App\Http\Controllers\PhoneController;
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
use App\Http\Controllers\ProfileSocialController;
use App\Http\Controllers\PromoController;
use App\Http\Controllers\ProtectController;
use App\Http\Controllers\PublicDirectoryController;
use App\Http\Controllers\PublicPageController;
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
use App\Http\Controllers\ServerAppController;
use App\Http\Controllers\ServerCommunityController;
use App\Http\Controllers\ServerController;
use App\Http\Controllers\ServerFamiliesController;
use App\Http\Controllers\ServerOwnerController;
use App\Http\Controllers\ServerPartnershipController;
use App\Http\Controllers\ServerScheduleController;
use App\Http\Controllers\ServerSlotController;
use App\Http\Controllers\ServerStatusController;
use App\Http\Controllers\Settings\BadgeOrderController;
use App\Http\Controllers\Settings\NotifySoundController;
use App\Http\Controllers\Settings\SecurityCenterController;
use App\Http\Controllers\SetupController;
use App\Http\Controllers\SiteEventController;
use App\Http\Controllers\SitemapController;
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
use App\Http\Controllers\UndoController;
use App\Http\Controllers\UploadController;
use App\Http\Controllers\VoiceController;
use App\Http\Controllers\VoiceGuestController;
use App\Http\Controllers\VoiceLiveController;
use App\Http\Controllers\WaitingController;
use App\Http\Controllers\WatchPartyController;
use App\Http\Controllers\WebPushController;
use App\Http\Controllers\WelcomeController;
use App\Http\Controllers\WrappedController;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\OpenFamilySectionInCard;
use App\Http\Middleware\ProtectAuthForms;
use App\Http\Middleware\SetLocale;
use App\Http\Middleware\TrackUserActivity;
use App\Http\Middleware\ViewAsUser;
use App\Models\PlaylistShare;
use App\Models\User;
use App\Models\VoiceRoom;
use App\Services\Account\Trash;
use App\Services\Bots\BotTemplates;
use App\Services\Chat\GroupStickers;
use App\Services\Moments\MomentFiles;
use App\Services\Servers\ServerOAuth;
use App\Services\Voice\RoomLive;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;
use Illuminate\View\Middleware\ShareErrorsFromSession;
use Inertia\Inertia;

// Мова інтерфейсу: ручний вибір і словник сайту.
Route::post('locale', [LocaleController::class, 'update'])->middleware('throttle:30,1')->name('locale.update');
Route::get('i18n/{locale}.js', [LocaleController::class, 'script'])->where('locale', '[A-Za-z]{2,3}(-[A-Za-z0-9]{2,4}){0,2}')->name('locale.script');

Route::get('/', WelcomeController::class)->name('home');
// Розробникам (публічно): документація, OAuth 2.1 токени й метадані RFC 8414.
Route::get('developers', [Developer\DeveloperPortalController::class, 'index'])->name('developers.index');
// Набір для сайтів: картка профілю, «Поділитися», віджети, дзвіночок (див. resources/embed/embed.js).
// GameCon Overlay SDK: скрипт, прозорий оверлей для CEF/iframe, QR для входу в гру за кодом.
Route::get('sdk/v1/gamecon-sdk.js', [Developer\SdkAssetsController::class, 'script'])->name('sdk.script');
Route::get('embed/overlay', [Developer\SdkAssetsController::class, 'overlay'])->name('sdk.overlay');
// Застосунок для Windows (№261): оверлей тривог у вікні «завжди згори». Без входу — порожній
// (перечитується раз на хвилину, поки людина не увійде в головному вікні).
Route::get('desktop/overlay', [AirAlertController::class, 'desktopOverlay'])->middleware('throttle:60,1')->name('desktop.overlay');
// Міні-вікна (віджети) застосунку для Windows — поза auth: гостю порожній віджет, а не редірект на вхід.
Route::get('desktop/widget/{kind}', [DesktopWidgetController::class, 'show'])->whereIn('kind', array_keys(DesktopWidgetController::KINDS))->middleware('throttle:60,1')->name('desktop.widget');
Route::get('embed/launcher', [Developer\SdkAssetsController::class, 'launcher'])->name('sdk.launcher');
Route::get('embed/widget', [Developer\SdkAssetsController::class, 'widget'])->name('sdk.widget');
// Віджет цілей ефіру для студії (OBS / ПК-студія): відкривається без входу, як браузерне джерело.
Route::get('media-kit/{username}', [StreamerMediaController::class, 'showMediaKit'])->where('username', '[A-Za-z0-9_.]{3,32}')->middleware('throttle:60,1')->name('media-kit.show');
Route::get('embed/livecast/{livecast}/goals', [LiveCastExtrasController::class, 'goalsWidget'])->whereNumber('livecast')->name('livecast.goals-widget');
Route::get('embed/livecast/{livecast}/goals.json', [LiveCastExtrasController::class, 'goalsData'])->whereNumber('livecast')->middleware('throttle:30,1')->name('livecast.goals-data');
Route::get('embed/livecast/{livecast}/chat', [LiveCastExtrasController::class, 'chatWidget'])->whereNumber('livecast')->name('livecast.chat-widget');
Route::get('embed/livecast/{livecast}/chat.json', [LiveCastExtrasController::class, 'chatData'])->whereNumber('livecast')->middleware('throttle:60,1')->name('livecast.chat-data');
Route::get('embed/livecast/{livecast}/subscribers', [LiveCastExtrasController::class, 'subscribersWidget'])->whereNumber('livecast')->name('livecast.subscribers-widget');
Route::get('embed/livecast/{livecast}/subscribers.json', [LiveCastExtrasController::class, 'subscribersData'])->whereNumber('livecast')->middleware('throttle:30,1')->name('livecast.subscribers-data');
Route::get('embed/livecast/{livecast}/moment', [LiveCastExtrasController::class, 'momentWidget'])->whereNumber('livecast')->name('livecast.moment-widget');
Route::get('link/qr.svg', [Developer\SdkAssetsController::class, 'qr'])->middleware('throttle:60,1')->name('oauth.link.qr');
// Віджети на чужих сайтах: без cookie й сеансу — людина лише читає той сайт, а відповідь можна кешувати.
Route::withoutMiddleware([EncryptCookies::class, AddQueuedCookiesToResponse::class, StartSession::class, ShareErrorsFromSession::class, PreventRequestForgery::class, SetLocale::class, TrackUserActivity::class, ViewAsUser::class, HandleInertiaRequests::class])->group(function () {
    Route::get('embed.js', [Developer\EmbedKitController::class, 'script'])->name('embed.script');
    Route::get('widget/u/{user:username}', [EmbedWidgetController::class, 'user'])->middleware('throttle:120,1')->name('widget.user');
    Route::get('widget/u/{user:username}/card.js', [EmbedWidgetController::class, 'userScript'])->name('widget.user.script');
    Route::get('widget/s/{server:slug}', [EmbedWidgetController::class, 'server'])->middleware('throttle:120,1')->name('widget.server');
    Route::get('widget/s/{server:slug}/card.js', [EmbedWidgetController::class, 'serverScript'])->name('widget.server.script');
    Route::get('widget/s/{server:slug}/data', [EmbedWidgetController::class, 'serverData'])->middleware('throttle:240,1')->name('widget.server.data');
    Route::get('widget/s/{server:slug}/widget.js', [EmbedWidgetController::class, 'serverWidget'])->name('widget.server.widget');
    Route::get('widget/s/{server:slug}/preview', [EmbedWidgetController::class, 'serverPreview'])->middleware('throttle:60,1')->name('widget.server.preview');
    Route::middleware('module:communities')->group(function () {
        Route::get('widget/{community}', [CommunityWidgetController::class, 'show'])->name('communities.widget');
        Route::get('widget/{community}/card.js', [CommunityWidgetController::class, 'script'])->name('communities.widget.script');
    });
});
Route::get('share', [Developer\EmbedKitController::class, 'share'])->middleware('auth')->name('share.intent');
// Розробникам → плагіни «Увійти через GameCon» для CMS і форумів.
Route::get('developers/sdk', [Developer\SdkPageController::class, 'index'])->name('developers.sdk');
// Як робити моди до наших ігор (T152).
Route::get('developers/mods', [Developer\ModsPageController::class, 'index'])->name('developers.mods');
// Документація ботів для власного коду (свій сервер чи VDS).
Route::get('developers/bots', [Developer\DeveloperBotController::class, 'docs'])->name('developers.bots');
// Каталог ботів — відкритий і для гостей (кнопка «Додати» веде на вхід).
Route::get('bots', [Bots\BotController::class, 'catalog'])->middleware('throttle:120,1')->name('bots.catalog');
Route::get('developers/bots/templates/{key}.zip', [Developer\DeveloperBotController::class, 'template'])->whereIn('key', array_keys(BotTemplates::CODE))->middleware('throttle:30,1')->name('developers.bots.template');
Route::get('developers/pro', [Developer\DeveloperPortalController::class, 'pro'])->name('developers.pro');
// GC ID Protect Certification: опис, сертифікати центру, стан сертифіката за номером (публічно).
Route::get('gcid-protect', [ProtectController::class, 'index'])->name('gcid-protect');
Route::get('gcid-protect/{file}', [ProtectController::class, 'file'])->whereIn('file', ['root.crt', 'issuing.crt', 'chain.pem', 'gamecon.crt'])->middleware('throttle:60,1')->name('gcid-protect.file');
Route::get('gcid-protect/status/{serial}', [ProtectController::class, 'status'])->where('serial', '[0-9A-Fa-f]{1,32}')->middleware('throttle:120,1')->name('gcid-protect.status');
Route::get('developers/ideas', [Developer\DeveloperPortalController::class, 'ideas'])->name('developers.ideas');
Route::get('developers/plugins', [Developer\CmsPluginsController::class, 'index'])->name('developers.plugins');
Route::get('developers/plugins/{plugin}', [Developer\CmsPluginsController::class, 'show'])->where('plugin', '[a-z]+')->name('developers.plugins.show');
Route::get('developers/plugins/{plugin}/install.sh', [Developer\CmsPluginsController::class, 'install'])->where('plugin', '[a-z]+')->middleware(['signed', 'throttle:30,1'])->name('developers.plugins.install');
Route::get('developers/plugins/{plugin}/cli', [Developer\CmsPluginsController::class, 'cli'])->where('plugin', '[a-z]+')->middleware(['signed', 'throttle:30,1'])->name('developers.plugins.cli');
Route::get('developers/plugins/{plugin}/download', [Developer\CmsPluginsController::class, 'download'])->where('plugin', '[a-z]+')->middleware(['auth', 'throttle:30,1'])->name('developers.plugins.download');
Route::post('oauth/token', [Developer\OAuthController::class, 'token'])->middleware('throttle:60,1')->name('oauth.token');
Route::post('oauth/device', [Developer\OAuthController::class, 'device'])->middleware('throttle:30,1')->name('oauth.device');
Route::post('oauth/revoke', [Developer\OAuthController::class, 'revoke'])->middleware('throttle:60,1')->name('oauth.revoke');
Route::get('.well-known/oauth-authorization-server', [Developer\OAuthController::class, 'metadata'])->name('oauth.metadata');

// Вебхук еквайрингу monobank (без входу й CSRF; підпис X-Sign перевіряє контролер).
Route::post('billing/monobank/webhook', MonobankWebhookController::class)->middleware('throttle:120,1')->name('billing.monobank.webhook');
Route::post('billing/google-play/rtdn', GooglePlayRtdnController::class)->middleware('throttle:240,1')->name('billing.google-play.rtdn');

// Юридичні документи й тарифи — відкриті без входу (їх читають гості й платіжні сервіси). Мова: ?lang=en|uk|de|…
Route::get('terms', [LegalController::class, 'terms'])->name('legal.terms');
Route::get('privacy', [LegalController::class, 'privacy'])->name('legal.privacy');
Route::get('refund-policy', [LegalController::class, 'refund'])->name('legal.refund');
Route::get('pricing', [LegalController::class, 'pricing'])->name('legal.pricing');
// Журнал змін (№285) — відкритий усім.
Route::get('changelog', [ChangelogController::class, 'index'])->name('changelog');
Route::get('changelog/entries', [ChangelogController::class, 'entries'])->middleware('throttle:60,1')->name('changelog.entries');
// Коротка адреса сторінки застосунку: зручно назвати вголос чи дати другові.
Route::redirect('download', '/app');
Route::get('sitemap.xml', SitemapController::class)->middleware('throttle:30,1')->name('sitemap');
Route::get('sitemaps/{part}.xml', [SitemapController::class, 'part'])->where('part', '[a-z]+(-[0-9]+)?')->middleware('throttle:60,1')->name('sitemap.part');
Route::get('contacts', [LegalController::class, 'contacts'])->name('legal.contacts');

// Сторінка статусу й картки для прев’ю посилань — відкриті без входу.
Route::get('status', StatusPageController::class)->middleware('throttle:60,1')->name('status.page');
Route::get('transparency', TransparencyController::class)->middleware('throttle:60,1')->name('transparency');
Route::get('app', AppDownloadController::class)->name('app.download');
// Турнір за посиланням без реєстрації й віджет сітки для чужих сайтів.
Route::get('t/{tournament}', [TournamentController::class, 'guest'])->whereNumber('tournament')->middleware(['module:servers', 'throttle:60,1'])->name('tournaments.public');
// Звіт статистики кіберкоманди за підписаним посиланням (сайт і застосунок відкривають у браузері).
Route::get('clans/{clan}/team-stats/report', [ClanTeamStatsController::class, 'report'])->middleware(['signed', 'throttle:20,1'])->name('clans.team-stats.report');
Route::get('clans/{clan}/team-stats/csv', [ClanTeamStatsController::class, 'csv'])->middleware(['signed', 'throttle:20,1'])->name('clans.team-stats.csv');
Route::get('t/{tournament}/embed', [TournamentController::class, 'embed'])->whereNumber('tournament')->middleware(['module:servers', 'throttle:120,1'])->name('tournaments.embed');
Route::get('servers/{server}/card', [ServerStatusController::class, 'embed'])->middleware(['module:servers', 'throttle:120,1'])->name('servers.card');
Route::get('og/u/{username}.png', [OgImageController::class, 'profile'])->where('username', '[A-Za-z0-9_.]{3,32}')->middleware('throttle:120,1')->name('og.profile');
Route::get('og/c/{slug}.png', [OgImageController::class, 'community'])->where('slug', '[A-Za-z0-9_-]{2,64}')->middleware('throttle:120,1')->name('og.community');
Route::get('account-deletion', [LegalController::class, 'accountDeletion'])->name('legal.account-deletion');
Route::get('child-safety', [LegalController::class, 'childSafety'])->name('legal.child-safety');

// Довідка для новачків — відкрита без входу (тексти: App\Support\Help\HelpCatalog).
Route::prefix('help')->name('help.')->controller(HelpController::class)->where(['category' => '[a-z0-9-]+', 'article' => '[a-z0-9-]+'])->group(function () {
    Route::get('/', 'index')->name('index');
    Route::get('{category}', 'category')->name('category');
    Route::get('{category}/{article}', 'article')->name('article');
    Route::post('{category}/{article}/vote', 'vote')->middleware('throttle:20,1')->name('vote');
});
// Помічник по сайту: гостям — пошук у довідці, тим, хто увійшов, — відповідь ШІ за статтями.
Route::post('help-assistant', [AiToolsController::class, 'assistant'])->middleware('throttle:20,1')->name('help.assistant');

Route::redirect('dashboard', '/feed')->name('dashboard');

// Особисте посилання-запрошення: запам’ятовуємо запрошувача й ведемо на реєстрацію.
Route::get('party/{party}/card.png', [PartyRoomController::class, 'card'])->whereNumber('party')->middleware('throttle:60,1')->name('party.card');
Route::get('r/{code}', [ReferralController::class, 'visit'])->where('code', '[a-z0-9]{8}')->middleware('throttle:60,1')->name('referrals.visit');

// GC ID: завершення реєстрації після входу через Google чи Discord (нік, ім’я, дата народження, правила).
// Відновлення акаунта через довірених друзів (гість): нік чи пошта → коди друзів → новий пароль.
Route::get('account-recovery', [SecurityCenterController::class, 'recoveryPage'])->name('recovery.friends');
Route::post('account-recovery', [SecurityCenterController::class, 'startRecovery'])->middleware(['throttle:5,1', ProtectAuthForms::class])->name('recovery.friends.start');
// Через підтримку: прохання → рішення адміністратора → 72 години → посилання на пароль. Власник може скасувати.
Route::post('account-recovery/support', [AccessRecoveryController::class, 'store'])->middleware(['throttle:5,10', ProtectAuthForms::class])->name('recovery.support');
Route::get('account-recovery/support/{recovery}/open', [AccessRecoveryController::class, 'open'])->whereNumber('recovery')->middleware(['signed', 'throttle:20,1'])->name('recovery.support.open');
Route::get('account-recovery/support/{recovery}/cancel', [AccessRecoveryController::class, 'confirmCancel'])->whereNumber('recovery')->middleware(['signed', 'throttle:20,1'])->name('recovery.support.cancel');
Route::post('account-recovery/support/{recovery}/cancel', [AccessRecoveryController::class, 'cancel'])->whereNumber('recovery')->middleware(['signed', 'throttle:20,1']);
// Гість у голосовій (T118): сторінка входу для людини без акаунта.
Route::get('voice-guest/{token}', [VoiceGuestController::class, 'show'])->where('token', '[A-Za-z0-9]{40}')->middleware('throttle:30,1')->name('voice-guest');
Route::post('voice-guest/{token}', [VoiceGuestController::class, 'join'])->where('token', '[A-Za-z0-9]{40}')->middleware('throttle:10,1')->name('voice-guest.join');
Route::get('human-check', HumanCheckController::class)->middleware('throttle:60,1')->name('human-check');
Route::post('account-recovery/{token}', [SecurityCenterController::class, 'verifyRecovery'])->middleware('throttle:10,1')->name('recovery.friends.verify');
// «Це не я» з листа про новий вхід — підписане посилання, працює без входу.
Route::get('security/not-me/{user}', [SecurityCenterController::class, 'notMeSigned'])->middleware(['signed', 'throttle:10,1'])->name('security.not-me.signed');

Route::middleware('guest')->group(function () {
    Route::get('register/complete', [SocialAuthController::class, 'gcidForm'])->name('gcid.register');
    Route::post('register/complete', [SocialAuthController::class, 'gcidStore'])->middleware('throttle:20,1')->name('gcid.register.store');
});

Route::prefix('auth')->name('auth.')->group(function () {
    Route::get('discord', [SocialAuthController::class, 'discordRedirect'])->middleware('throttle:20,1')->name('discord');
    Route::get('discord/callback', [SocialAuthController::class, 'discordCallback'])->middleware('throttle:20,1')->name('discord.callback');
    Route::post('firebase', [SocialAuthController::class, 'firebase'])->middleware('throttle:20,1')->name('firebase');
    Route::delete('social/{provider}', [SocialAuthController::class, 'unlink'])->middleware('auth')->whereIn('provider', ['discord', 'google'])->name('social.unlink');
});

// «Увійти через застосунок GameCon»: браузер гостя створює запит і опитує його стан;
// app-login/{id} — те, що кодує QR (відкриває застосунок або підказує, як це зробити).
Route::middleware('guest')->prefix('login/app')->name('login.app.')->group(function () {
    Route::post('requests', [AppLoginController::class, 'store'])->middleware('throttle:app-login')->name('store');
    Route::get('requests/{id}', [AppLoginController::class, 'show'])->whereUuid('id')->middleware('throttle:app-login-poll')->name('show');
});
Route::get('app-login/{id}', [AppLoginController::class, 'open'])->whereUuid('id')->middleware('throttle:60,1')->name('app-login.open');
Route::get('.well-known/assetlinks.json', AppLinksController::class)->middleware('throttle:60,1')->name('app-links');

// Добірки з власними адресами: ігри за жанром, сервери за мовою чи клієнтом, сім’ї сервера, клани гри.
// До груп за входом, щоб «servers/language/uk» не прочиталося як сторінка сервера «language».
Route::middleware('throttle:120,1')->group(function () {
    foreach (['games' => 'genre', 'servers' => 'language|client|platform|mode|region', 'families' => 'server', 'clans' => 'game'] as $kind => $types) {
        Route::get($kind.'/{type}/{value}', [PublicDirectoryController::class, 'collection'])->defaults('kind', $kind)
            ->where(['type' => $types, 'value' => '[A-Za-z0-9-]+'])->name('collections.'.$kind);
    }
});
// Каталоги: учасник бачить свій розділ, гість і пошуковик — список відкритих сторінок.
Route::get('servers', [PublicDirectoryController::class, 'servers'])->middleware(['parental', 'module:servers'])->name('servers.index');
Route::get('families', [PublicDirectoryController::class, 'families'])->middleware(['parental', 'module:families'])->name('families.index');
Route::get('clans', [PublicDirectoryController::class, 'clans'])->middleware(['parental', 'module:clans'])->name('clans.index');
// Файл прихованого кліпу: доступ дає підпис, виданий конкретній людині (плеєр застосунку не має cookie).
Route::get('moments/{moment}/file/{kind}', [MomentController::class, 'file'])->whereNumber('moment')->whereIn('kind', MomentFiles::KINDS)
    ->middleware(['module:moments', 'signed:relative', 'throttle:600,1'])->name('moments.file');
Route::get('f/{family}', [PublicPageController::class, 'family'])->middleware(['parental', 'module:families'])->name('families.show');

Route::middleware(['auth', 'verified.site', 'parental', 'uploads'])->group(function () {
    // Великі файли частинами: зв’язок обірвався — продовжуємо з того ж місця.
    Route::prefix('uploads')->middleware('throttle:600,1')->group(function () {
        Route::post('/', [UploadController::class, 'store'])->middleware('throttle:60,1')->name('uploads.store');
        Route::get('{upload}', [UploadController::class, 'show'])->whereUuid('upload')->name('uploads.show');
        Route::post('{upload}', [UploadController::class, 'append'])->whereUuid('upload')->name('uploads.append');
        Route::delete('{upload}', [UploadController::class, 'destroy'])->whereUuid('upload')->name('uploads.destroy');
    });
    // Обговорення: сторінка розділу й дії (той самий набір шляхів — у застосунку й мосту).
    Route::get('discussions', [DiscussionController::class, 'page'])->middleware('module:discussions')->name('discussions');
    require __DIR__.'/discussions.php';
    require __DIR__.'/profile_social.php';
    require __DIR__.'/communities.php';
    Route::get('join/{token}', [InviteLinkController::class, 'show'])->name('invites.show');
    Route::post('join/{token}', [InviteLinkController::class, 'accept'])->middleware('throttle:20,1')->name('invites.accept');

    Route::get('feed', [FeedController::class, 'index'])->middleware('module:feed')->name('feed');
    Route::get('today', [AiToolsController::class, 'today'])->middleware('throttle:30,1')->name('today');
    Route::get('feed/activity', [FeedController::class, 'activity'])->middleware(['module:feed', 'throttle:60,1'])->name('feed.activity');
    Route::get('feed/fresh', [FeedController::class, 'fresh'])->middleware(['module:feed', 'throttle:30,1'])->name('feed.fresh');
    Route::get('feed/widgets', [FeedController::class, 'widgets'])->middleware('throttle:60,1')->name('feed.widgets');
    // Банери з A/B-тестами: показ, перехід (рахує клік), закрити.
    Route::get('promo/slot/{placement}', [PromoController::class, 'show'])->where('placement', '[a-z]+')->middleware('throttle:60,1')->name('promo.show');
    Route::get('promo/{variant}', [PromoController::class, 'click'])->whereNumber('variant')->middleware('throttle:30,1')->name('promo.click');
    Route::post('promo/dismiss/{banner}', [PromoController::class, 'dismiss'])->whereNumber('banner')->middleware('throttle:30,1')->name('promo.dismiss');
    Route::get('invite', [ReferralController::class, 'index'])->name('referrals.index');
    // Оплата (лише сайт, усередині GameCon+): покупка карткою через monobank, картки, автопродовження, історія.
    Route::prefix('plus/billing')->name('billing.')->controller(BillingController::class)->group(function () {
        Route::get('/', 'index')->middleware('plus.open')->name('index');
        Route::post('purchase', 'purchase')->middleware(['plus.open', 'throttle:20,1'])->name('purchase');
        Route::post('promo', 'promo')->middleware('throttle:10,1')->name('promo');
        Route::get('quote', 'quote')->middleware('throttle:60,1')->name('quote');
        Route::get('orders/{order}', 'showOrder')->whereNumber('order')->middleware('throttle:60,1')->name('orders.show');
        Route::get('orders/{order}/return', 'returned')->whereNumber('order')->name('orders.return');
        Route::delete('orders/{order}', 'cancelOrder')->whereNumber('order')->middleware('throttle:20,1')->name('orders.cancel');
        Route::post('orders/{order}/google-pay', 'googlePay')->whereNumber('order')->middleware('throttle:10,1')->name('orders.google-pay');
        Route::delete('cards/{card}', 'forgetCard')->whereNumber('card')->middleware('throttle:20,1')->name('cards.destroy');
        Route::post('renewals', 'renewal')->middleware('throttle:20,1')->name('renewals');
    });
    // Магазин оформлення (№255): лише сайт — у застосунку оплата тільки через Google Play.
    Route::get('shop', [CosmeticsShopController::class, 'index'])->name('shop.index');
    Route::post('shop/buy', [CosmeticsShopController::class, 'buy'])->middleware('throttle:20,1')->name('shop.buy');
    Route::post('shop/equip', [CosmeticsShopController::class, 'equip'])->middleware('throttle:60,1')->name('shop.equip');
    Route::prefix('plus')->name('plus.')->group(function () {
        Route::get('/', [PlusController::class, 'index'])->middleware('plus.open')->name('index');
        Route::post('redeem', [PlusController::class, 'redeem'])->middleware('throttle:10,1')->name('redeem');
        Route::get('gifts/{gift}', [PlusController::class, 'gift'])->whereNumber('gift')->name('gifts.show');
        Route::get('compare', [PlusController::class, 'compare'])->middleware('plus.open')->name('compare');
        Route::get('gift-targets', [PlusController::class, 'giftTargets'])->middleware('throttle:60,1')->name('gift-targets');
        Route::post('trial', [PlusController::class, 'trial'])->middleware(['plus.open', 'throttle:5,10'])->name('trial');
        Route::put('style', [PlusController::class, 'style'])->name('style');
        Route::put('title', [PlusController::class, 'title'])->middleware('throttle:20,1')->name('title');
        // GameCon+ на 5 акаунтів (№215).
        Route::get('household', [PlusController::class, 'household'])->name('household');
        Route::post('household', [PlusController::class, 'householdInvite'])->middleware('throttle:20,1')->name('household.invite');
        Route::post('household/{member}/accept', [PlusController::class, 'householdAccept'])->whereNumber('member')->name('household.accept');
        Route::delete('household/{member}', [PlusController::class, 'householdRemove'])->whereNumber('member')->name('household.remove');
        Route::put('families/{family:id}/style', [PlusController::class, 'familyStyle'])->whereNumber('family')->name('families.style');
    });
    Route::get('start', [StartController::class, 'index'])->name('start');
    Route::post('start', [StartController::class, 'store'])->name('start.store');
    Route::post('start/skip', [StartController::class, 'skip'])->name('start.skip');
    Route::get('start/mode', [StartController::class, 'mode'])->name('start.mode');
    Route::get('start/phone', [StartController::class, 'phone'])->name('start.phone');
    Route::post('start/phone', [StartController::class, 'phoneDone'])->name('start.phone.done');
    // Внутрішні номери: свій номер, набирач, дзвінки й повідомлення за номером.
    Route::prefix('phone')->name('phone.')->middleware('module:phone')->controller(PhoneController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::get('picker', 'picker')->name('picker');
        Route::post('random', 'random')->middleware('throttle:10,1')->name('random');
        Route::get('check', 'check')->middleware('throttle:120,1')->name('check');
        Route::get('suggest', 'suggest')->middleware('throttle:60,1')->name('suggest');
        Route::get('lookup', 'lookup')->middleware('throttle:60,1')->name('lookup');
        Route::post('dial', 'dial')->middleware('throttle:30,1')->name('dial');
        Route::put('settings', 'settings')->name('settings');
        Route::post('dismiss', 'dismiss')->name('dismiss');
        // Подарунки й передача номера друзям.
        Route::post('transfer', 'transfer')->middleware('throttle:20,1')->name('transfer');
        Route::post('offers/{offer}/accept', 'accept')->whereNumber('offer')->name('offers.accept');
        Route::post('offers/{offer}/decline', 'decline')->whereNumber('offer')->name('offers.decline');
        Route::delete('offers/{offer}', 'cancel')->whereNumber('offer')->name('offers.cancel');
        Route::post('gifts/{number}/give', 'regift')->whereNumber('number')->middleware('throttle:20,1')->name('gifts.give');
        Route::post('gifts/{number}/claim', 'claim')->whereNumber('number')->name('gifts.claim');
    });
    Route::post('start/mode', [StartController::class, 'chooseMode'])->name('start.mode.store');
    Route::get('cards/search', [FollowController::class, 'cards'])->middleware('throttle:120,1')->name('cards.search');
    Route::post('follows', [FollowController::class, 'toggle'])->middleware('throttle:60,1')->name('follows.toggle');

    Route::post('posts', [PostController::class, 'store'])->middleware('throttle:30,1')->name('posts.store');
    Route::get('posts/drafts', [PostController::class, 'drafts'])->name('posts.drafts');
    Route::post('newcomer/hide', [NewcomerController::class, 'hide'])->name('newcomer.hide');
    Route::post('tour/done', [NewcomerController::class, 'tourDone'])->name('tour.done');
    Route::put('settings/setup', [SetupController::class, 'update'])->middleware('throttle:30,1')->name('setup.update');
    Route::get('ideas', [IdeaController::class, 'index'])->name('ideas.index');
    // Конфіги й приціли гравців; ігровий вечір із друзями.
    Route::get('configs', [GameConfigController::class, 'index'])->name('configs.index');
    Route::post('configs', [GameConfigController::class, 'store'])->middleware('throttle:10,1')->name('configs.store');
    Route::post('configs/{config}/like', [GameConfigController::class, 'like'])->whereNumber('config')->middleware('throttle:60,1')->name('configs.like');
    Route::post('configs/{config}/copied', [GameConfigController::class, 'copied'])->whereNumber('config')->middleware('throttle:60,1')->name('configs.copied');
    Route::delete('configs/{config}', [GameConfigController::class, 'destroy'])->whereNumber('config')->name('configs.destroy');
    Route::get('view-as/stop', [Admin\TeamController::class, 'stopViewAs'])->name('view-as.stop');
    // «Цього дня», карта гравців і рамка свята.
    Route::get('memories', [MemoriesController::class, 'memories'])->name('memories');
    Route::get('settings/notify-sounds', [NotifySoundController::class, 'show'])->name('notify-sounds');
    Route::patch('settings/notify-sounds', [NotifySoundController::class, 'update'])->middleware('throttle:30,1')->name('notify-sounds.update');
    Route::post('settings/notify-sound-file', [NotifySoundController::class, 'upload'])->middleware('throttle:10,1')->name('notify-sound-file');
    Route::delete('settings/notify-sound-file', [NotifySoundController::class, 'destroy'])->name('notify-sound-file.destroy');
    Route::post('memories/{post}/reshare', [MemoriesController::class, 'reshare'])->middleware('throttle:10,1')->name('memories.reshare');
    Route::get('map', [MemoriesController::class, 'map'])->name('players-map');
    Route::put('settings/event-frame', [MemoriesController::class, 'eventFrame'])->middleware('throttle:20,1')->name('event-frame');
    Route::get('settings/profile-track', [SetupController::class, 'tracks'])->middleware('throttle:60,1')->name('profile-track.index');
    Route::put('settings/profile-track', [SetupController::class, 'saveTrack'])->middleware('throttle:30,1')->name('profile-track.update');
    Route::get('settings/badges', [BadgeOrderController::class, 'show'])->name('settings.badges');
    Route::put('settings/badges', [BadgeOrderController::class, 'update'])->middleware('throttle:30,1')->name('settings.badges.update');
    Route::put('settings/home-widgets', [MemoriesController::class, 'homeWidgets'])->middleware('throttle:30,1')->name('home-widgets');
    Route::put('settings/home-layout', [MemoriesController::class, 'homeLayout'])->middleware('throttle:30,1')->name('home-layout');
    Route::put('settings/lobby-categories', [MemoriesController::class, 'lobbyCategories'])->middleware('throttle:30,1')->name('lobby-categories');
    // Ігровий щоденник.
    Route::middleware('module:games')->group(function () {
        Route::get('journal', [GameJournalController::class, 'index'])->name('journal.index');
        Route::post('journal', [GameJournalController::class, 'store'])->middleware('throttle:30,1')->name('journal.store');
        Route::delete('journal/{entry}', [GameJournalController::class, 'destroy'])->whereNumber('entry')->name('journal.destroy');
        Route::get('journal/{user:username}', [GameJournalController::class, 'show'])->name('journal.show');
    });
    // «Пограти разом»: друзі, гра чи фільм, час — і одне натискання.
    Route::get('evening', [EveningController::class, 'show'])->name('evening.show');
    Route::post('evening', [EveningController::class, 'store'])->middleware('throttle:10,1')->name('evening.store');
    Route::get('game-nights', [GameNightController::class, 'index'])->name('game-nights.index');
    Route::post('game-nights', [GameNightController::class, 'store'])->middleware('throttle:10,1')->name('game-nights.store');
    Route::get('game-nights/{night}', [GameNightController::class, 'show'])->whereNumber('night')->name('game-nights.show');
    Route::post('game-nights/{night}/options/{option}/vote', [GameNightController::class, 'vote'])->whereNumber(['night', 'option'])->middleware('throttle:60,1')->name('game-nights.vote');
    Route::post('game-nights/{night}/respond', [GameNightController::class, 'respond'])->whereNumber('night')->name('game-nights.respond');
    Route::post('game-nights/{night}/finalize', [GameNightController::class, 'finalize'])->whereNumber('night')->name('game-nights.finalize');
    Route::delete('game-nights/{night}', [GameNightController::class, 'cancel'])->whereNumber('night')->name('game-nights.cancel');
    Route::get('t/{tag}', [TopicController::class, 'show'])->name('topics.show');
    Route::post('t/{tag}/follow', [TopicController::class, 'toggle'])->middleware('throttle:60,1')->name('topics.follow');
    Route::get('account/switcher', [AccountSwitchController::class, 'index'])->name('account-switcher.index');
    Route::post('account/switcher/add', [AccountSwitchController::class, 'add'])->name('account-switcher.add');
    Route::post('account/switcher/{user}', [AccountSwitchController::class, 'switch'])->whereNumber('user')->middleware('throttle:20,1')->name('account-switcher.switch');
    Route::delete('account/switcher/{user}', [AccountSwitchController::class, 'forget'])->whereNumber('user')->name('account-switcher.forget');
    Route::prefix('tierlists')->name('tierlists.')->group(function () {
        Route::get('/', [TierListController::class, 'index'])->name('index');
        Route::get('new', [TierListController::class, 'create'])->name('create');
        Route::post('/', [TierListController::class, 'store'])->middleware('throttle:10,1')->name('store');
        Route::get('{tierList}', [TierListController::class, 'show'])->whereNumber('tierList')->name('show');
        Route::get('{tierList}/edit', [TierListController::class, 'edit'])->whereNumber('tierList')->name('edit');
        Route::put('{tierList}', [TierListController::class, 'update'])->whereNumber('tierList')->name('update');
        Route::delete('{tierList}', [TierListController::class, 'destroy'])->whereNumber('tierList')->name('destroy');
    });
    Route::get('tools/nicknames', [NicknameController::class, 'index'])->name('tools.nicknames');
    Route::get('gifs', [GifController::class, 'index'])->middleware('throttle:60,1')->name('gifs.index');
    Route::get('duels', [GamePlayController::class, 'duels'])->name('duels.index');
    Route::prefix('podcasts')->name('podcasts.')->group(function () {
        Route::get('/', [PodcastController::class, 'index'])->name('index');
        Route::post('/', [PodcastController::class, 'store'])->middleware('throttle:5,1')->name('store');
        Route::get('{podcast}', [PodcastController::class, 'show'])->whereNumber('podcast')->name('show');
        Route::post('{podcast}/episodes', [PodcastController::class, 'storeEpisode'])->whereNumber('podcast')->middleware('throttle:10,1')->name('episodes.store');
        Route::delete('{podcast}/episodes/{episode}', [PodcastController::class, 'destroyEpisode'])->whereNumber(['podcast', 'episode'])->withoutScopedBindings()->name('episodes.destroy');
        Route::post('{podcast}/subscribe', [PodcastController::class, 'subscribe'])->whereNumber('podcast')->middleware('throttle:30,1')->name('subscribe');
        Route::post('{podcast}/episodes/{episode}/play', [PodcastController::class, 'play'])->whereNumber(['podcast', 'episode'])->withoutScopedBindings()->middleware('throttle:60,1')->name('episodes.play');
    });
    Route::post('duels', [GamePlayController::class, 'challenge'])->middleware('throttle:20,1')->name('duels.store');
    Route::post('duels/{duel}', [GamePlayController::class, 'act'])->whereNumber('duel')->middleware('throttle:60,1')->name('duels.act');
    Route::post('tools/nicknames/check', [NicknameController::class, 'check'])->middleware('throttle:30,1')->name('tools.nicknames.check');
    Route::get('games/news', [MyGameNewsController::class, 'index'])->middleware('module:games')->name('games.my-news');
    Route::put('games/news/prefs', [MyGameNewsController::class, 'prefs'])->middleware('module:games')->name('games.my-news.prefs');
    Route::prefix('games/{game}')->name('games.')->middleware('module:games')->withoutScopedBindings()->group(function () {
        Route::post('questions', [GameQaController::class, 'ask'])->middleware('throttle:5,1')->name('questions.store');
        Route::delete('questions/{question}', [GameQaController::class, 'destroyQuestion'])->whereNumber('question')->name('questions.destroy');
        Route::post('questions/{question}/answers', [GameQaController::class, 'answer'])->whereNumber('question')->middleware('throttle:20,1')->name('questions.answer');
        Route::post('questions/{question}/solve', [GameQaController::class, 'solve'])->whereNumber('question')->name('questions.solve');
        Route::post('answers/{answer}/vote', [GameQaController::class, 'vote'])->whereNumber('answer')->middleware('throttle:60,1')->name('answers.vote');
        Route::post('mentors', [GameQaController::class, 'becomeMentor'])->middleware('throttle:10,1')->name('mentors.store');
        Route::get('goals', [GamePlayController::class, 'goals'])->name('goals');
        Route::post('goals', [GamePlayController::class, 'storeGoal'])->middleware('throttle:30,1')->name('goals.store');
        Route::patch('goals/{goal}', [GamePlayController::class, 'updateGoal'])->whereNumber('goal')->name('goals.update');
        Route::delete('goals/{goal}', [GamePlayController::class, 'destroyGoal'])->whereNumber('goal')->name('goals.destroy');
        Route::post('fps', [GamePlayController::class, 'storeFps'])->middleware('throttle:10,1')->name('fps.store');
        Route::delete('mentors', [GameQaController::class, 'leaveMentors'])->name('mentors.destroy');
    });
    Route::post('ideas', [IdeaController::class, 'store'])->middleware('throttle:5,1')->name('ideas.store');
    Route::post('ideas/{idea}/vote', [IdeaController::class, 'toggleVote'])->middleware('throttle:60,1')->name('ideas.vote');
    Route::patch('ideas/{idea}', [IdeaController::class, 'status'])->name('ideas.status');
    Route::get('me/best-hours', [CreatorController::class, 'bestHours'])->middleware('throttle:60,1')->name('best-hours');
    Route::match(['put', 'delete'], 'gifts/{user:username}/{game}', [ProfileController::class, 'gift'])->withoutScopedBindings()->middleware('throttle:30,1')->name('gifts.mark');
    Route::get('me/author-stats', [CreatorController::class, 'stats'])->middleware('throttle:30,1')->name('author-stats');
    Route::get('settings/pixel-avatar', [CreatorController::class, 'pixel'])->name('pixel-avatar');
    // LiveCast — нативні відеостріми (окремо від GameCast).
    Route::prefix('livecast')->name('livecast.')->whereNumber('livecast')->group(function () {
        Route::controller(LiveCastIntegrationController::class)->group(function () {
            Route::get('integrations', 'index')->name('integrations.index');
            Route::put('integrations/{provider}', 'update')->whereIn('provider', ['donatik', 'donatello'])->middleware('throttle:30,1')->name('integrations.update');
            Route::post('integrations/{provider}/test', 'test')->whereIn('provider', ['donatik', 'donatello'])->middleware('throttle:10,1')->name('integrations.test');
        });
        Route::controller(LiveCastController::class)->group(function () {
            Route::get('/', 'index')->name('index');
            Route::get('pulse', 'pulse')->middleware('throttle:60,1')->name('pulse');
            Route::post('/', 'store')->middleware('throttle:6,1')->name('store');
            Route::get('{livecast}', 'show')->name('show');
            Route::get('{livecast}/state', 'state')->middleware('throttle:120,1')->name('state');
            Route::post('{livecast}/join', 'join')->middleware('throttle:20,1')->name('join');
            Route::post('{livecast}/leave', 'leave')->name('leave');
            Route::post('{livecast}/end', 'end')->name('end');
            Route::post('{livecast}/messages', 'message')->middleware('throttle:60,1')->name('messages');
            Route::post('{livecast}/gifts', 'gift')->middleware('throttle:30,1')->name('gifts');
            Route::post('{livecast}/like', 'like')->middleware('throttle:60,1')->name('like');
            Route::put('{livecast}/donations', 'donations')->middleware('throttle:20,1')->name('donations');
            Route::post('{livecast}/ai/watch', [StreamAiController::class, 'watchLiveCast'])->middleware('throttle:20,1')->name('ai.watch');
            Route::post('{livecast}/ai/promo', [StreamAiController::class, 'promoLiveCast'])->middleware('throttle:20,1')->name('ai.promo');
        });
        Route::put('{livecast}/goals', [LiveCastExtrasController::class, 'goals'])->middleware('throttle:30,1')->name('goals');
        Route::post('{livecast}/poll', [LiveCastExtrasController::class, 'openPoll'])->middleware('throttle:20,1')->name('poll.open');
        Route::post('{livecast}/poll/vote', [LiveCastExtrasController::class, 'vote'])->middleware('throttle:30,1')->name('poll.vote');
        Route::delete('{livecast}/poll', [LiveCastExtrasController::class, 'closePoll'])->name('poll.close');
        Route::post('{livecast}/guests', [LiveCastExtrasController::class, 'requestGuest'])->middleware('throttle:10,1')->name('guests.request');
        Route::delete('{livecast}/guests', [LiveCastExtrasController::class, 'cancelGuest'])->name('guests.cancel');
        Route::post('{livecast}/guests/{guest}', [LiveCastExtrasController::class, 'invite'])->whereNumber('guest')->middleware('throttle:30,1')->name('guests.invite');
        Route::delete('{livecast}/guests/{guest}', [LiveCastExtrasController::class, 'dropGuest'])->whereNumber('guest')->name('guests.drop');
        Route::get('{livecast}/raid-targets', [LiveCastExtrasController::class, 'raidTargets'])->middleware('throttle:30,1')->name('raid.targets');
        Route::post('{livecast}/raid', [LiveCastExtrasController::class, 'raid'])->middleware('throttle:6,1')->name('raid');
        Route::get('{livecast}/summary', [LiveCastExtrasController::class, 'summary'])->middleware('throttle:30,1')->name('summary');
        Route::post('{livecast}/summary/publish', [LiveCastExtrasController::class, 'publishSummary'])->middleware('throttle:5,1')->name('summary.publish');
        Route::get('schedule', [LiveCastExtrasController::class, 'schedule'])->name('schedule');
        Route::post('schedule', [LiveCastExtrasController::class, 'storeSchedule'])->middleware('throttle:20,1')->name('schedule.store');
        Route::delete('schedule/{schedule}', [LiveCastExtrasController::class, 'destroySchedule'])->whereNumber('schedule')->name('schedule.destroy');
        Route::get('{livecast}/highlights', [StreamerMediaController::class, 'highlights'])->middleware('throttle:30,1')->name('highlights');
        Route::post('{livecast}/highlights', [StreamerMediaController::class, 'detectHighlights'])->middleware('throttle:6,1')->name('highlights.detect');
        Route::post('{livecast}/highlights/{index}/cut', [StreamerMediaController::class, 'cutHighlight'])->whereNumber('index')->middleware('throttle:20,1')->name('highlights.cut');
        Route::get('{livecast}/costream/friends', [LiveCastExtrasController::class, 'costreamCandidates'])->middleware('throttle:30,1')->name('costream.friends');
        Route::post('{livecast}/costream/invite/{user}', [LiveCastExtrasController::class, 'costreamInvite'])->whereNumber('user')->middleware('throttle:20,1')->name('costream.invite');
        Route::post('{livecast}/costream/accept', [LiveCastExtrasController::class, 'costreamAccept'])->middleware('throttle:20,1')->name('costream.accept');
        Route::delete('{livecast}/costream', [LiveCastExtrasController::class, 'costreamLeave'])->name('costream.leave');
        Route::delete('{livecast}/costream/{user}', [LiveCastExtrasController::class, 'costreamLeave'])->whereNumber('user')->name('costream.drop');
        Route::patch('{livecast}/costream/layout', [LiveCastExtrasController::class, 'costreamLayout'])->middleware('throttle:60,1')->name('costream.layout');
        Route::get('costream/invites', [LiveCastExtrasController::class, 'costreamInvites'])->middleware('throttle:60,1')->name('costream.invites');
        Route::put('{livecast}/restream', [LiveCastExtrasController::class, 'restream'])->middleware('throttle:20,1')->name('restream');
    });
    // Записи ефірів (VOD) LiveCast і GameCast.
    Route::prefix('recordings')->name('recordings.')->whereNumber(['recording', 'mark'])->controller(RecordingController::class)->group(function () {
        Route::get('/', 'index')->middleware('throttle:60,1')->name('index');
        Route::get('{recording}', 'show')->name('show');
        Route::get('{recording}/media', 'media')->middleware('throttle:60,1')->name('media');
        Route::post('{recording}/marks', 'mark')->middleware('throttle:30,1')->name('marks.store');
        Route::delete('{recording}/marks/{mark}', 'unmark')->name('marks.destroy');
        Route::post('{recording}/cut', 'cut')->middleware('throttle:10,1')->name('cut');
        Route::delete('{recording}', 'destroy')->name('destroy');
    });
    // Шоу наживо: сцена, гості з питанням на таймері, слухачі.
    Route::prefix('shows')->name('shows.')->whereNumber(['show', 'user'])->group(function () {
        Route::controller(LiveShowController::class)->group(function () {
            Route::get('/', 'index')->name('index');
            Route::get('pulse', 'pulse')->middleware('throttle:60,1')->name('pulse');
            Route::post('/', 'store')->middleware('throttle:6,1')->name('store');
            Route::get('{show}', 'show')->name('show');
            Route::get('{show}/state', 'state')->middleware('throttle:120,1')->name('state');
            Route::post('{show}/join', 'join')->middleware('throttle:20,1')->name('join');
            Route::post('{show}/leave', 'leave')->name('leave');
            Route::post('{show}/hand', 'hand')->middleware('throttle:30,1')->name('hand');
            Route::post('{show}/floor/{user:id}', 'floor')->withoutScopedBindings()->middleware('throttle:60,1')->name('floor');
            Route::delete('{show}/floor/{user:id}', 'unfloor')->withoutScopedBindings()->name('unfloor');
            Route::post('{show}/speakers', 'addSpeaker')->middleware('throttle:30,1')->name('speakers.add');
            Route::delete('{show}/speakers/{user:id}', 'removeSpeaker')->withoutScopedBindings()->name('speakers.remove');
            Route::post('{show}/start', 'start')->name('start');
            Route::post('{show}/end', 'end')->name('end');
        });
        Route::get('gifts/shop', [GcGiftController::class, 'shop'])->middleware('throttle:60,1')->name('gifts.shop');
        Route::post('gifts/packs/{pack}', [GcGiftController::class, 'buy'])->whereNumber('pack')->middleware('throttle:20,1')->name('gifts.buy');
        Route::post('{show}/like/{user:id}', [GcGiftController::class, 'like'])->withoutScopedBindings()->middleware('throttle:60,1')->name('like');
        Route::post('{show}/gift/{user:id}', [GcGiftController::class, 'gift'])->withoutScopedBindings()->middleware('throttle:30,1')->name('gift');
        Route::post('{show}/ai/watch', [StreamAiController::class, 'watchShow'])->middleware('throttle:20,1')->name('ai.watch');
        Route::post('{show}/ai/promo', [StreamAiController::class, 'promoShow'])->middleware('throttle:20,1')->name('ai.promo');
    });
    Route::put('me/wishlist-visibility', [ProfileController::class, 'wishlistVisibility'])->middleware('throttle:30,1')->name('profile.wishlist-visibility');
    Route::get('settings/character', [AvatarCharacterController::class, 'edit'])->name('character.edit');
    Route::put('me/character', [AvatarCharacterController::class, 'update'])->middleware('throttle:30,1')->name('character.update');
    Route::delete('me/character', [AvatarCharacterController::class, 'destroy'])->name('character.destroy');
    Route::post('secrets/{key}', [CreatorController::class, 'secret'])->middleware('throttle:10,1')->name('secrets.unlock');
    Route::put('settings/stream-schedule', [SetupController::class, 'schedule'])->middleware('throttle:30,1')->name('stream-schedule.update');
    Route::get('memes/new', [SetupController::class, 'meme'])->name('memes.create');
    Route::get('games/{game}/achievements', [SetupController::class, 'game'])->middleware(['module:games', 'throttle:30,1'])->name('games.achievements');
    Route::get('u/{user:username}/achievements', [SetupController::class, 'achievements'])->middleware(['throttle:30,1', 'profile.preview'])->name('profile.achievements');
    // Статистика матчів (Faceit/OpenDota) і вітрина інвентарю CS2.
    Route::middleware('module:games')->controller(GameStatsController::class)->group(function () {
        Route::get('u/{user:username}/matches', 'matches')->middleware(['throttle:30,1', 'profile.preview'])->name('profile.matches');
        Route::get('u/{user:username}/matches/compare', 'compare')->middleware('throttle:20,1')->name('profile.matches.compare');
        Route::post('matches/share', 'share')->middleware('throttle:10,1')->name('matches.share');
        Route::get('u/{user:username}/inventory', 'inventory')->middleware(['throttle:30,1', 'profile.preview'])->name('profile.inventory');
        Route::put('settings/inventory', 'inventoryVisibility')->middleware('throttle:20,1')->name('inventory.visibility');
    });
    Route::get('posts/{post}', [PostController::class, 'show'])->name('posts.show');
    // Серії записів.
    Route::get('series/mine', [PostSeriesController::class, 'mine'])->name('series.mine');
    Route::post('series', [PostSeriesController::class, 'store'])->middleware('throttle:10,1')->name('series.store');
    Route::get('series/{series}', [PostSeriesController::class, 'show'])->whereNumber('series')->name('series.show');
    Route::delete('series/{series}', [PostSeriesController::class, 'destroy'])->whereNumber('series')->name('series.destroy');
    Route::post('posts/{post}/series', [PostSeriesController::class, 'attach'])->middleware('throttle:30,1')->name('posts.series');
    Route::get('posts/{post}/coauthor', [PostCoauthorController::class, 'index'])->whereNumber('post')->middleware('throttle:60,1')->name('posts.coauthor');
    Route::post('posts/{post}/coauthor', [PostCoauthorController::class, 'store'])->whereNumber('post')->middleware('throttle:20,1')->name('posts.coauthor.invite');
    Route::post('posts/{post}/coauthor/accept', [PostCoauthorController::class, 'accept'])->whereNumber('post')->middleware('throttle:20,1')->name('posts.coauthor.accept');
    Route::delete('posts/{post}/coauthor', [PostCoauthorController::class, 'destroy'])->whereNumber('post')->middleware('throttle:20,1')->name('posts.coauthor.leave');
    Route::get('posts/{post}/history', [PostController::class, 'history'])->whereNumber('post')->middleware('throttle:60,1')->name('posts.history');
    Route::patch('posts/{post}', [PostController::class, 'update'])->middleware('throttle:30,1')->name('posts.update');
    Route::post('posts/{post}/publish', [PostController::class, 'release'])->name('posts.publish');
    Route::delete('posts/{post}', [PostController::class, 'destroy'])->name('posts.destroy');
    Route::post('posts/{post}/pin', [PostController::class, 'pin'])->name('posts.pin');
    Route::post('posts/{post}/hide', [PostController::class, 'hide'])->name('posts.hide');
    Route::delete('posts/{post}/hide', [PostController::class, 'unhide'])->name('posts.unhide');
    Route::get('feed/less', [PostController::class, 'taste'])->name('feed.less');
    Route::delete('feed/less', [PostController::class, 'restoreTaste'])->middleware('throttle:60,1')->name('feed.less.restore');
    Route::post('posts/{post}/mute', [PostController::class, 'mute'])->name('posts.mute');
    Route::post('posts/{post}/share', [PostController::class, 'share'])->middleware('throttle:30,1')->name('posts.share');
    Route::post('posts/{post}/quote', [PostController::class, 'quote'])->middleware('throttle:30,1')->name('posts.quote');
    Route::get('posts/{post}/reactions', [PostController::class, 'reactors'])->whereNumber('post')->middleware('throttle:60,1')->name('posts.reactors');
    Route::post('posts/{post}/like', [PostController::class, 'like'])->middleware('throttle:120,1')->name('posts.like');
    Route::post('posts/{post}/poll', [PostController::class, 'vote'])->middleware('throttle:60,1')->name('posts.poll');
    Route::get('saved', [SavedController::class, 'index'])->name('saved.index');
    Route::get('later', [ReadingController::class, 'later'])->name('later.index');
    // Архів записів: сховати свій запис зі стіни й повернути; автоархів старих записів.
    Route::get('archive', [PostArchiveController::class, 'index'])->name('posts.archive');
    Route::post('posts/{post}/archive', [PostArchiveController::class, 'toggle'])->middleware('throttle:60,1')->name('posts.archive.toggle');
    Route::put('settings/archive', [PostArchiveController::class, 'settings'])->middleware('throttle:20,1')->name('posts.archive.settings');
    // Підтримка: звернення людини й робоче місце персоналу (адміністратори й модератори — права в контролері).
    Route::prefix('support')->name('support.')->controller(SupportController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::post('/', 'store')->middleware('throttle:6,10')->name('store');
        Route::get('{ticket}', 'show')->whereNumber('ticket')->name('show');
        Route::post('{ticket}/reply', 'reply')->whereNumber('ticket')->middleware('throttle:20,1')->name('reply');
        Route::post('{ticket}/close', 'close')->whereNumber('ticket')->name('close');
        Route::post('{ticket}/rate', 'rate')->whereNumber('ticket')->name('rate');
        Route::get('{ticket}/files/{message}/{index}', 'file')->whereNumber(['ticket', 'message', 'index'])->withoutScopedBindings()->name('file');
    });
    Route::prefix('admin/support')->name('admin.support.')->controller(Admin\SupportController::class)->group(function () {
        Route::get('/', 'index')->name('index');
        Route::get('{ticket}', 'show')->whereNumber('ticket')->name('show');
        Route::post('{ticket}/reply', 'reply')->whereNumber('ticket')->middleware('throttle:60,1')->name('reply');
        Route::post('{ticket}/draft', 'draft')->whereNumber('ticket')->middleware('throttle:10,1')->name('draft');
        Route::patch('{ticket}', 'update')->whereNumber('ticket')->name('update');
        Route::post('{ticket}/access', 'access')->whereNumber('ticket')->middleware('throttle:20,1')->name('access');
    });
    Route::get('settings/subscriptions', [AuthorSubscriptionController::class, 'settings'])->name('author-subscriptions.settings');
    Route::put('settings/subscriptions/tiers', [AuthorSubscriptionController::class, 'saveTiers'])->middleware('throttle:20,1')->name('author-subscriptions.tiers');
    Route::get('u/{user:username}/tiers', [AuthorSubscriptionController::class, 'tiers'])->name('author-subscriptions.show');
    Route::post('author-subscriptions', [AuthorSubscriptionController::class, 'subscribe'])->middleware('throttle:10,1')->name('author-subscriptions.subscribe');
    Route::patch('author-subscriptions/{user}', [AuthorSubscriptionController::class, 'autoRenew'])->name('author-subscriptions.renew');
    Route::post('c/{community}/promote', [AuthorSubscriptionController::class, 'promote'])->middleware('throttle:10,1')->name('communities.promote');
    Route::post('posts/{post}/later', [ReadingController::class, 'toggleLater'])->middleware('throttle:60,1')->name('later.toggle');
    Route::get('settings/keyword-alerts', [ReadingController::class, 'alerts'])->name('keyword-alerts.index');
    Route::post('settings/keyword-alerts', [ReadingController::class, 'addAlert'])->middleware('throttle:30,1')->name('keyword-alerts.store');
    Route::delete('settings/keyword-alerts', [ReadingController::class, 'removeAlert'])->name('keyword-alerts.destroy');
    Route::post('c/{community}/welcome-seen', [ReadingController::class, 'welcomeSeen'])->name('communities.welcome-seen');
    Route::post('undo', UndoController::class)->middleware('throttle:60,1')->name('undo');
    Route::post('saved', [SavedController::class, 'toggle'])->middleware('throttle:60,1')->name('saved.toggle');

    Route::get('posts/{post}/comments', [CommentController::class, 'index'])->name('comments.index');
    Route::post('posts/{post}/comments', [CommentController::class, 'store'])->middleware(['throttle:30,1', 'once'])->name('comments.store');
    Route::post('posts/{post}/slow-mode', [CommentController::class, 'slowMode'])->middleware('throttle:20,1')->name('posts.slow-mode');
    Route::delete('comments/{comment}', [CommentController::class, 'destroy'])->name('comments.destroy');
    Route::post('comments/{comment}/like', [CommentController::class, 'like'])->middleware('throttle:120,1')->name('comments.like');
    Route::post('comments/{comment}/pin', [CommentController::class, 'pin'])->name('comments.pin');
    Route::post('comments/{comment}/visibility', [CommentController::class, 'visibility'])->middleware('throttle:60,1')->name('comments.visibility');

    Route::post('block/{user}', [ProfileController::class, 'block'])->name('blocks.toggle');
    Route::post('report', [ReportController::class, 'store'])->middleware('throttle:20,10')->name('reports.store');
    Route::get('settings/reports', [ReportController::class, 'index'])->name('reports.mine');
    Route::get('settings/trash', [TrashController::class, 'index'])->name('trash.index');
    Route::delete('settings/trash', [TrashController::class, 'empty'])->middleware('throttle:10,1')->name('trash.empty');
    Route::post('settings/trash/{kind}/{id}', [TrashController::class, 'restore'])->whereIn('kind', Trash::KINDS)->whereNumber('id')->middleware('throttle:60,1')->name('trash.restore');
    Route::delete('settings/trash/{kind}/{id}', [TrashController::class, 'destroy'])->whereIn('kind', Trash::KINDS)->whereNumber('id')->middleware('throttle:60,1')->name('trash.destroy');
    Route::post('report/{user}', [ProfileController::class, 'report'])->middleware('throttle:10,10')->name('users.report');
    Route::post('feedback', [FeedbackController::class, 'store'])->middleware('throttle:5,10')->name('feedback.store');
    Route::post('thanks', [ThanksController::class, 'store'])->middleware('throttle:60,1')->name('thanks.store');
    // «Увійти через GameCon» для серверів — документація (OAuth серверів і застосунків розробників — один /oauth/authorize).
    Route::get('developers/servers', fn () => Inertia::render('developers/oauth', ['scopes' => ServerOAuth::SCOPES, 'base' => url('/')]))->name('developers.servers');
    Route::get('push/web/key', [WebPushController::class, 'key'])->name('web-push.key');
    Route::post('push/web', [WebPushController::class, 'store'])->middleware('throttle:20,1')->name('web-push.store');
    Route::delete('push/web', [WebPushController::class, 'destroy'])->name('web-push.destroy');

    Route::middleware('module:friends')->group(function () {
        Route::get('friends', [FriendController::class, 'index'])->name('friends.index');
        // Імпорт друзів зі Steam (№279).
        Route::get('friends/import/steam', [FriendImportController::class, 'steam'])->middleware('throttle:20,1')->name('friends.import.steam');
        Route::post('friends/import/steam', [FriendImportController::class, 'add'])->middleware('throttle:10,1')->name('friends.import.add');
        Route::post('friends/{user}', [FriendController::class, 'store'])->middleware('throttle:60,1')->name('friends.store');
        Route::post('friends/{user}/accept', [FriendController::class, 'accept'])->name('friends.accept');
        Route::post('friends/{user}/call', [FriendController::class, 'call'])->middleware(['module:party', 'throttle:30,1'])->name('friends.call');
        Route::put('friends/{user}/mark', [FriendController::class, 'mark'])->name('friends.mark');
        Route::delete('friends/{user}', [FriendController::class, 'destroy'])->name('friends.destroy');
    });

    // Історії на 24 години.
    Route::prefix('stories')->name('stories.')->middleware('module:feed')->group(function () {
        Route::get('/', [StoryController::class, 'index'])->name('index');
        Route::post('/', [StoryController::class, 'store'])->middleware('throttle:20,1')->name('store');
        Route::get('u/{user}', [StoryController::class, 'ofUser'])->name('user');
        Route::post('{story}/view', [StoryController::class, 'view'])->whereNumber('story')->middleware('throttle:240,1')->name('view');
        Route::post('{story}/react', [StoryController::class, 'react'])->whereNumber('story')->middleware('throttle:30,1')->name('react');
        Route::post('{story}/reply', [StoryController::class, 'reply'])->whereNumber('story')->middleware('throttle:30,1')->name('reply');
        Route::post('{story}/vote', [StoryController::class, 'vote'])->whereNumber('story')->middleware('throttle:30,1')->name('vote');
        Route::get('{story}/poll', [StoryController::class, 'poll'])->whereNumber('story')->middleware('throttle:120,1')->name('poll');
        Route::get('{story}/viewers', [StoryController::class, 'viewers'])->whereNumber('story')->name('viewers');
        Route::delete('{story}', [StoryController::class, 'destroy'])->whereNumber('story')->name('destroy');
    });

    // Голосові кімнати сімей і спільнот (звук — через LiveKit).
    Route::prefix('voice')->name('voice.')->group(function () {
        Route::get('{type}/{id}', [VoiceController::class, 'index'])->whereIn('type', VoiceRoom::OWNERS)->whereNumber('id')->name('index');
        Route::post('{type}/{id}', [VoiceController::class, 'store'])->whereIn('type', VoiceRoom::OWNERS)->whereNumber('id')->middleware('throttle:20,1')->name('store');
        Route::patch('rooms/{room}', [VoiceController::class, 'update'])->whereNumber('room')->name('update');
        Route::delete('rooms/{room}', [VoiceController::class, 'destroy'])->whereNumber('room')->name('destroy');
        Route::post('rooms/{room}/join', [VoiceController::class, 'join'])->whereNumber('room')->middleware('throttle:30,1')->name('join');
        Route::post('rooms/{room}/hand', [VoiceController::class, 'hand'])->whereNumber('room')->middleware('throttle:30,1')->name('hand');
        Route::post('rooms/{room}/invite-link', [InviteLinkController::class, 'voice'])->whereNumber('room')->middleware('throttle:20,1')->name('invite-link');
        Route::post('rooms/{room}/guest-link', [VoiceGuestController::class, 'store'])->whereNumber('room')->middleware('throttle:20,1')->name('guest-link');
        Route::delete('rooms/{room}/guest-link', [VoiceGuestController::class, 'destroy'])->whereNumber('room')->middleware('throttle:20,1')->name('guest-link.close');
        Route::delete('rooms/{room}/guests/{guest}', [VoiceGuestController::class, 'kick'])->whereNumber(['room', 'guest'])->withoutScopedBindings()->middleware('throttle:30,1')->name('guests.kick');
        Route::post('rooms/{room}/members/{user:id}', [VoiceController::class, 'moderate'])->whereNumber(['room', 'user'])->withoutScopedBindings()->name('moderate');
        // Група 9: субтитри, звуки, музика, караоке, запис, налаштування голосу.
        Route::get('live/{key}', [VoiceLiveController::class, 'live'])->where('key', RoomLive::KEY)->middleware('throttle:120,1')->name('live');
        Route::post('live/{key}/captions', [VoiceLiveController::class, 'captions'])->where('key', RoomLive::KEY)->middleware('throttle:30,1')->name('captions');
        Route::post('live/{key}/caption', [VoiceLiveController::class, 'caption'])->where('key', RoomLive::KEY)->middleware('throttle:40,1')->name('caption');
        Route::post('live/{key}/sound', [VoiceLiveController::class, 'play'])->where('key', RoomLive::KEY)->middleware('throttle:30,1')->name('sound');
        Route::get('sounds', [VoiceLiveController::class, 'sounds'])->name('sounds');
        Route::post('sounds', [VoiceLiveController::class, 'upload'])->middleware('throttle:10,1')->name('sounds.store');
        Route::delete('sounds/{sound}', [VoiceLiveController::class, 'deleteSound'])->whereNumber('sound')->name('sounds.destroy');
        Route::post('rooms/{room}/music', [VoiceLiveController::class, 'music'])->whereNumber('room')->middleware('throttle:20,1')->name('music');
        Route::get('rooms/{room}/karaoke', [VoiceLiveController::class, 'karaoke'])->whereNumber('room')->middleware('throttle:120,1')->name('karaoke');
        Route::post('rooms/{room}/record', [VoiceLiveController::class, 'record'])->whereNumber('room')->middleware('throttle:10,1')->name('record');
        Route::get('settings', [VoiceLiveController::class, 'settings'])->name('settings');
        Route::put('settings', [VoiceLiveController::class, 'saveSettings'])->middleware('throttle:60,1')->name('settings.update');
        Route::get('join-sound', [VoiceLiveController::class, 'joinSound'])->name('join-sound');
        Route::put('join-sound', [VoiceLiveController::class, 'chooseJoinSound'])->middleware('throttle:30,1')->name('join-sound.update');
        Route::post('join-sound', [VoiceLiveController::class, 'uploadJoinSound'])->middleware('throttle:10,10')->name('join-sound.store');
        Route::delete('join-sound', [VoiceLiveController::class, 'deleteJoinSound'])->middleware('throttle:20,1')->name('join-sound.destroy');
        Route::get('for-game', [VoiceLiveController::class, 'forGame'])->middleware('throttle:30,1')->name('for-game');
    });

    Route::get('calls/current', [CallController::class, 'current'])->middleware(['module:messages', 'throttle:60,1'])->name('calls.current');
    Route::prefix('calls/{call}')->name('calls.')->whereNumber('call')->middleware('module:messages')->group(function () {
        Route::post('join', [CallController::class, 'join'])->middleware('throttle:30,1')->name('join');
        Route::post('decline', [CallController::class, 'decline'])->name('decline');
        Route::post('leave', [CallController::class, 'leave'])->name('leave');
    });

    // ШІ-редактор повідомлень (кнопка ✨ у полі вводу).
    Route::post('ai/rewrite', [AiController::class, 'rewrite'])->middleware('throttle:30,1')->name('ai.rewrite');

    Route::prefix('hub')->name('hub.')->middleware('module:messages')->group(function () {
        Route::get('/', [ChatHubController::class, 'show'])->name('index');
        Route::get('data', [ChatHubController::class, 'data'])->middleware('throttle:120,1')->name('data');
        Route::get('spaces/{space}', [ChatHubController::class, 'space'])->middleware('throttle:120,1')->name('space');
        Route::get('sections', [ChatHubController::class, 'sections'])->middleware('throttle:60,1')->name('sections');
        Route::get('{space}', [ChatHubController::class, 'show'])->where('space', '[a-z]+-\\d+|dm')->name('show');
    });
    Route::prefix('messages')->name('messages.')->middleware('module:messages')->group(function () {
        Route::get('/', [MessengerController::class, 'index'])->name('index');
        Route::get('contacts', [MessengerController::class, 'contacts'])->name('contacts');
        Route::get('stickers', [MessageController::class, 'stickers'])->name('stickers');
        Route::get('saved', [MessengerController::class, 'saved'])->name('saved');
        Route::get('reminders', [MessageReminderController::class, 'index'])->name('reminders');
        Route::delete('reminders/{reminder}', [MessageReminderController::class, 'destroy'])->whereNumber('reminder')->name('reminders.destroy');
        Route::get('cards', [MessageController::class, 'cards'])->middleware('throttle:60,1')->name('cards');
        Route::get('attachments/{attachment}', [MessageController::class, 'download'])->whereNumber('attachment')->name('attachments.download');
        Route::get('attachments/{attachment}/once', [ChatExtrasController::class, 'once'])->whereNumber('attachment')->middleware('throttle:30,1')->name('attachments.once');
        Route::get('attachments/{attachment}/preview', [ChatToolsController::class, 'preview'])->whereNumber('attachment')->middleware('throttle:120,1')->name('attachments.preview');
        Route::get('with/{user}', [MessengerController::class, 'direct'])->name('direct');
        Route::post('groups', [MessengerController::class, 'storeGroup'])->middleware('throttle:10,1')->name('groups.store');

        Route::whereNumber(['conversation', 'message'])->group(function () {
            Route::get('{conversation}', [MessengerController::class, 'show'])->missing(fn () => abort(403, MessengerController::CLOSED))->name('show');
            Route::get('{conversation}/history', [MessengerController::class, 'history'])->name('history');
            Route::post('{conversation}/request', [MessageRequestController::class, 'accept'])->name('request.accept');
            Route::delete('{conversation}/request', [MessageRequestController::class, 'destroy'])->name('request.destroy');
            Route::post('{conversation}/request/block', [MessageRequestController::class, 'block'])->name('request.block');
            Route::get('{conversation}/day', [MessengerController::class, 'day'])->middleware('throttle:60,1')->name('day');
            Route::get('{conversation}/around/{message}', [MessengerController::class, 'around'])->withoutScopedBindings()->middleware('throttle:60,1')->missing(fn () => abort(404, MessengerController::CLOSED))->name('around');
            Route::post('{conversation}/messages/{message}/remind', [MessageReminderController::class, 'store'])->middleware('throttle:30,1')->name('remind');
            Route::get('{conversation}/catch-up', [MessengerController::class, 'catchUp'])->middleware('throttle:60,1')->name('catch-up');
            Route::post('{conversation}', [MessageController::class, 'store'])->middleware(['throttle:60,1', 'once'])->name('store');
            Route::post('{conversation}/settings', [MessengerController::class, 'update'])->name('update');
            Route::post('{conversation}/read', [MessengerController::class, 'read'])->name('read');
            Route::post('{conversation}/mute', [MessengerController::class, 'mute'])->name('mute');
            Route::post('{conversation}/pin', [MessengerController::class, 'pin'])->name('pin');
            Route::put('{conversation}/sound', [MessengerController::class, 'sound'])->name('sound');
            Route::post('{conversation}/unread', [MessengerController::class, 'markUnread'])->name('unread');
            Route::post('{conversation}/slow', [MessengerController::class, 'slow'])->name('slow');
            Route::post('{conversation}/automod', [MessengerController::class, 'automod'])->name('automod');
            Route::post('{conversation}/members/{user}/role', [MessengerController::class, 'memberRole'])->name('members.role');
            Route::get('exports/{export}', [ChatExportController::class, 'download'])->whereNumber('export')->middleware('throttle:20,1')->name('exports.download');
            Route::get('{conversation}/exports', [ChatExportController::class, 'index'])->whereNumber('conversation')->middleware('throttle:60,1')->name('exports');
            Route::post('{conversation}/exports', [ChatExportController::class, 'store'])->whereNumber('conversation')->middleware('throttle:10,1')->name('exports.store');
            Route::get('{conversation}/shared', [ChatToolsController::class, 'shared'])->middleware('throttle:120,1')->name('shared');
            Route::post('{conversation}/members/{user}/restrict', [ChatToolsController::class, 'restrict'])->name('members.restrict');
            Route::delete('{conversation}/members/{user}/restrict', [ChatToolsController::class, 'lift'])->name('members.lift');
            Route::post('{conversation}/background', [ChatToolsController::class, 'background'])->middleware('throttle:30,1')->name('background');
            Route::get('{conversation}/bots', [ChatBotController::class, 'index'])->name('bots.index');
            // Боти розробників: команди «/» і кнопки під повідомленнями.
            Route::put('{conversation}/bot', [Bots\BotController::class, 'direct'])->middleware('throttle:20,1')->name('bot.direct');
            Route::get('{conversation}/commands', [Bots\BotController::class, 'commands'])->middleware('throttle:120,1')->name('commands');
            Route::post('{conversation}/commands/{command}', [Bots\BotController::class, 'run'])->whereNumber('command')->middleware('throttle:30,1')->name('commands.run');
            Route::post('components/{message}', [Bots\BotController::class, 'component'])->whereNumber('message')->middleware('throttle:60,1')->name('components');
            Route::put('{conversation}/bots/ai', [ChatBotController::class, 'ai'])->middleware('throttle:30,1')->name('bots.ai');
            Route::post('{conversation}/ai/summary', [AiController::class, 'summary'])->middleware('throttle:20,1')->name('ai.summary');
            Route::put('{conversation}/bots/welcome', [ChatBotController::class, 'welcome'])->middleware('throttle:30,1')->name('bots.welcome');
            Route::post('{conversation}/bots/posts', [ChatBotController::class, 'store'])->middleware('throttle:30,1')->name('bots.store');
            Route::patch('{conversation}/bots/posts/{automation}', [ChatBotController::class, 'update'])->whereNumber('automation')->name('bots.update');
            Route::delete('{conversation}/bots/posts/{automation}', [ChatBotController::class, 'destroy'])->whereNumber('automation')->name('bots.destroy');
            Route::post('{conversation}/receipts', [MessengerController::class, 'receipts'])->name('receipts');
            Route::put('folders/mute', [MessengerController::class, 'folderMute'])->name('folders.mute');
            Route::put('{conversation}/folder', [MessengerController::class, 'folder'])->name('folder');
            Route::post('{conversation}/members', [MessengerController::class, 'addMembers'])->name('members.store');
            Route::delete('{conversation}/members/{user}', [MessengerController::class, 'removeMember'])->name('members.destroy');
            Route::patch('{conversation}/messages/{message}', [MessageController::class, 'update'])->name('messages.update');
            Route::delete('{conversation}/messages/{message}', [MessageController::class, 'destroy'])->name('messages.destroy');
            Route::post('{conversation}/messages/{message}/report', [MessageController::class, 'report'])->middleware('throttle:20,1')->name('messages.report');
            Route::post('{conversation}/messages/{message}/ban-guest', [GuestBanController::class, 'store'])->middleware('throttle:20,1')->name('messages.ban-guest');
            Route::post('{conversation}/forward', [MessageBatchController::class, 'forward'])->middleware('throttle:15,1')->name('messages.batch.forward');
            Route::post('{conversation}/delete', [MessageBatchController::class, 'destroy'])->middleware('throttle:15,1')->name('messages.batch.destroy');
            Route::post('{conversation}/messages/{message}/forward', [MessageController::class, 'forward'])->middleware('throttle:30,1')->name('messages.forward');
            Route::post('{conversation}/messages/{message}/favorite', [MessageController::class, 'favorite'])->name('messages.favorite');
            Route::get('{conversation}/messages/{message}/reactions', [MessageController::class, 'reactors'])->middleware('throttle:60,1')->name('messages.reactors');
            Route::post('{conversation}/messages/{message}/react', [MessageController::class, 'react'])->middleware('throttle:60,1')->name('messages.react');
            Route::get('{conversation}/call-plans/events', [CallPlanController::class, 'events'])->middleware('throttle:60,1')->name('call-plans.events');
            Route::post('{conversation}/call-plans', [CallPlanController::class, 'store'])->middleware('throttle:10,1')->name('call-plans.store');
            Route::patch('{conversation}/messages/{message}/call-plan', [CallPlanController::class, 'update'])->middleware('throttle:20,1')->name('call-plans.update');
            Route::delete('{conversation}/messages/{message}/call-plan', [CallPlanController::class, 'destroy'])->middleware('throttle:20,1')->name('call-plans.destroy');
            Route::post('{conversation}/messages/{message}/call-plan', [CallPlanController::class, 'answer'])->middleware('throttle:60,1')->name('call-plans.answer');
            Route::post('{conversation}/time-polls', [TimePollController::class, 'store'])->middleware('throttle:10,1')->name('time-polls.store');
            Route::post('{conversation}/messages/{message}/time-poll', [TimePollController::class, 'answer'])->middleware('throttle:60,1')->name('time-polls.answer');
            Route::post('{conversation}/messages/{message}/time-poll/decide', [TimePollController::class, 'decide'])->middleware('throttle:20,1')->name('time-polls.decide');
            Route::delete('{conversation}/messages/{message}/time-poll', [TimePollController::class, 'destroy'])->middleware('throttle:20,1')->name('time-polls.destroy');
            Route::post('{conversation}/polls', [MessageController::class, 'poll'])->middleware('throttle:10,1')->name('messages.poll');
            Route::post('{conversation}/messages/{message}/vote', [MessageController::class, 'vote'])->middleware('throttle:60,1')->name('messages.vote');
            Route::post('{conversation}/messages/{message}/close-poll', [MessageController::class, 'closePoll'])->middleware('throttle:20,1')->name('messages.close-poll');
            // Гілки в групах, закріплені повідомлення, особиста нотатка до бесіди.
            Route::get('{conversation}/messages/{message}/thread', [ChatExtrasController::class, 'thread'])->name('thread');
            Route::post('{conversation}/messages/{message}/transcribe', [ChatExtrasController::class, 'transcribe'])->middleware('throttle:20,1')->name('messages.transcribe');
            Route::post('{conversation}/messages/{message}/thread', [ChatExtrasController::class, 'reply'])->middleware('throttle:60,1')->name('thread.reply');
            Route::post('{conversation}/messages/{message}/pin', [ChatExtrasController::class, 'pin'])->middleware('throttle:30,1')->name('messages.pin');
            Route::put('{conversation}/note', [ChatExtrasController::class, 'note'])->middleware('throttle:30,1')->name('note');
            // Група 9: міні-ігри, ШІ-підказки, серія з другом, пошук (і по голосових).
            Route::post('{conversation}/games', [ChatFunController::class, 'game'])->middleware('throttle:10,1')->name('games.store');
            Route::post('{conversation}/messages/{message}/game', [ChatFunController::class, 'move'])->middleware('throttle:60,1')->name('games.move');
            Route::get('{conversation}/replies', [ChatFunController::class, 'replies'])->middleware('throttle:30,1')->name('replies');
            Route::get('{conversation}/streak', [ChatFunController::class, 'streak'])->middleware('throttle:60,1')->name('streak');
            Route::get('{conversation}/search', [ChatFunController::class, 'search'])->middleware('throttle:30,1')->name('search');
            // Дзвінки в бесіді (звук — через LiveKit).
            Route::get('{conversation}/call', [CallController::class, 'show'])->name('call.show');
            Route::post('{conversation}/call', [CallController::class, 'start'])->middleware('throttle:20,1')->name('call.start');
        });
    });

    // Стікери й емодзі сім'ї, клану, сервера.
    Route::prefix('stickers/group/{type}/{id}')->name('stickers.group.')->whereIn('type', GroupStickers::OWNERS)->whereNumber('id')->middleware('module:messages')->group(function () {
        Route::get('/', [GroupStickerController::class, 'show'])->name('show');
        Route::post('/', [GroupStickerController::class, 'upload'])->middleware('throttle:10,1')->name('upload');
        Route::patch('{sticker}', [GroupStickerController::class, 'update'])->whereNumber('sticker')->name('update');
        Route::delete('{sticker}', [GroupStickerController::class, 'destroy'])->whereNumber('sticker')->name('destroy');
    });

    Route::middleware('module:communities')->group(function () {
        Route::post('communities', [CommunityController::class, 'store'])->middleware('throttle:10,1')->name('communities.store');
        Route::get('community-templates', [CommunityController::class, 'templates'])->name('communities.templates');
        Route::get('community-season', [CommunityGrowthController::class, 'season'])->name('communities.season');

        Route::prefix('c/{community}')->name('communities.')->group(function () {
            Route::get('/', [CommunityController::class, 'show'])->name('show');
            Route::get('hub', [CommunityHubController::class, 'hub'])->name('hub');
            Route::get('calendar', [CommunityHubController::class, 'calendar'])->name('calendar');
            Route::post('events', [CommunityHubController::class, 'storeEvent'])->middleware('throttle:20,1')->name('events.store');
            Route::delete('events/{event}', [CommunityHubController::class, 'destroyEvent'])->whereNumber('event')->withoutScopedBindings()->name('events.destroy');
            Route::post('events/{event}/rsvp', [CommunityHubController::class, 'rsvp'])->whereNumber('event')->withoutScopedBindings()->name('events.rsvp');
            Route::get('events/{event}/attendees', [CommunityHubController::class, 'attendees'])->whereNumber('event')->withoutScopedBindings()->name('events.attendees');
            // Офлайн-зустрічі (група 15): QR-квиток, відмітка на вході, гості, альбом.
            Route::get('events/{event}/meetup', [CommunityMeetupController::class, 'show'])->whereNumber('event')->withoutScopedBindings()->name('meetup.show');
            Route::post('events/{event}/meetup/register', [CommunityMeetupController::class, 'register'])->whereNumber('event')->withoutScopedBindings()->middleware('throttle:20,1')->name('meetup.register');
            Route::delete('events/{event}/meetup/register', [CommunityMeetupController::class, 'cancel'])->whereNumber('event')->withoutScopedBindings()->name('meetup.cancel');
            Route::post('events/{event}/meetup/check-in', [CommunityMeetupController::class, 'checkIn'])->whereNumber('event')->withoutScopedBindings()->middleware('throttle:240,1')->name('meetup.check-in');
            Route::post('events/{event}/meetup/album', [CommunityMeetupController::class, 'album'])->whereNumber('event')->withoutScopedBindings()->middleware('throttle:10,1')->name('meetup.album');
            Route::get('events/{event}/stories', [CommunityHubController::class, 'eventStories'])->whereNumber('event')->withoutScopedBindings()->name('events.stories');
            Route::post('events/{event}/stories', [CommunityHubController::class, 'storeEventStory'])->whereNumber('event')->withoutScopedBindings()->middleware('throttle:20,1')->name('events.stories.store');
            // Живі вікторини (№225).
            Route::get('quiz', [CommunityQuizController::class, 'show'])->name('quiz.show');
            Route::post('quiz', [CommunityQuizController::class, 'store'])->middleware('throttle:20,1')->name('quiz.store');
            Route::post('quiz/{quiz}/advance', [CommunityQuizController::class, 'advance'])->whereNumber('quiz')->withoutScopedBindings()->middleware('throttle:120,1')->name('quiz.advance');
            Route::post('quiz/{quiz}/answer', [CommunityQuizController::class, 'answer'])->whereNumber('quiz')->withoutScopedBindings()->middleware('throttle:120,1')->name('quiz.answer');
            // AMA (група 15): питання заздалегідь, голоси, закріплені відповіді.
            Route::get('roles', [CommunityGrowthController::class, 'roles'])->name('roles.index');
            Route::put('roles/mine', [CommunityGrowthController::class, 'saveMine'])->middleware('throttle:30,1')->name('roles.mine');
            Route::post('roles', [CommunityGrowthController::class, 'storeRole'])->middleware('throttle:30,1')->name('roles.store');
            Route::post('roles/{role}/assign', [CommunityGrowthController::class, 'assign'])->whereNumber('role')->withoutScopedBindings()->middleware('throttle:120,1')->name('roles.assign');
            Route::put('roles/{role}', [CommunityGrowthController::class, 'updateRole'])->whereNumber('role')->withoutScopedBindings()->middleware('throttle:30,1')->name('roles.update');
            Route::delete('roles/{role}', [CommunityGrowthController::class, 'destroyRole'])->whereNumber('role')->withoutScopedBindings()->name('roles.destroy');
            Route::get('insights', [CommunityGrowthController::class, 'insights'])->name('insights');
            Route::get('partners', [CommunityGrowthController::class, 'partners'])->name('partners.index');
            Route::post('partners', [CommunityGrowthController::class, 'proposePartner'])->middleware('throttle:10,1')->name('partners.store');
            Route::post('partners/{partnership}/accept', [CommunityGrowthController::class, 'acceptPartner'])->whereNumber('partnership')->withoutScopedBindings()->name('partners.accept');
            Route::delete('partners/{partnership}', [CommunityGrowthController::class, 'destroyPartner'])->whereNumber('partnership')->withoutScopedBindings()->name('partners.destroy');
            Route::get('ama', [CommunityAmaController::class, 'index'])->name('ama.index');
            Route::post('ama', [CommunityAmaController::class, 'store'])->middleware('throttle:10,1')->name('ama.store');
            Route::put('ama/{ama}/status', [CommunityAmaController::class, 'status'])->whereNumber('ama')->withoutScopedBindings()->name('ama.status');
            Route::post('ama/{ama}/questions', [CommunityAmaController::class, 'ask'])->whereNumber('ama')->withoutScopedBindings()->middleware('throttle:20,1')->name('ama.ask');
            Route::post('ama/{ama}/questions/{question}/vote', [CommunityAmaController::class, 'vote'])->whereNumber(['ama', 'question'])->withoutScopedBindings()->middleware('throttle:120,1')->name('ama.vote');
            Route::post('ama/{ama}/questions/{question}/answer', [CommunityAmaController::class, 'answer'])->whereNumber(['ama', 'question'])->withoutScopedBindings()->middleware('throttle:60,1')->name('ama.answer');
            Route::delete('ama/{ama}/questions/{question}', [CommunityAmaController::class, 'destroy'])->whereNumber(['ama', 'question'])->withoutScopedBindings()->name('ama.destroy');
            Route::get('stickers', [CommunityStickerController::class, 'show'])->name('stickers');
            Route::post('stickers', [CommunityStickerController::class, 'upload'])->middleware('throttle:10,1')->name('stickers.upload');
            Route::delete('stickers/{sticker}', [CommunityStickerController::class, 'destroy'])->whereNumber('sticker')->withoutScopedBindings()->name('stickers.destroy');
            // Файлообмінник: список, завантаження, доступ (T151).
            Route::get('files', [CommunityFileController::class, 'index'])->name('files.index');
            Route::post('files', [CommunityFileController::class, 'store'])->middleware('throttle:20,1')->name('files.store');
            Route::put('files/settings', [CommunityFileController::class, 'settings'])->middleware('throttle:30,1')->name('files.settings');
            Route::put('files/person', [CommunityFileController::class, 'person'])->middleware('throttle:30,1')->name('files.person');
            Route::post('files/{file}', [CommunityFileController::class, 'update'])->whereNumber('file')->withoutScopedBindings()->middleware('throttle:20,1')->name('files.update');
            Route::delete('files/{file}', [CommunityFileController::class, 'destroy'])->whereNumber('file')->withoutScopedBindings()->name('files.destroy');
            Route::put('files/{file}/access', [CommunityFileController::class, 'access'])->whereNumber('file')->withoutScopedBindings()->middleware('throttle:60,1')->name('files.access');
            Route::get('files/{file}/download', [CommunityFileController::class, 'download'])->whereNumber('file')->withoutScopedBindings()->middleware('throttle:60,1')->name('files.download');
            Route::get('wiki', [CommunityHubController::class, 'wikiIndex'])->name('wiki.index');
            Route::post('wiki', [CommunityHubController::class, 'wikiSave'])->middleware('throttle:30,1')->name('wiki.save');
            Route::get('wiki/{slug}', [CommunityHubController::class, 'wikiShow'])->name('wiki.show');
            Route::delete('wiki/{slug}', [CommunityHubController::class, 'wikiDestroy'])->name('wiki.destroy');
            Route::post('wiki/{slug}/revert/{revision}', [CommunityHubController::class, 'wikiRevert'])->whereNumber('revision')->name('wiki.revert');
            Route::post('points/{user:id}', [CommunityHubController::class, 'grantPoints'])->whereNumber('user')->withoutScopedBindings()->name('points.grant');
            Route::delete('/', [CommunityController::class, 'destroy'])->name('destroy');
            // Канали спільноти (текстові, «Оголошення», голосові) — як у Discord.
            Route::get('channels', [CommunityChannelController::class, 'index'])->name('channels.index');
            Route::post('channels', [CommunityChannelController::class, 'store'])->middleware('throttle:30,1')->name('channels.store');
            Route::put('channels/order', [CommunityChannelController::class, 'reorder'])->name('channels.order');
            Route::get('channels/members', [CommunityChannelController::class, 'members'])->middleware('throttle:60,1')->name('channels.members');
            Route::get('channels/{channel}', [CommunityChannelController::class, 'show'])->whereNumber('channel')->name('channels.show');
            Route::patch('channels/{channel}', [CommunityChannelController::class, 'update'])->whereNumber('channel')->name('channels.update');
            Route::delete('channels/{channel}', [CommunityChannelController::class, 'destroy'])->whereNumber('channel')->name('channels.destroy');
            // Форум-канали: теми з відповідями; вибір ролі за реакцією.
            Route::get('channels/{channel}/topics', [CommunityForumController::class, 'index'])->whereNumber('channel')->name('topics.index');
            Route::post('channels/{channel}/topics', [CommunityForumController::class, 'store'])->whereNumber('channel')->middleware('throttle:10,1')->name('topics.store');
            Route::get('channels/{channel}/topics/{topic}', [CommunityForumController::class, 'show'])->whereNumber(['channel', 'topic'])->withoutScopedBindings()->name('topics.show');
            Route::patch('channels/{channel}/topics/{topic}', [CommunityForumController::class, 'update'])->whereNumber(['channel', 'topic'])->withoutScopedBindings()->name('topics.update');
            Route::delete('channels/{channel}/topics/{topic}', [CommunityForumController::class, 'destroy'])->whereNumber(['channel', 'topic'])->withoutScopedBindings()->name('topics.destroy');
            Route::post('channels/{channel}/topics/{topic}/replies', [CommunityForumController::class, 'reply'])->whereNumber(['channel', 'topic'])->withoutScopedBindings()->middleware('throttle:30,1')->name('topics.reply');
            Route::delete('channels/{channel}/topics/{topic}/replies/{reply}', [CommunityForumController::class, 'destroyReply'])->whereNumber(['channel', 'topic', 'reply'])->withoutScopedBindings()->name('topics.replies.destroy');
            Route::post('channels/{channel}/role-pick', [CommunityChannelController::class, 'rolePick'])->whereNumber('channel')->middleware('throttle:10,1')->name('channels.role-pick');
            Route::post('channel-categories', [CommunityChannelController::class, 'storeCategory'])->middleware('throttle:30,1')->name('channels.categories.store');
            Route::patch('channel-categories/{category}', [CommunityChannelController::class, 'updateCategory'])->whereNumber('category')->name('channels.categories.update');
            Route::delete('channel-categories/{category}', [CommunityChannelController::class, 'destroyCategory'])->whereNumber('category')->name('channels.categories.destroy');
            Route::get('settings', [CommunityController::class, 'edit'])->name('edit');
            Route::patch('settings', [CommunityController::class, 'update'])->name('update');
            Route::patch('settings/rules', [CommunityController::class, 'updateRules'])->name('rules.update');
            Route::put('settings/jar', [CommunityController::class, 'updateJar'])->name('jar.update');
            Route::put('settings/access', [CommunityController::class, 'updateAccess'])->name('access.update');
            Route::post('ai/description', [AiController::class, 'description'])->middleware('throttle:10,1')->name('ai.description');
            Route::get('rules', [CommunityController::class, 'page'])->defaults('page', 'rules')->name('rules');
            Route::get('handbook', [CommunityController::class, 'page'])->defaults('page', 'handbook')->name('handbook');
            Route::post('queue/{post}', [CommunityController::class, 'approvePost'])->whereNumber('post')->name('queue.approve');
            Route::delete('queue/{post}', [CommunityController::class, 'rejectPost'])->whereNumber('post')->name('queue.reject');
            Route::put('raid', [CommunityMemberController::class, 'raid'])->middleware('throttle:20,1')->name('raid');
            Route::delete('raid/newcomers', [CommunityMemberController::class, 'clean'])->middleware('throttle:10,1')->name('raid.clean');
            Route::patch('members/{user}/title', [CommunityMemberController::class, 'title'])->name('members.title');
            Route::post('images/{field}', [CommunityController::class, 'updateImage'])->whereIn('field', ['avatar', 'cover'])->name('image');
            Route::post('join', [CommunityController::class, 'join'])->middleware('throttle:60,1')->name('join');
            Route::post('rules/accept', [CommunityController::class, 'acceptRules'])->middleware('throttle:30,1')->name('rules.accept');
            Route::get('log', [CommunityController::class, 'log'])->name('log');
            Route::post('invite-link', [InviteLinkController::class, 'community'])->middleware('throttle:20,1')->name('invite-link');
            Route::delete('join', [CommunityController::class, 'leave'])->name('leave');

            Route::get('photos', [PhotoController::class, 'community'])->middleware('module:photos')->name('photos');
            Route::get('members', [CommunityMemberController::class, 'index'])->name('members');
            Route::post('members/{user}/approve', [CommunityMemberController::class, 'approve'])->name('members.approve');
            Route::delete('members/{user}/request', [CommunityMemberController::class, 'decline'])->name('members.decline');
            Route::patch('members/{user}', [CommunityMemberController::class, 'role'])->name('members.role');
            Route::delete('members/{user}', [CommunityMemberController::class, 'destroy'])->name('members.destroy');
        });
    });

    Route::middleware('module:photos')->group(function () {
        Route::get('photos', [PhotoController::class, 'index'])->name('photos.index');
        Route::get('photos/u/{user}', [PhotoController::class, 'user'])->name('photos.user');
        Route::post('photos/upload', [PhotoController::class, 'quickUpload'])->middleware('throttle:30,1')->name('photos.quick-upload');
        Route::post('photos/sort', [PhotoController::class, 'sort'])->middleware('throttle:6,1')->name('photos.sort');
        Route::post('photos/sort/apply', [PhotoController::class, 'applySort'])->middleware('throttle:20,1')->name('photos.sort.apply');
        Route::put('photos/signature', [PhotoController::class, 'signature'])->middleware('throttle:30,1')->name('photos.signature');
        Route::get('photos/duplicates', [PhotoController::class, 'duplicates'])->middleware('throttle:10,1')->name('photos.duplicates');
        Route::get('photos/map', [PhotoController::class, 'memoriesMap'])->name('photos.map');
        Route::get('screenshots', [ScreenshotController::class, 'index'])->name('screenshots');
        Route::post('albums', [PhotoAlbumController::class, 'store'])->middleware('throttle:20,1')->name('albums.store');

        Route::whereNumber(['album', 'photo'])->group(function () {
            Route::get('albums/{album}', [PhotoAlbumController::class, 'show'])->name('albums.show');
            Route::get('albums/{album}/slides', [PhotoAlbumController::class, 'slides'])->middleware('throttle:60,1')->name('albums.slides');
            Route::patch('albums/{album}', [PhotoAlbumController::class, 'update'])->name('albums.update');
            Route::delete('albums/{album}', [PhotoAlbumController::class, 'destroy'])->name('albums.destroy');
            Route::post('albums/{album}/photos', [PhotoAlbumController::class, 'upload'])->middleware('throttle:30,1')->name('albums.upload');
            Route::post('albums/{album}/contributors', [PhotoAlbumController::class, 'storeContributor'])->middleware('throttle:30,1')->name('albums.contributors.store');
            Route::delete('albums/{album}/contributors/{user}', [PhotoAlbumController::class, 'destroyContributor'])->name('albums.contributors.destroy');

            Route::get('photos/{photo}', [PhotoController::class, 'show'])->name('photos.show');
            Route::get('photos/{photo}/clean', [PhotoController::class, 'clean'])->middleware('throttle:30,1')->name('photos.clean');
            Route::post('photos/{photo}/tags', [PhotoController::class, 'tag'])->middleware('throttle:30,1')->name('photos.tags.store');
            Route::delete('photos/{photo}/tags/{user}', [PhotoController::class, 'untag'])->name('photos.tags.destroy');
            Route::patch('photos/{photo}', [PhotoController::class, 'update'])->name('photos.update');
            Route::delete('photos/{photo}', [PhotoController::class, 'destroy'])->name('photos.destroy');
            Route::post('photos/{photo}/cover', [PhotoController::class, 'cover'])->name('photos.cover');
            Route::post('photos/{photo}/like', [PhotoController::class, 'like'])->middleware('throttle:120,1')->name('photos.like');
            Route::get('photos/{photo}/comments', [PhotoController::class, 'comments'])->name('photos.comments.index');
            Route::post('photos/{photo}/comments', [PhotoController::class, 'comment'])->middleware('throttle:30,1')->name('photos.comments.store');
        });
    });

    Route::prefix('music')->middleware('module:music')->group(function () {
        // Розділ у стилі Apple Music: Головна, Нове, Радіо, Медіатека, Пошук.
        Route::get('/', [MusicHubController::class, 'home'])->name('music.index');
        Route::get('new', [MusicHubController::class, 'newest'])->name('music.new');
        // «Вгадай пісню».
        Route::get('quiz', [QuizController::class, 'music'])->name('music.quiz');
        Route::post('quiz', [QuizController::class, 'musicStart'])->middleware('throttle:20,1')->name('music.quiz.start');
        Route::post('quiz/{round}', [QuizController::class, 'musicAnswer'])->whereUuid('round')->middleware('throttle:120,1')->name('music.quiz.answer');
        Route::get('radio', [MusicHubController::class, 'radio'])->name('music.radio');
        Route::get('library', [MusicHubController::class, 'library'])->name('music.library');
        Route::post('library/sections', [MusicHubController::class, 'sections'])->name('music.library.sections');
        Route::get('library/{section}', [MusicHubController::class, 'librarySection'])->where('section', '[a-z]+')->name('music.library.section');
        Route::get('artist', [MusicHubController::class, 'artist'])->name('music.artist');
        Route::get('artist/info', [MusicHubController::class, 'artistInfo'])->middleware('throttle:60,1')->name('music.artist.info');
        Route::get('album', [MusicHubController::class, 'album'])->name('music.album');
        Route::get('mix/{key}', [MusicHubController::class, 'mix'])->where('key', '[a-z]+')->name('music.mix');
        Route::get('mood/{key}', [MusicHubController::class, 'mood'])->where('key', '[a-z]+')->name('music.mood');
        Route::get('tracks/{track}/moods', [MusicHubController::class, 'trackMoodsShow'])->whereNumber('track')->name('tracks.moods');
        Route::post('tracks/{track}/moods', [MusicHubController::class, 'voteMood'])->whereNumber('track')->middleware('throttle:60,1')->name('tracks.moods.vote');
        Route::get('genre', [MusicHubController::class, 'genre'])->name('music.genre');
        Route::get('charts', [MusicHubController::class, 'charts'])->name('music.charts');
        Route::get('replay/{year?}', [MusicHubController::class, 'replay'])->whereNumber('year')->name('music.replay');
        Route::get('station', [MusicHubController::class, 'station'])->middleware('throttle:120,1')->name('music.station');
        Route::get('playlists/mine', [MusicHubController::class, 'myPlaylists'])->name('music.playlists.mine');
        Route::get('menu-covers', [MusicHubController::class, 'menuCovers'])->middleware('throttle:60,1')->name('music.menu-covers');
        Route::post('tracks/{track}/favorite', [MusicHubController::class, 'favorite'])->whereNumber('track')->name('tracks.favorite');
        Route::delete('tracks/{track}/favorite', [MusicHubController::class, 'unfavorite'])->whereNumber('track')->name('tracks.unfavorite');
        Route::get('u/{user}', [MusicController::class, 'user'])->name('music.user');
        Route::get('search', [MusicController::class, 'search'])->middleware('throttle:120,1')->name('music.search');
        Route::post('now-playing', [NowPlayingController::class, 'store'])->middleware('throttle:60,1')->name('music.now-playing');
        Route::delete('now-playing', [NowPlayingController::class, 'destroy'])->name('music.now-playing.destroy');
        // GameCon Connect: пристрої користувача бачать, що грає на іншому, і керують ним.
        Route::post('connect/heartbeat', [MusicConnectController::class, 'heartbeat'])->middleware('throttle:music-connect')->name('music.connect.heartbeat');
        Route::get('connect/resume', [MusicConnectController::class, 'resume'])->middleware('throttle:30,1')->name('music.connect.resume');
        Route::delete('connect/resume', [MusicConnectController::class, 'forget'])->middleware('throttle:30,1')->name('music.connect.forget');
        Route::post('connect/command', [MusicConnectController::class, 'command'])->middleware('throttle:60,1')->name('music.connect.command');

        Route::post('tracks', [TrackController::class, 'store'])->middleware('throttle:60,1')->name('tracks.store');
        // «Завантажити за посиланням»: файл завантажує сервер у фоні (ImportTrackFromUrl).
        Route::post('tracks/import', [TrackImportController::class, 'store'])->middleware('throttle:10,1')->name('tracks.import');
        Route::get('imports', [TrackImportController::class, 'index'])->name('music.imports.index');
        Route::delete('imports/{import}', [TrackImportController::class, 'destroy'])->whereNumber('import')->name('music.imports.destroy');
        Route::post('together', [ListenPartyController::class, 'store'])->middleware('throttle:10,1')->name('listen.store');
        Route::match(['get', 'put'], 'jam', [ListenPartyController::class, 'jamPrefs'])->middleware('throttle:30,1')->name('listen.jam');
        // Кімнати «Слухати разом» для сім’ї, клану, спільноти чи друзів.
        Route::get('rooms', [ListenRoomController::class, 'index'])->name('music.rooms');
        Route::post('rooms', [ListenRoomController::class, 'store'])->middleware('throttle:10,1')->name('music.rooms.store');
        Route::get('rooms/{type}/{id}', [ListenRoomController::class, 'group'])->whereIn('type', ['family', 'clan', 'community'])->whereNumber('id')->name('music.rooms.group');
        Route::put('rooms/{type}/{id}/policy', [ListenRoomController::class, 'policy'])->whereIn('type', ['family', 'clan', 'community'])->whereNumber('id')->name('music.rooms.policy');
        Route::get('playlists/groups', [PlaylistController::class, 'groups'])->name('playlists.groups');
        Route::get('playlists/of/{scope}/{id}', [PlaylistController::class, 'ofGroup'])->whereIn('scope', PlaylistShare::SCOPES)->whereNumber('id')->middleware('throttle:60,1')->name('playlists.of');
        Route::post('playlists/{playlist}/groups', [PlaylistController::class, 'shareGroup'])->whereNumber('playlist')->middleware('throttle:20,1')->name('playlists.groups.store');
        Route::delete('playlists/groups/{share}', [PlaylistController::class, 'unshareGroup'])->whereNumber('share')->name('playlists.groups.destroy');
        Route::post('playlists', [PlaylistController::class, 'store'])->middleware('throttle:20,1')->name('playlists.store');

        Route::whereNumber(['track', 'playlist'])->group(function () {
            Route::patch('tracks/{track}', [TrackController::class, 'update'])->name('tracks.update');
            Route::delete('tracks/{track}', [TrackController::class, 'destroy'])->name('tracks.destroy');
            Route::get('tracks/{track}/download', [TrackController::class, 'download'])->name('tracks.download');
            Route::get('tracks/{track}/lyrics', [TrackController::class, 'lyrics'])->name('tracks.lyrics');
            Route::get('tracks/{track}/metadata', [TrackController::class, 'metadata'])->middleware('throttle:10,1')->name('tracks.metadata');
            Route::get('lyrics/find', [TrackController::class, 'findLyrics'])->middleware('throttle:60,1')->name('lyrics.find');
            Route::post('tracks/{track}/library', [TrackController::class, 'add'])->name('tracks.add');
            Route::delete('tracks/{track}/library', [TrackController::class, 'remove'])->name('tracks.remove');

            Route::get('playlists/{playlist}', [PlaylistController::class, 'show'])->name('playlists.show');
            Route::post('playlists/{playlist}', [PlaylistController::class, 'update'])->name('playlists.update');
            Route::delete('playlists/{playlist}', [PlaylistController::class, 'destroy'])->name('playlists.destroy');
            Route::post('playlists/{playlist}/tracks/{track}', [PlaylistController::class, 'attach'])->name('playlists.attach');
            Route::delete('playlists/{playlist}/tracks/{track}', [PlaylistController::class, 'detach'])->name('playlists.detach');
            Route::post('playlists/{playlist}/share', [PlaylistController::class, 'share'])->name('playlists.share');
            Route::post('playlists/{playlist}/spotify', [PlaylistController::class, 'importSpotify'])->name('playlists.spotify');
            Route::get('tracks/{track}/similar', [PlaylistController::class, 'similar'])->name('tracks.similar');
        });

        Route::prefix('spotify')->name('spotify.')->group(function () {
            Route::get('connect', [SpotifyController::class, 'connect'])->name('connect');
            Route::patch('/', [SpotifyController::class, 'update'])->name('update');
            Route::delete('/', [SpotifyController::class, 'disconnect'])->name('disconnect');
            Route::middleware('throttle:120,1')->group(function () {
                Route::get('token', [SpotifyController::class, 'token'])->name('token');
                Route::get('search', [SpotifyController::class, 'search'])->name('search');
                Route::get('library/{section}', [SpotifyController::class, 'library'])->name('library');
                Route::get('playlists/{playlist}', [SpotifyController::class, 'playlist'])->name('playlist');
                Route::put('play', [SpotifyController::class, 'play'])->name('play');
            });
        });
    });

    Route::prefix('cinema')->name('cinema.')->middleware('module:cinema')->group(function () {
        Route::get('/', [CinemaController::class, 'index'])->name('index');
        Route::get('week', [CinemaController::class, 'week'])->name('week');
        Route::post('week/{movie}', [CinemaController::class, 'voteWeek'])->middleware('throttle:20,1')->name('week.vote');
        Route::get('my', [CinemaController::class, 'my'])->name('my');
        Route::get('import', [AnimeImportController::class, 'show'])->name('import');
        Route::post('import/preview', [AnimeImportController::class, 'preview'])->middleware('throttle:10,1')->name('import.preview');
        Route::post('import', [AnimeImportController::class, 'store'])->middleware('throttle:10,1')->name('import.store');
        Route::post('import/requests', [AnimeImportController::class, 'requestMissing'])->middleware('throttle:5,1')->name('import.requests');
        Route::get('overview', [CinemaController::class, 'overview'])->name('overview');
        Route::get('for-you', [CinemaController::class, 'forYou'])->middleware('throttle:60,1')->name('for-you');
        Route::get('handoff', [CinemaController::class, 'handoff'])->middleware('throttle:60,1')->name('handoff');
        Route::delete('handoff', [CinemaController::class, 'dismissHandoff'])->name('handoff.dismiss');
        Route::post('{movie}/dismiss', [CinemaController::class, 'dismiss'])->middleware('throttle:60,1')->name('dismiss');
        Route::get('schedule', [CinemaController::class, 'schedule'])->name('schedule');
        Route::get('random', [CinemaController::class, 'random'])->middleware('throttle:60,1')->name('random');
        Route::get('side', [CinemaController::class, 'side'])->name('side');
        Route::get('ten/{user:username}', [CinemaController::class, 'ten'])->name('ten');
        Route::get('waiting', [WaitingController::class, 'index'])->name('waiting');
        Route::get('nights', [MovieNightController::class, 'index'])->name('nights');
        Route::post('nights', [MovieNightController::class, 'store'])->middleware('throttle:10,1')->name('nights.store');
        Route::get('nights/{night}', [MovieNightController::class, 'show'])->whereNumber('night')->name('nights.show');
        Route::post('nights/{night}/vote', [MovieNightController::class, 'vote'])->whereNumber('night')->middleware('throttle:60,1')->name('nights.vote');
        Route::post('nights/{night}/start', [MovieNightController::class, 'start'])->whereNumber('night')->name('nights.start');
        Route::delete('nights/{night}', [MovieNightController::class, 'destroy'])->whereNumber('night')->name('nights.destroy');
        Route::post('{movie}/waiting', [WaitingController::class, 'store'])->middleware('throttle:60,1')->name('waiting.store');
        Route::delete('{movie}/waiting', [WaitingController::class, 'destroy'])->middleware('throttle:60,1')->name('waiting.destroy');
        Route::post('ten', [CinemaController::class, 'toggleTen'])->name('ten.store');
        Route::post('ratings/{user:username}', [CinemaController::class, 'followRatings'])->name('ratings.follow');
        Route::put('playback', [CinemaController::class, 'playback'])->name('playback');
        Route::post('requests', [CinemaController::class, 'requestMovie'])->middleware('throttle:10,1')->name('requests.store');
        Route::get('search', [CinemaController::class, 'search'])->middleware('throttle:120,1')->name('search');
        // «Що подивитися?» — рулетка.
        Route::get('roulette', [MovieRouletteController::class, 'index'])->name('roulette');
        Route::get('roulette/spin', [MovieRouletteController::class, 'spin'])->middleware('throttle:60,1')->name('roulette.spin');
        Route::get('lookup', [CinemaController::class, 'lookup'])->middleware('throttle:10,1')->name('lookup');
        // Добірки фільмів і рецензії.
        Route::get('lists', [MovieListController::class, 'index'])->name('lists.index');
        Route::post('lists', [MovieListController::class, 'store'])->middleware('throttle:20,1')->name('lists.store');
        Route::get('lists/{list}', [MovieListController::class, 'show'])->whereNumber('list')->name('lists.show');
        Route::put('lists/{list}', [MovieListController::class, 'update'])->whereNumber('list')->middleware('throttle:30,1')->name('lists.update');
        Route::delete('lists/{list}', [MovieListController::class, 'destroy'])->whereNumber('list')->name('lists.destroy');
        Route::post('lists/{list}/items', [MovieListController::class, 'item'])->whereNumber('list')->middleware('throttle:60,1')->name('lists.items');
        Route::post('lists/{list}/like', [MovieListController::class, 'like'])->whereNumber('list')->middleware('throttle:60,1')->name('lists.like');
        Route::post('lists/{list}/follow', [MovieListController::class, 'follow'])->whereNumber('list')->middleware('throttle:60,1')->name('lists.follow');
        Route::post('lists/{list}/members', [MovieListController::class, 'addMember'])->whereNumber('list')->middleware('throttle:30,1')->name('lists.members');
        Route::delete('lists/{list}/members/{user:id}', [MovieListController::class, 'removeMember'])->whereNumber(['list', 'user'])->withoutScopedBindings()->name('lists.members.destroy');
        Route::get('lists/{list}/comments', [MovieListController::class, 'comments'])->whereNumber('list')->name('lists.comments');
        Route::post('lists/{list}/comments', [MovieListController::class, 'comment'])->whereNumber('list')->middleware('throttle:20,1')->name('lists.comment');
        Route::delete('lists/{list}/comments/{comment}', [MovieListController::class, 'destroyComment'])->whereNumber(['list', 'comment'])->name('lists.comments.destroy');
        Route::put('lists/{list}/order', [MovieListController::class, 'reorder'])->whereNumber('list')->middleware('throttle:30,1')->name('lists.order');
        Route::get('reviews', [MovieReviewController::class, 'feed'])->name('reviews.feed');
        Route::post('reviews/{review}/like', [MovieReviewController::class, 'like'])->whereNumber('review')->middleware('throttle:60,1')->name('reviews.like');
        Route::get('{movie}/lists', [MovieListController::class, 'forMovie'])->name('lists.for-movie');
        Route::get('{movie}/reviews', [MovieReviewController::class, 'index'])->middleware('throttle:60,1')->name('reviews.index');
        Route::post('{movie}/reviews', [MovieReviewController::class, 'store'])->middleware('throttle:10,1')->name('reviews.store');
        Route::delete('{movie}/reviews', [MovieReviewController::class, 'destroy'])->name('reviews.destroy');
        Route::patch('{movie}/status', [CinemaController::class, 'status'])->middleware('throttle:60,1')->name('status');
        Route::put('{movie}/rating', [CinemaController::class, 'rate'])->middleware('throttle:60,1')->name('rate');
        Route::post('{movie}/started', [CinemaController::class, 'started'])->middleware('throttle:30,1')->name('started');
        Route::put('{movie}/progress', [CinemaController::class, 'progress'])->middleware('throttle:60,1')->name('progress');
        Route::post('{movie}/broken', [CinemaController::class, 'brokenPlayer'])->middleware('throttle:20,1')->name('broken');
        Route::get('{movie}/stream', [CinemaController::class, 'stream'])->middleware('throttle:60,1')->name('stream');
        Route::get('{movie}/episodes', [CinemaController::class, 'episodeList'])->middleware('throttle:60,1')->name('episodes.index');
        Route::post('{movie}/episodes', [CinemaController::class, 'episode'])->middleware('throttle:60,1')->name('episodes');
        // Оцінки й обговорення серій без спойлерів (№271).
        Route::get('{movie}/episodes/{season}/{episode}/talk', [EpisodeTalkController::class, 'show'])->whereNumber(['season', 'episode'])->middleware('throttle:60,1')->name('episodes.talk');
        Route::post('{movie}/episodes/{season}/{episode}/rate', [EpisodeTalkController::class, 'rate'])->whereNumber(['season', 'episode'])->middleware('throttle:60,1')->name('episodes.rate');
        Route::post('{movie}/episodes/{season}/{episode}/comments', [EpisodeTalkController::class, 'comment'])->whereNumber(['season', 'episode'])->middleware('throttle:20,1')->name('episodes.comment');
        Route::delete('{movie}/episodes/{season}/{episode}/comments/{comment}', [EpisodeTalkController::class, 'destroy'])->whereNumber(['season', 'episode', 'comment'])->name('episodes.comment.destroy');
        Route::get('{movie}/episodes/{season}/{episode}/live', [LiveCommentController::class, 'index'])->whereNumber(['season', 'episode'])->middleware('throttle:60,1')->name('episodes.live');
        Route::post('{movie}/episodes/{season}/{episode}/live', [LiveCommentController::class, 'store'])->whereNumber(['season', 'episode'])->middleware('throttle:30,1')->name('episodes.live.store');
        Route::delete('{movie}/episodes/{season}/{episode}/live/{comment}', [LiveCommentController::class, 'destroy'])->whereNumber(['season', 'episode', 'comment'])->name('episodes.live.destroy');
        Route::post('{movie}/soundtrack', [CinemaController::class, 'soundtrack'])->middleware('throttle:30,1')->name('soundtrack.store');
        Route::get('{movie}/comments', [CinemaController::class, 'comments'])->name('comments.index');
        Route::post('{movie}/comments', [CinemaController::class, 'comment'])->middleware('throttle:30,1')->name('comments.store');
        Route::post('{movie}/watch', [WatchPartyController::class, 'store'])->middleware('throttle:10,1')->name('watch.store');
    });

    // Статті: огляди, історії й гайди.
    Route::prefix('articles')->name('articles.')->middleware('module:articles')->group(function () {
        Route::get('/', [ArticleController::class, 'index'])->name('index');
        Route::get('create', [ArticleController::class, 'create'])->name('create');
        Route::post('/', [ArticleController::class, 'store'])->middleware('throttle:10,1')->name('store');
        Route::post('preview/render', [ArticleController::class, 'preview'])->middleware('throttle:60,1')->name('preview');
        Route::post('images', [ArticleController::class, 'image'])->middleware('throttle:30,1')->name('images');
        Route::get('{article}', [ArticleController::class, 'show'])->name('show');
        Route::get('{article}/edit', [ArticleController::class, 'edit'])->name('edit');
        Route::post('{article}', [ArticleController::class, 'update'])->middleware('throttle:20,1')->name('update');
        Route::delete('{article}', [ArticleController::class, 'destroy'])->name('destroy');
    });

    // ПК-програма: бібліотека ігор з лаунчерів, FPS за залізом, «Не турбувати» на час гри.
    Route::prefix('pc')->name('pc.')->group(function () {
        Route::get('/', [PcController::class, 'index'])->name('index');
        Route::get('library', [PcController::class, 'library'])->middleware('module:games')->name('library');
        Route::put('library', [PcController::class, 'syncLibrary'])->middleware(['module:games', 'throttle:20,1'])->name('library.sync');
        Route::delete('library/{device}', [PcController::class, 'forgetComputer'])->whereUuid('device')->middleware(['module:games', 'throttle:20,1'])->name('library.forget');
        Route::post('fps', [PcController::class, 'fps'])->middleware(['module:games', 'throttle:30,1'])->name('fps');
        Route::get('focus', [PcController::class, 'focus'])->name('focus');
        Route::post('focus', [PcController::class, 'setFocus'])->middleware('throttle:30,1')->name('focus.set');
        Route::put('focus/settings', [PcController::class, 'focusSettings'])->middleware('throttle:30,1')->name('focus.settings');
    });

    // Каталог мультиплеєрних ігор.
    Route::prefix('games')->name('games.')->middleware('module:games')->group(function () {
        Route::get('search', [GameController::class, 'search'])->middleware('throttle:120,1')->name('search');
        // «Гра року» спільноти.
        Route::get('awards', [GameAwardsController::class, 'index'])->name('awards');
        Route::get('awards/candidates', [GameAwardsController::class, 'candidates'])->middleware('throttle:120,1')->name('awards.candidates');
        Route::post('awards/vote', [GameAwardsController::class, 'vote'])->middleware('throttle:60,1')->name('awards.vote');
        Route::get('awards/{year}', [GameAwardsController::class, 'index'])->whereNumber('year')->name('awards.year');
        // Трейлери й огляди гравців.
        Route::get('trailers', [GameReviewController::class, 'trailers'])->name('trailers');
        Route::post('reviews/{review}/helpful', [GameReviewController::class, 'helpful'])->whereNumber('review')->middleware('throttle:60,1')->name('reviews.helpful');
        Route::get('{game}/reviews', [GameReviewController::class, 'index'])->middleware('throttle:60,1')->name('reviews');
        Route::post('{game}/reviews', [GameReviewController::class, 'store'])->middleware('throttle:10,1')->name('reviews.store');
        Route::delete('{game}/reviews', [GameReviewController::class, 'destroy'])->name('reviews.destroy');
        // Щоденна вікторина про ігри.
        Route::get('trivia', [QuizController::class, 'trivia'])->name('trivia');
        Route::post('trivia', [QuizController::class, 'triviaSubmit'])->middleware('throttle:20,1')->name('trivia.submit');
        // Роздачі, бажане й знижки, «чи потягне мій ПК».
        Route::get('deals', [GameDealsController::class, 'index'])->name('deals');
        Route::post('deals/subscribe', [GameDealsController::class, 'subscribe'])->name('deals.subscribe');
        Route::get('pc', [GameDealsController::class, 'pcShow'])->name('pc.show');
        // Беклог: «хочу — граю — пройшов — кинув».
        Route::get('steam-import', [SteamImportController::class, 'show'])->middleware('throttle:20,1')->name('steam-import');
        Route::post('steam-import', [SteamImportController::class, 'store'])->middleware('throttle:10,1')->name('steam-import.store');
        Route::get('backlog', [GameBacklogController::class, 'mine'])->name('backlog');
        Route::get('backlog/{user:username}', [GameBacklogController::class, 'show'])->name('backlog.user');
        Route::put('pc', [GameDealsController::class, 'pcSave'])->middleware('throttle:30,1')->name('pc.update');
        Route::get('{game}/prices', [GameDealsController::class, 'prices'])->middleware('throttle:60,1')->name('prices');
        Route::post('{game}/wish', [GameDealsController::class, 'wish'])->middleware('throttle:60,1')->name('wish');
        Route::get('{game}/pc-check', [GameDealsController::class, 'pcCheck'])->middleware('throttle:60,1')->name('pc-check');
        Route::post('{game}/rating', [GameRatingController::class, 'rate'])->middleware('throttle:30,1')->name('rating');
        Route::post('{game}/played', [GameRatingController::class, 'played'])->middleware('throttle:30,1')->name('played');
        Route::put('{game}/backlog', [GameBacklogController::class, 'update'])->middleware('throttle:60,1')->name('backlog.update');
        Route::get('{game}/wallpapers/{index}', [GameWallpaperController::class, 'download'])->whereNumber('index')->middleware('throttle:30,1')->name('wallpapers.download');
        Route::get('{game}/playlists/mine', [GameSoundtrackController::class, 'mine'])->name('playlists.mine');
        Route::post('{game}/playlists', [GameSoundtrackController::class, 'store'])->middleware('throttle:20,1')->name('playlists.store');
        Route::delete('{game}/playlists/{playlist}', [GameSoundtrackController::class, 'destroy'])->whereNumber('playlist')->name('playlists.destroy');
        Route::post('{game}/collections', [GameController::class, 'collections'])->name('collections');
        Route::post('{game}/guides', [GameController::class, 'guide'])->middleware('throttle:20,1')->name('guides.store');
        Route::delete('{game}/guides/{guide}', [GameController::class, 'deleteGuide'])->whereNumber('guide')->name('guides.destroy');
        Route::post('{game}/guides/{guide}/vote', [GameController::class, 'voteGuide'])->whereNumber('guide')->middleware('throttle:60,1')->name('guides.vote');
    });

    // Зал слави: сім’ї місяця й чемпіони ліги.
    Route::get('hall-of-fame', HallOfFameController::class)->name('hall-of-fame');

    // Клани й гільдії мультиплеєрних ігор.
    Route::prefix('clans')->name('clans.')->middleware('module:clans')->group(function () {
        Route::get('create', [ClanController::class, 'create'])->name('create');
        Route::post('/', [ClanController::class, 'store'])->middleware('throttle:10,1')->name('store');
        // Ліга кланів: таблиця сезону; сезони й спірні матчі веде персонал.
        Route::get('following', [ClanFollowController::class, 'index'])->name('following');
        Route::get('league/matches/{match}/comments', [ClanFollowController::class, 'comments'])->whereNumber('match')->name('league.matches.comments');
        Route::post('league/matches/{match}/comments', [ClanFollowController::class, 'comment'])->whereNumber('match')->middleware('throttle:20,1')->name('league.matches.comment');
        Route::get('league', [ClanLeagueController::class, 'index'])->name('league');
        Route::post('league/seasons', [ClanLeagueController::class, 'storeSeason'])->middleware('throttle:10,1')->name('league.seasons.store');
        Route::post('league/seasons/{season}/finish', [ClanLeagueController::class, 'finishSeason'])->whereNumber('season')->name('league.seasons.finish');
        Route::post('league/matches/{match}/resolve', [ClanLeagueController::class, 'resolve'])->whereNumber('match')->name('league.matches.resolve');
        Route::post('league/matches/{match}/predict', [ClanLeagueController::class, 'predict'])->whereNumber('match')->middleware('throttle:60,1')->name('league.matches.predict');
        Route::prefix('{clan}')->group(function () {
            Route::post('league/join', [ClanLeagueController::class, 'join'])->middleware('throttle:10,1')->name('league.join');
            Route::post('league/challenge', [ClanLeagueController::class, 'challenge'])->middleware('throttle:20,1')->name('league.challenge');
            Route::post('league/matches/{match}/report', [ClanLeagueController::class, 'report'])->whereNumber('match')->middleware('throttle:30,1')->name('league.matches.report');
            Route::post('follow', [ClanFollowController::class, 'toggle'])->middleware('throttle:30,1')->name('follow');
            Route::get('team-stats', [ClanTeamStatsController::class, 'show'])->middleware('throttle:30,1')->name('team-stats');
            Route::post('team-stats/members/{member}/role', [ClanTeamStatsController::class, 'role'])->whereNumber('member')->middleware('throttle:30,1')->name('team-stats.role');
            Route::get('raids', [GuildRaidController::class, 'index'])->middleware('throttle:60,1')->name('raids');
            Route::post('raids', [GuildRaidController::class, 'store'])->middleware('throttle:10,1')->name('raids.store');
            Route::post('raids/dkp', [GuildRaidController::class, 'adjust'])->middleware('throttle:30,1')->name('raids.dkp');
            Route::post('raids/{raid}/signup', [GuildRaidController::class, 'signup'])->whereNumber('raid')->middleware('throttle:30,1')->name('raids.signup');
            Route::post('raids/{raid}/leave', [GuildRaidController::class, 'leave'])->whereNumber('raid')->middleware('throttle:30,1')->name('raids.leave');
            Route::post('raids/{raid}/complete', [GuildRaidController::class, 'complete'])->whereNumber('raid')->middleware('throttle:30,1')->name('raids.complete');
            Route::post('raids/{raid}/loot', [GuildRaidController::class, 'loot'])->whereNumber('raid')->middleware('throttle:30,1')->name('raids.loot');
            Route::post('raids/{raid}/cancel', [GuildRaidController::class, 'cancel'])->whereNumber('raid')->middleware('throttle:30,1')->name('raids.cancel');
            Route::post('league/matches/{match}/faceit', [ClanLeagueController::class, 'faceit'])->whereNumber('match')->middleware('throttle:20,1')->name('league.matches.faceit');
            Route::post('league/matches/{match}/lineup', [ClanLeagueController::class, 'lineup'])->whereNumber('match')->middleware('throttle:30,1')->name('league.matches.lineup');
            Route::post('league/matches/{match}/lineup/respond', [ClanLeagueController::class, 'respond'])->whereNumber('match')->middleware('throttle:30,1')->name('league.matches.respond');
            Route::post('league/matches/{match}/{action}', [ClanLeagueController::class, 'act'])->whereNumber('match')->whereIn('action', ['accept', 'decline', 'cancel', 'confirm', 'dispute'])->middleware('throttle:30,1')->name('league.matches.act');
            Route::post('join', [ClanController::class, 'join'])->middleware('throttle:20,1')->name('join');
            Route::post('invite-link', [InviteLinkController::class, 'clan'])->middleware('throttle:20,1')->name('invite-link');
            Route::post('leave', [ClanController::class, 'leave'])->name('leave');
            Route::post('members/{member}', [ClanController::class, 'member'])->whereNumber('member')->name('members.update');
            Route::put('decline-replies', [ClanController::class, 'declineReplies'])->name('decline-replies');
            Route::post('members/{member}/nudge', [ClanController::class, 'nudge'])->whereNumber('member')->middleware('throttle:20,1')->name('members.nudge');
            Route::post('settings', [ClanController::class, 'update'])->name('update');
            Route::put('settings/jar', [ClanController::class, 'jar'])->name('jar');
            Route::post('ai/rules', [ClanController::class, 'aiRules'])->middleware('throttle:10,1')->name('ai.rules');
            Route::post('ai/ranks', [ClanController::class, 'aiRanks'])->middleware('throttle:10,1')->name('ai.ranks');
            Route::delete('/', [ClanController::class, 'destroy'])->name('destroy');
            Route::post('allies', [ClanController::class, 'ally'])->name('allies.store');
            Route::post('allies/{alliance}/accept', [ClanController::class, 'acceptAlly'])->whereNumber('alliance')->name('allies.accept');
            Route::post('matches', [ClanScrimController::class, 'store'])->middleware('throttle:20,1')->name('matches.store');
            Route::post('matches/{match}/{action}', [ClanScrimController::class, 'act'])->whereNumber('match')->whereIn('action', ClanScrimController::ACTIONS)->middleware('throttle:30,1')->name('matches.act');
            Route::post('news', [ClanController::class, 'news'])->middleware('throttle:20,1')->name('news.store');
            Route::delete('news/{news}', [ClanController::class, 'deleteNews'])->whereNumber('news')->name('news.destroy');
            Route::post('events', [ClanController::class, 'event'])->middleware('throttle:20,1')->name('events.store');
            Route::post('events/{event}/bracket', [ClanController::class, 'bracket'])->whereNumber('event')->middleware('throttle:30,1')->name('events.bracket');
            Route::get('events/{event}/bracket', [ClanController::class, 'bracketState'])->whereNumber('event')->middleware('throttle:120,1')->name('events.bracket.show');
            Route::post('events/{event}/rsvp', [ClanController::class, 'rsvp'])->whereNumber('event')->name('events.rsvp');
            Route::delete('events/{event}', [ClanController::class, 'deleteEvent'])->whereNumber('event')->name('events.destroy');
            Route::post('shifts', [ClanController::class, 'shift'])->middleware('throttle:20,1')->name('shifts.store');
            Route::post('shifts/{shift}', [ClanController::class, 'shiftAction'])->whereNumber('shift')->middleware('throttle:60,1')->name('shifts.action');
            Route::post('contributions', [ClanController::class, 'contribute'])->middleware('throttle:30,1')->name('contributions.store');
            Route::post('contributions/{contribution}', [ClanController::class, 'review'])->whereNumber('contribution')->name('contributions.review');
            Route::post('spend', [ClanController::class, 'spend'])->middleware('throttle:30,1')->name('spend');
            Route::get('chat', [ClanController::class, 'chat'])->name('chat');
            Route::post('mvp', [ClanController::class, 'mvp'])->middleware('throttle:20,1')->name('mvp');
        });
    });

    // Спільний перегляд: доступ за посиланням із кодом.
    Route::prefix('watch/{party}')->name('watch.')->middleware('module:cinema')->group(function () {
        Route::get('/', [WatchPartyController::class, 'show'])->name('show');
        Route::get('state', [WatchPartyController::class, 'poll'])->name('poll');
        Route::post('state', [WatchPartyController::class, 'control'])->middleware('throttle:240,1')->name('control');
        Route::post('shared', [WatchPartyController::class, 'shared'])->name('shared');
        Route::post('messages', [WatchPartyController::class, 'message'])->middleware('throttle:30,1')->name('messages');
        Route::post('voice', [WatchPartyController::class, 'voice'])->middleware('throttle:20,1')->name('voice');
        Route::post('invite', [WatchPartyController::class, 'invite'])->middleware('throttle:10,1')->name('invite');
        Route::post('leave', [WatchPartyController::class, 'leave'])->name('leave');
        Route::delete('/', [WatchPartyController::class, 'end'])->name('end');
    });

    // «Перекласти» під записами, коментарями й повідомленнями (DeepL).
    Route::post('translate', TranslateController::class)->middleware('throttle:60,1')->name('translate');

    // Панель лідера: сім’ї, клани й спільноти разом; зміна лідера за згодою.
    Route::prefix('leader')->name('leader.')->group(function () {
        Route::get('/', [LeaderController::class, 'index'])->name('index');
        Route::post('requests/{leadership}/{action}', [LeaderController::class, 'decide'])->whereNumber('leadership')->whereIn('action', ['accept', 'decline', 'cancel'])->middleware('throttle:20,1')->name('decide');
        Route::post('{kind}/{id}/claim', [LeaderController::class, 'claim'])->whereIn('kind', ['family', 'clan', 'community'])->whereNumber('id')->middleware('throttle:10,1')->name('claim');
        Route::post('{kind}/{id}/people/{user:id}', [LeaderController::class, 'answer'])->whereIn('kind', ['family', 'clan', 'community'])->whereNumber(['id', 'user'])->middleware('throttle:60,1')->name('answer');
        Route::post('{kind}/{id}/people/{user:id}/nudge', [LeaderController::class, 'nudge'])->whereIn('kind', ['family', 'clan', 'community'])->whereNumber(['id', 'user'])->middleware('throttle:20,1')->name('nudge');
        Route::post('{kind}/{id}/blocks', [LeaderController::class, 'block'])->whereIn('kind', ['family', 'clan', 'community'])->whereNumber('id')->middleware('throttle:20,1')->name('block');
        Route::delete('{kind}/{id}/blocks/{user:id}', [LeaderController::class, 'unblock'])->whereIn('kind', ['family', 'clan', 'community'])->whereNumber(['id', 'user'])->name('unblock');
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

    // Календар подій: сім’ї, клани, сервери, ігри.
    Route::prefix('events')->name('events.')->middleware('module:events')->group(function () {
        Route::get('/', [EventController::class, 'index'])->name('index');
        Route::get('releases', [EventController::class, 'releases'])->middleware('module:games')->name('releases');
        Route::put('reminder', [EventController::class, 'reminder'])->name('reminder');
        Route::post('feed/reset', [EventController::class, 'resetFeed'])->name('feed.reset');
        Route::get('{kind}/{id}.ics', [EventController::class, 'calendarFile'])->where('kind', '[a-z]+')->whereNumber('id')->name('ics');
        Route::post('server/{server}', [EventController::class, 'storeServer'])->middleware('throttle:20,1')->name('server.store');
        Route::post('server/{event}/rsvp', [EventController::class, 'rsvpServer'])->whereNumber('event')->name('server.rsvp');
        Route::delete('server/{event}', [EventController::class, 'destroyServer'])->whereNumber('event')->name('server.destroy');
        Route::post('game/{game}', [EventController::class, 'storeGame'])->middleware('throttle:20,1')->name('game.store');
        Route::post('game/{event}/rsvp', [EventController::class, 'rsvpGame'])->whereNumber('event')->name('game.rsvp');
        Route::delete('game/{event}', [EventController::class, 'destroyGame'])->whereNumber('event')->name('game.destroy');
    });

    // Спільне прослуховування: доступ за посиланням із кодом.
    Route::prefix('listen/{party}')->name('listen.')->middleware('module:music')->group(function () {
        Route::get('/', [ListenPartyController::class, 'show'])->name('show');
        Route::get('state', [ListenPartyController::class, 'poll'])->name('poll');
        Route::post('state', [ListenPartyController::class, 'control'])->middleware('throttle:240,1')->name('control');
        Route::post('queue', [ListenPartyController::class, 'enqueue'])->middleware('throttle:60,1')->name('queue');
        Route::delete('queue/{index}', [ListenPartyController::class, 'dequeue'])->whereNumber('index')->name('dequeue');
        Route::post('next', [ListenPartyController::class, 'next'])->middleware('throttle:60,1')->name('next');
        Route::post('repeat', [ListenPartyController::class, 'repeat'])->name('repeat');
        Route::post('shared', [ListenPartyController::class, 'shared'])->name('shared');
        Route::post('invite', [ListenPartyController::class, 'invite'])->middleware('throttle:10,1')->name('invite');
        Route::post('share', [ListenPartyController::class, 'share'])->middleware('throttle:10,1')->name('share');
        Route::post('suggest', [ListenRoomController::class, 'suggest'])->middleware('throttle:30,1')->name('suggest');
        Route::post('suggestions/{index}', [ListenRoomController::class, 'review'])->whereNumber('index')->middleware('throttle:60,1')->name('review');
        Route::post('react', [ListenRoomController::class, 'react'])->middleware('throttle:40,1')->name('react');
        Route::post('chat', [ListenRoomController::class, 'chat'])->middleware('throttle:30,1')->name('chat');
        Route::post('kick', [ListenRoomController::class, 'kick'])->middleware('throttle:30,1')->name('kick');
        Route::post('host', [ListenRoomController::class, 'host'])->middleware('throttle:20,1')->name('host');
        Route::post('leave', [ListenPartyController::class, 'leave'])->name('leave');
        Route::delete('/', [ListenPartyController::class, 'end'])->name('end');
    });

    Route::prefix('servers')->name('servers.')->middleware('module:servers')->group(function () {
        Route::get('compare', [ServerController::class, 'compare'])->name('compare');
        Route::get('seek', [ServerCommunityController::class, 'seek'])->name('seek');
        Route::post('seek', [ServerCommunityController::class, 'seekPost'])->middleware('throttle:5,10')->name('seek.store');
        Route::post('seek/{post}/reply', [ServerCommunityController::class, 'seekReply'])->whereNumber('post')->middleware('throttle:20,1')->name('seek.reply');
        Route::post('seek/{post}/close', [ServerCommunityController::class, 'seekClose'])->whereNumber('post')->name('seek.close');
        Route::get('{server}/community', [ServerCommunityController::class, 'hub'])->middleware('throttle:60,1')->name('community');
        Route::post('{server}/petitions', [ServerCommunityController::class, 'petition'])->middleware('throttle:10,1')->name('petitions.store');
        Route::post('{server}/petitions/{petition}/vote', [ServerCommunityController::class, 'vote'])->whereNumber('petition')->middleware('throttle:60,1')->name('petitions.vote');
        Route::post('{server}/petitions/{petition}/answer', [ServerCommunityController::class, 'answer'])->whereNumber('petition')->middleware('throttle:30,1')->name('petitions.answer');
        Route::post('{server}/bugs', [ServerCommunityController::class, 'bug'])->middleware('throttle:10,1')->name('bugs.store');
        Route::post('{server}/bugs/{bug}/status', [ServerCommunityController::class, 'bugStatus'])->whereNumber('bug')->middleware('throttle:60,1')->name('bugs.status');
        Route::post('{server}/schedule', [ServerScheduleController::class, 'store'])->middleware('throttle:20,1')->name('schedule.store');
        Route::post('{server}/schedule/alerts', [ServerScheduleController::class, 'alerts'])->middleware('throttle:30,1')->name('schedule.alerts');
        Route::put('{server}/schedule/{schedule}', [ServerScheduleController::class, 'update'])->whereNumber('schedule')->middleware('throttle:20,1')->name('schedule.update');
        Route::delete('{server}/schedule/{schedule}', [ServerScheduleController::class, 'destroy'])->whereNumber('schedule')->middleware('throttle:20,1')->name('schedule.destroy');
        Route::post('{server}/chronicle', [ServerCommunityController::class, 'chronicle'])->middleware('throttle:10,1')->name('chronicle.store');
        Route::post('{server}/chronicle/{entry}/decide', [ServerCommunityController::class, 'chronicleDecide'])->whereNumber('entry')->middleware('throttle:60,1')->name('chronicle.decide');
        Route::post('{server}/admin-rating', [ServerCommunityController::class, 'rateAdmin'])->middleware('throttle:10,1')->name('admin-rating');
        Route::get('{server}/manage', [ServerOwnerController::class, 'manage'])->name('manage');
        Route::post('{server}/whitelist/settings', [ServerOwnerController::class, 'whitelistSettings'])->middleware('throttle:20,1')->name('whitelist.settings');
        Route::post('{server}/whitelist', [ServerOwnerController::class, 'whitelistApply'])->middleware('throttle:5,1')->name('whitelist.apply');
        Route::post('{server}/whitelist/{app}/decide', [ServerOwnerController::class, 'whitelistDecide'])->whereNumber('app')->middleware('throttle:60,1')->name('whitelist.decide');
        Route::post('{server}/quests', [ServerOwnerController::class, 'questStore'])->middleware('throttle:20,1')->name('quests.store');
        Route::post('{server}/quests/{quest}/toggle', [ServerOwnerController::class, 'questToggle'])->whereNumber('quest')->middleware('throttle:60,1')->name('quests.toggle');
        Route::post('{server}/quests/{quest}/code', [ServerOwnerController::class, 'questCode'])->whereNumber('quest')->middleware('throttle:20,1')->name('quests.code');
        Route::post('{server}/backstory', [ServerOwnerController::class, 'backstory'])->middleware('throttle:10,1')->name('backstory');
        Route::post('{server}/backstory/save', [ServerOwnerController::class, 'backstorySave'])->middleware('throttle:20,1')->name('backstory.save');
        Route::post('{server}/slot', [ServerSlotController::class, 'store'])->middleware('throttle:20,1')->name('slot.store');
        Route::delete('{server}/slot', [ServerSlotController::class, 'destroy'])->name('slot.destroy');
        Route::post('{server}/ping', [ServerStatusController::class, 'ping'])->middleware('throttle:10,1')->name('ping');
        Route::post('suggest', [ServerController::class, 'suggest'])->middleware('throttle:5,10')->name('suggest');
        Route::post('{server}/invite', [ServerController::class, 'invite'])->middleware('throttle:20,1')->name('invite');
        Route::post('{server}/claim', [ServerController::class, 'claim'])->middleware('throttle:10,1')->name('claim');
        Route::post('{server}/verify', [ServerController::class, 'verify'])->middleware('throttle:10,1')->name('verify');
        Route::post('{server}/claims/{claim}', [ServerController::class, 'decideClaim'])->name('claims.decide');
        Route::post('{server}/news', [ServerController::class, 'news'])->middleware('throttle:20,1')->name('news.store');
        Route::delete('{server}/news/{news}', [ServerController::class, 'destroyNews'])->whereNumber('news')->name('news.destroy');
        Route::post('{server}/partnership', [ServerPartnershipController::class, 'store'])->middleware('throttle:5,10')->name('partnership.store');
        Route::delete('{server}/partnership', [ServerPartnershipController::class, 'destroy'])->name('partnership.destroy');
        Route::post('{server}/tags', [ServerController::class, 'tags'])->name('tags');
        Route::get('{server}/families', [ServerFamiliesController::class, 'index'])->name('families');
        Route::post('{server}/reviews', [ServerController::class, 'review'])->middleware('throttle:20,1')->name('reviews.store');
        Route::post('{server}/vote', [ServerController::class, 'vote'])->middleware('throttle:10,1')->name('vote');
        Route::post('{server}/click', [ServerController::class, 'click'])->middleware('throttle:60,1')->name('click');
        Route::post('{server}/apps', [ServerAppController::class, 'store'])->middleware('throttle:10,1')->name('apps.store');
        Route::patch('{server}/apps/{app}', [ServerAppController::class, 'update'])->name('apps.update');
        Route::post('{server}/apps/{app}/secret', [ServerAppController::class, 'secret'])->middleware('throttle:10,1')->name('apps.secret');
        Route::delete('{server}/apps/{app}', [ServerAppController::class, 'destroy'])->name('apps.destroy');
    });

    // Турніри й челенджі серверів (плагін server_tournaments).
    Route::post('servers/{server}/tournaments', [TournamentController::class, 'store'])->middleware(['module:servers', 'throttle:10,10'])->name('servers.tournaments.store');
    Route::prefix('tournaments')->name('tournaments.')->middleware('module:servers')->whereNumber(['tournament', 'match', 'submission', 'entry'])->group(function () {
        Route::get('/', [TournamentController::class, 'index'])->name('index');
        Route::get('{tournament}', [TournamentController::class, 'show'])->name('show');
        Route::post('{tournament}/join', [TournamentController::class, 'join'])->middleware('throttle:20,1')->name('join');
        Route::delete('{tournament}/join', [TournamentController::class, 'leave'])->name('leave');
        Route::post('{tournament}/start', [TournamentController::class, 'start'])->name('start');
        Route::post('{tournament}/matches/{match}', [TournamentController::class, 'report'])->middleware('throttle:60,1')->name('report');
        Route::post('{tournament}/check-in', [TournamentController::class, 'checkIn'])->middleware('throttle:20,1')->name('check-in');
        Route::delete('{tournament}/entries/{entry}', [TournamentController::class, 'removeEntry'])->middleware('throttle:60,1')->name('entries.remove');
        Route::post('{tournament}/matches/{match}/no-show', [TournamentController::class, 'noShow'])->middleware('throttle:60,1')->name('no-show');
        Route::post('{tournament}/matches/{match}/replay', [TournamentController::class, 'replay'])->middleware('throttle:30,1')->name('replay');
        Route::post('{tournament}/matches/{match}/dispute', [TournamentController::class, 'dispute'])->middleware('throttle:10,1')->name('dispute');
        Route::delete('{tournament}/matches/{match}/dispute', [TournamentController::class, 'keepResult'])->middleware('throttle:30,1')->name('dispute.keep');
        Route::post('{tournament}/prize', [TournamentController::class, 'prize'])->middleware('throttle:10,1')->name('prize');
        Route::post('{tournament}/matches/{match}/predict', [TournamentController::class, 'predict'])->middleware('throttle:60,1')->name('predict');
        Route::post('{tournament}/submissions', [TournamentController::class, 'submit'])->middleware('throttle:10,1')->name('submit');
        Route::post('{tournament}/submissions/{submission}', [TournamentController::class, 'review'])->middleware('throttle:120,1')->name('review');
        Route::post('{tournament}/finish', [TournamentController::class, 'finish'])->name('finish');
        // Режим глядача: ефір, матч наживо, моменти, сторінка гравця й MVP.
        Route::post('{tournament}/broadcast', [TournamentController::class, 'broadcast'])->middleware('throttle:20,1')->name('broadcast');
        Route::post('{tournament}/matches/{match}/live', [TournamentController::class, 'live'])->middleware('throttle:120,1')->name('live');
        Route::post('{tournament}/matches/{match}/faceit', [TournamentController::class, 'faceit'])->middleware('throttle:20,1')->name('faceit');
        Route::post('{tournament}/moments', [TournamentController::class, 'moment'])->middleware('throttle:10,1')->name('moments');
        Route::get('{tournament}/players/{entry}', [TournamentController::class, 'player'])->name('player');
        Route::post('{tournament}/mvp', [TournamentController::class, 'mvp'])->middleware('throttle:20,1')->name('mvp');
        Route::delete('{tournament}', [TournamentController::class, 'destroy'])->name('destroy');
    });

    Route::get('wrapped', [WrappedController::class, 'show'])->middleware('throttle:30,1')->name('wrapped');

    Route::prefix('quests')->name('quests.')->middleware('module:quests')->group(function () {
        Route::get('/', [QuestController::class, 'index'])->name('index');
        Route::post('{quest}/claim', [QuestController::class, 'claim'])->where('quest', '[a-z]{2,24}')->middleware('throttle:30,1')->name('claim');
        Route::post('week/{quest}/claim', [QuestController::class, 'claimWeekly'])->where('quest', '[a-z]{2,20}')->middleware('throttle:30,1')->name('week.claim');
    });

    // Сезонний пропуск: рівні з очок сезону, нагороди двох доріжок, інвентар косметики.
    // Рівень профілю: досвід, назви рівнів, нагороди за віхи.
    Route::get('level', [LevelController::class, 'index'])->middleware('throttle:30,1')->name('level');
    Route::get('streams/live', LiveNowController::class)->middleware('throttle:60,1')->name('streams.live');

    // Календар нагород за щоденний вхід.
    Route::get('rewards', [LoginRewardController::class, 'index'])->middleware('module:quests')->name('rewards.index');
    Route::post('rewards/claim', [LoginRewardController::class, 'claim'])->middleware(['module:quests', 'throttle:10,1'])->name('rewards.claim');

    // Колекційні картки ігор: альбом, щоденний набір, уламки, вітрина.
    Route::prefix('cards')->name('cards.')->middleware('module:quests')->group(function () {
        Route::get('/', [CardController::class, 'index'])->name('index');
        Route::get('list', [CardController::class, 'list'])->middleware('throttle:120,1')->name('list');
        Route::post('open', [CardController::class, 'open'])->middleware('throttle:10,1')->name('open');
        Route::post('dust', [CardController::class, 'dust'])->middleware('throttle:10,1')->name('dust');
        Route::get('chance', [CardController::class, 'chance'])->middleware('throttle:120,1')->name('chance');
        Route::post('drops/{drop}/open', [CardController::class, 'openDrop'])->whereNumber('drop')->middleware('throttle:30,1')->name('drops.open');
        Route::post('{card}/split', [CardController::class, 'split'])->where('card', '[gc]\d{1,10}')->middleware('throttle:60,1')->name('split');
        Route::post('{card}/gift', [CardController::class, 'gift'])->where('card', '[gc]\d{1,10}')->middleware('throttle:20,1')->name('gift');
        Route::post('{card}/craft', [CardController::class, 'craft'])->where('card', '[gc]\d{1,10}')->middleware('throttle:20,1')->name('craft');
        Route::post('{card}/showcase', [CardController::class, 'showcase'])->where('card', '[gc]\d{1,10}')->middleware('throttle:30,1')->name('showcase');
    });

    // Сезонні події сайту: завдання на час події, спільна мета, нагорода в інвентар.
    Route::prefix('season-events')->name('events.site.')->middleware('module:quests')->group(function () {
        Route::get('/', [SiteEventController::class, 'index'])->name('index');
        Route::get('{slug}', [SiteEventController::class, 'show'])->where('slug', '[a-z0-9-]+')->name('show');
        Route::post('{slug}/claim', [SiteEventController::class, 'claim'])->where('slug', '[a-z0-9-]+')->middleware('throttle:20,1')->name('claim');
    });

    Route::prefix('season')->name('season.')->middleware('module:quests')->group(function () {
        Route::get('/', [SeasonController::class, 'index'])->name('index');
        Route::post('levels/{level}/{track}/claim', [SeasonController::class, 'claim'])->whereNumber('level')->whereIn('track', ['free', 'plus'])->middleware('throttle:60,1')->name('claim');
        Route::post('equip', [SeasonController::class, 'equip'])->middleware('throttle:60,1')->name('equip');
    });

    Route::post('covers', [StreamerMediaController::class, 'cover'])->middleware('throttle:10,1')->name('covers');
    Route::get('media-kit', [StreamerMediaController::class, 'mediaKit'])->name('media-kit');
    Route::patch('media-kit', [StreamerMediaController::class, 'shareMediaKit'])->middleware('throttle:20,1')->name('media-kit.share');

    Route::prefix('moments')->name('moments.')->middleware('module:moments')->whereNumber('moment')->group(function () {
        Route::get('/', [MomentController::class, 'index'])->name('index');
        Route::post('/', [MomentController::class, 'store'])->middleware('throttle:10,60')->name('store');
        Route::post('upload', [MomentController::class, 'upload'])->middleware('throttle:10,60')->name('upload');
        Route::post('{moment}/like', [MomentController::class, 'like'])->middleware('throttle:120,1')->name('like');
        Route::get('votes', [MomentController::class, 'votes'])->name('votes');
        Route::post('{moment}/vote', [MomentController::class, 'vote'])->middleware('throttle:60,1')->name('vote');
        Route::delete('votes/{game:id}', [MomentController::class, 'unvote'])->whereNumber('game')->name('unvote');
        Route::post('{moment}/vertical', [MomentController::class, 'vertical'])->middleware('throttle:10,10')->name('vertical');
        Route::patch('{moment}/visibility', [MomentController::class, 'visibility'])->middleware('throttle:60,1')->name('visibility');
        Route::delete('{moment}', [MomentController::class, 'destroy'])->name('destroy');
    });

    Route::prefix('party')->name('party.')->middleware('module:party')->whereNumber('party')->group(function () {
        Route::get('/', [PartyController::class, 'index'])->name('index');
        Route::post('/', [PartyController::class, 'store'])->middleware('throttle:10,10')->name('store');
        Route::post('start', [PartyController::class, 'start'])->middleware('throttle:20,1')->name('start');
        Route::get('hub', [PartyHubController::class, 'hub'])->name('hub');
        Route::get('play-now', [PartyHubController::class, 'playNow'])->name('play-now');
        Route::post('play-now', [PartyHubController::class, 'playNowStart'])->middleware('throttle:20,1')->name('play-now.start');
        Route::delete('play-now', [PartyHubController::class, 'playNowStop'])->name('play-now.stop');
        Route::put('hours', [PartyHubController::class, 'hours'])->middleware('throttle:30,1')->name('hours');
        Route::post('trainings', [PartyHubController::class, 'trainingStore'])->middleware('throttle:10,1')->name('trainings.store');
        Route::post('trainings/{training}/checkin', [PartyHubController::class, 'trainingCheckin'])->whereNumber('training')->middleware('throttle:20,1')->name('trainings.checkin');
        Route::delete('trainings/{training}', [PartyHubController::class, 'trainingLeave'])->whereNumber('training')->name('trainings.leave');
        Route::post('challenges', [PartyHubController::class, 'challengeStore'])->middleware('throttle:10,1')->name('challenges.store');
        Route::post('challenges/{challenge}/score', [PartyHubController::class, 'challengeScore'])->whereNumber('challenge')->middleware('throttle:60,1')->name('challenges.score');
        Route::post('friends-playing/{game:slug}', [PartyHubController::class, 'callFriends'])->middleware('throttle:10,1')->name('friends-playing.call');
        Route::put('nearby', [PartyHubController::class, 'nearby'])->middleware('throttle:20,1')->name('nearby');
        Route::delete('nearby', [PartyHubController::class, 'nearbyOff'])->name('nearby.off');
        Route::get('finder/steam', [PartyHubController::class, 'findSteam'])->middleware('throttle:10,1')->name('finder.steam');
        Route::post('finder', [PartyHubController::class, 'findHandles'])->middleware('throttle:20,1')->name('finder');
        Route::put('recruit', [PartyHubController::class, 'recruitProfile'])->middleware('throttle:20,1')->name('recruit.profile');
        Route::get('recruits', [PartyHubController::class, 'recruits'])->name('recruits');
        Route::post('recruits/{player:id}', [PartyHubController::class, 'recruit'])->whereNumber('player')->middleware('throttle:20,1')->name('recruits.invite');
        Route::post('boards', [PartyRoomController::class, 'boardStore'])->middleware('throttle:20,1')->name('boards.store');
        Route::get('boards/{board}', [PartyRoomController::class, 'board'])->whereNumber('board')->middleware('throttle:240,1')->name('boards.show');
        Route::post('boards/{board}/strokes', [PartyRoomController::class, 'draw'])->whereNumber('board')->middleware('throttle:240,1')->name('boards.draw');
        Route::post('boards/{board}/undo', [PartyRoomController::class, 'undo'])->whereNumber('board')->middleware('throttle:120,1')->name('boards.undo');
        Route::delete('boards/{board}/strokes', [PartyRoomController::class, 'clear'])->whereNumber('board')->middleware('throttle:30,1')->name('boards.clear');
        Route::post('boards/{board}/image', [PartyRoomController::class, 'boardImage'])->whereNumber('board')->middleware('throttle:20,1')->name('boards.image');
        Route::get('boards/{board}/image', [PartyRoomController::class, 'showBoardImage'])->whereNumber('board')->middleware('throttle:120,1')->name('boards.image.show');
        Route::post('boards/{board}/save', [PartyRoomController::class, 'saveBoard'])->whereNumber('board')->middleware('throttle:20,1')->name('boards.save');
        Route::delete('boards/{board}', [PartyRoomController::class, 'destroyBoard'])->whereNumber('board')->name('boards.destroy');
        Route::get('{party}/extras', [PartyRoomController::class, 'extras'])->name('extras');
        Route::post('{party}/pass', [PartyRoomController::class, 'pass'])->middleware('throttle:20,1')->name('pass');
        Route::put('{party}/repeat', [PartyRoomController::class, 'repeat'])->middleware('throttle:20,1')->name('repeat');
        Route::put('{party}/summary-consent', [PartyRoomController::class, 'consent'])->middleware('throttle:20,1')->name('summary.consent');
        Route::post('{party}/summary', [PartyRoomController::class, 'summary'])->middleware('throttle:5,1')->name('summary');
        Route::post('{party}/review/{mate:id}', [PartyRoomController::class, 'review'])->whereNumber('mate')->withoutScopedBindings()->middleware('throttle:30,1')->name('review');
        Route::get('match', [TeammateController::class, 'index'])->name('match');
        Route::post('match/ai', [AiToolsController::class, 'teammates'])->middleware('throttle:10,1')->name('match.ai');
        Route::put('match/profile', [TeammateController::class, 'update'])->middleware('throttle:20,1')->name('match.profile');
        Route::post('match/looking', [TeammateController::class, 'looking'])->middleware('throttle:20,1')->name('match.looking');
        Route::post('{party}/invite', [TeammateController::class, 'invite'])->middleware('throttle:30,1')->name('invite');
        Route::get('{party}', [PartyController::class, 'show'])->name('show');
        Route::post('{party}/join', [PartyController::class, 'join'])->middleware('throttle:20,1')->name('join');
        Route::post('{party}/time', [PartyController::class, 'voteTime'])->middleware('throttle:30,1')->name('time.vote');
        Route::post('{party}/time/{slot}', [PartyController::class, 'pickTime'])->whereNumber('slot')->middleware('throttle:10,1')->name('time.pick');
        Route::post('{party}/invite-link', [InviteLinkController::class, 'party'])->middleware('throttle:20,1')->name('invite-link');
        Route::delete('{party}/join', [PartyController::class, 'leave'])->name('leave');
        Route::post('{party}/bump', [PartyController::class, 'bump'])->middleware('throttle:10,1')->name('bump');
        Route::delete('{party}', [PartyController::class, 'close'])->name('close');
    });

    Route::get('pp/{code}', [PartyRoomController::class, 'enter'])->where('code', '[a-z0-9]{10}')->middleware(['module:party', 'throttle:20,1'])->name('party.pass.enter');
    Route::put('settings/game-accounts', [PartyHubController::class, 'accountSave'])->middleware(['module:party', 'throttle:30,1'])->name('game-accounts.save');
    Route::delete('settings/game-accounts/{platform}', [PartyHubController::class, 'accountDelete'])->where('platform', '[a-z0-9]+')->middleware('module:party')->name('game-accounts.delete');
    Route::get('u/{user:username}/player-card', [PartyHubController::class, 'playerCard'])->name('profile.player-card');

    Route::prefix('characters')->name('characters.')->middleware('module:servers')->whereNumber('character')->group(function () {
        Route::get('create', [CharacterController::class, 'create'])->name('create');
        Route::post('/', [CharacterController::class, 'store'])->middleware('throttle:10,1')->name('store');
        Route::get('{character}', [CharacterController::class, 'show'])->name('show');
        Route::get('{character}/edit', [CharacterController::class, 'edit'])->name('edit');
        Route::post('{character}', [CharacterController::class, 'update'])->middleware('throttle:20,1')->name('update');
        Route::delete('{character}', [CharacterController::class, 'destroy'])->name('destroy');
        Route::post('{character}/photos', [CharacterController::class, 'addPhoto'])->middleware('throttle:20,1')->name('photos.store');
        Route::delete('{character}/photos/{index}', [CharacterController::class, 'removePhoto'])->whereNumber('index')->name('photos.destroy');
    });

    Route::middleware('module:families')->group(function () {
        Route::get('families/create', [Families\FamilyController::class, 'create'])->name('families.create');
        Route::post('families', [Families\FamilyController::class, 'store'])->middleware('throttle:5,10')->name('families.store');

        Route::prefix('f/{family}')->name('families.')->middleware(OpenFamilySectionInCard::class)->scopeBindings()->group(function () {
            Route::post('apply', [Families\FamilyController::class, 'apply'])->middleware('throttle:10,10')->name('apply');
            Route::post('block', [Families\FamilyController::class, 'block'])->middleware('throttle:20,1')->name('block');
            Route::delete('block/{user}', [Families\FamilyController::class, 'unblock'])->withoutScopedBindings()->name('unblock');
            Route::post('invite-link', [InviteLinkController::class, 'family'])->middleware('throttle:20,1')->name('invite-link');
            Route::delete('apply', [Families\FamilyController::class, 'withdraw'])->name('withdraw');
            Route::post('leave', [Families\FamilyController::class, 'leave'])->name('leave');
            Route::get('chat', [Families\FamilyController::class, 'chat'])->name('chat');

            Route::get('reports', [Families\FamilyReportController::class, 'index'])->name('reports');
            Route::post('reports', [Families\FamilyReportController::class, 'store'])->middleware(['throttle:30,1', 'once'])->name('reports.store');
            Route::post('reports/templates', [Families\FamilyReportController::class, 'saveTemplate'])->middleware('throttle:20,1')->name('reports.templates.store');
            Route::delete('reports/templates/{index}', [Families\FamilyReportController::class, 'deleteTemplate'])->whereNumber('index')->name('reports.templates.destroy');
            Route::post('reports/drafts', [Families\FamilyReportDraftController::class, 'store'])->middleware('throttle:20,1')->name('reports.drafts.store');
            Route::post('reports/drafts/{draft}', [Families\FamilyReportDraftController::class, 'update'])->whereNumber('draft')->middleware('throttle:30,1')->name('reports.drafts.update');
            Route::delete('reports/drafts/{draft}', [Families\FamilyReportDraftController::class, 'destroy'])->whereNumber('draft')->name('reports.drafts.destroy');
            Route::get('reports/drafts/{draft}/shots/{shot}', [Families\FamilyReportDraftController::class, 'shot'])->whereNumber(['draft', 'shot'])->name('reports.drafts.shot');
            Route::delete('reports/drafts/{draft}/shots/{shot}', [Families\FamilyReportDraftController::class, 'destroyShot'])->whereNumber(['draft', 'shot'])->name('reports.drafts.shot.destroy');
            Route::get('queue', [Families\FamilyReportController::class, 'queue'])->name('queue');
            Route::post('reports/bulk', [Families\FamilyReportController::class, 'bulk'])->name('reports.bulk');
            Route::post('reports/{report}/review', [Families\FamilyReportController::class, 'review'])->whereNumber('report')->name('reports.review');
            Route::get('proofs/{proof}', [Families\FamilyReportController::class, 'proof'])->whereNumber('proof')->name('proofs.show');

            Route::get('bank', [Families\FamilyBankController::class, 'index'])->name('bank');
            Route::get('bank/export', [Families\FamilyBankController::class, 'export'])->middleware('throttle:10,1')->name('bank.export');
            Route::post('bank/cashouts', [Families\FamilyBankController::class, 'requestCashout'])->middleware('throttle:10,1')->name('cashouts.store');
            Route::post('bank/cashouts/{cashout}/pay', [Families\FamilyBankController::class, 'payCashout'])->whereNumber('cashout')->name('cashouts.pay');
            Route::post('bank/cashouts/{cashout}/cancel', [Families\FamilyBankController::class, 'cancelCashout'])->whereNumber('cashout')->name('cashouts.cancel');
            Route::get('bank/cashouts/{cashout}/proof', [Families\FamilyBankController::class, 'cashoutProof'])->whereNumber('cashout')->name('cashouts.proof');
            Route::post('bank/deposits', [Families\FamilyBankController::class, 'openDeposit'])->middleware('throttle:10,1')->name('deposits.store');
            Route::post('bank/deposits/{deposit}/close', [Families\FamilyBankController::class, 'closeDeposit'])->whereNumber('deposit')->name('deposits.close');
            Route::post('bank/manual', [Families\FamilyBankController::class, 'manual'])->middleware('throttle:30,1')->name('bank.manual');

            Route::get('warehouse', [Families\FamilyWarehouseController::class, 'index'])->middleware('family.section:warehouse')->name('warehouse');
            Route::post('warehouse/move', [Families\FamilyWarehouseController::class, 'move'])->middleware('family.section:warehouse')->middleware('throttle:60,1')->name('warehouse.move');
            Route::post('warehouse/items', [Families\FamilyWarehouseController::class, 'storeItem'])->middleware('family.section:warehouse')->name('warehouse.items.store');
            Route::patch('warehouse/items/{item}', [Families\FamilyWarehouseController::class, 'updateItem'])->middleware('family.section:warehouse')->whereNumber('item')->name('warehouse.items.update');
            Route::get('warehouse/logs/{log}/proof', [Families\FamilyWarehouseController::class, 'proof'])->middleware('family.section:warehouse')->whereNumber('log')->name('warehouse.proof');

            Route::get('members', [Families\FamilyMemberController::class, 'index'])->name('members');
            Route::put('ranks', [Families\FamilyMemberController::class, 'ranks'])->name('ranks.update');
            Route::whereNumber('member')->group(function () {
                Route::post('members/{member}/accept', [Families\FamilyMemberController::class, 'accept'])->name('members.accept');
                Route::post('members/{member}/decline', [Families\FamilyMemberController::class, 'decline'])->name('members.decline');
                Route::put('decline-replies', [Families\FamilyMemberController::class, 'declineReplies'])->name('members.decline-replies');
                Route::patch('members/{member}', [Families\FamilyMemberController::class, 'update'])->name('members.update');
                Route::post('members/{member}/kick', [Families\FamilyMemberController::class, 'kick'])->name('members.kick');
                Route::post('members/{member}/transfer', [Families\FamilyMemberController::class, 'transfer'])->middleware('leader.2fa')->name('members.transfer');
                Route::post('members/{member}/nudge', [Families\FamilyMemberController::class, 'nudge'])->middleware('throttle:20,1')->name('members.nudge');
                Route::post('members/{member}/mentor', [Families\FamilyMemberController::class, 'mentor'])->name('members.mentor');
                Route::post('members/{member}/probation', [Families\FamilyMemberController::class, 'probation'])->middleware('throttle:30,1')->name('members.probation');
            });

            Route::get('discipline', [Families\FamilyDisciplineController::class, 'index'])->name('discipline');
            Route::post('discipline', [Families\FamilyDisciplineController::class, 'store'])->middleware('throttle:30,1')->name('discipline.store');
            Route::post('discipline/{punishment}/revoke', [Families\FamilyDisciplineController::class, 'revoke'])->whereNumber('punishment')->name('discipline.revoke');

            Route::get('events', [Families\FamilyEventController::class, 'index'])->middleware('family.section:events')->name('events');
            Route::post('events', [Families\FamilyEventController::class, 'store'])->middleware('family.section:events')->middleware('throttle:20,1')->name('events.store');
            Route::post('events/{event}/rsvp', [Families\FamilyEventController::class, 'rsvp'])->middleware('family.section:events')->whereNumber('event')->name('events.rsvp');
            Route::post('events/{event}/close', [Families\FamilyEventController::class, 'close'])->middleware('family.section:events')->whereNumber('event')->name('events.close');
            Route::post('events/{event}/checkin', [Families\FamilyEventController::class, 'checkIn'])->middleware('family.section:events')->whereNumber('event')->middleware('throttle:10,1')->name('events.checkin');
            Route::post('events/{event}/album', [Families\FamilyEventController::class, 'album'])->middleware('family.section:events')->whereNumber('event')->middleware('throttle:10,1')->name('events.album');
            Route::put('settings/onboarding', [Families\FamilyOnboardingController::class, 'update'])->name('settings.onboarding');
            Route::put('settings/goals', [Families\FamilyGoalsController::class, 'update'])->name('settings.goals');
            Route::get('settings/backup', [Families\FamilyBackupController::class, 'download'])->middleware('throttle:5,10')->name('settings.backup');
            Route::post('settings/backup', [Families\FamilyBackupController::class, 'restore'])->middleware('throttle:5,10')->name('settings.backup.restore');
            Route::post('settings/template', [Families\FamilyTemplateController::class, 'apply'])->middleware('throttle:10,10')->name('settings.template');
            Route::post('settings/template/share', [Families\FamilyTemplateController::class, 'share'])->middleware('throttle:10,1')->name('settings.template.share');
            // Статут (+ тест при вступі) і вікі для учасників.
            // Союзи й війни (лише сім’ї одного сервера) та історія сім’ї.
            Route::get('relations', [Families\FamilyRelationController::class, 'index'])->name('relations');
            Route::post('relations', [Families\FamilyRelationController::class, 'propose'])->middleware('throttle:10,1')->name('relations.propose');
            Route::post('relations/{relation}/respond', [Families\FamilyRelationController::class, 'respond'])->whereNumber('relation')->withoutScopedBindings()->name('relations.respond');
            Route::post('relations/{relation}/end', [Families\FamilyRelationController::class, 'end'])->whereNumber('relation')->withoutScopedBindings()->name('relations.end');
            Route::get('history', [Families\FamilyRelationController::class, 'history'])->name('history');
            Route::get('tasks', [Families\FamilyTaskController::class, 'index'])->name('tasks');
            Route::post('tasks', [Families\FamilyTaskController::class, 'store'])->middleware('throttle:30,1')->name('tasks.store');
            Route::put('tasks/{task}', [Families\FamilyTaskController::class, 'update'])->whereNumber('task')->withoutScopedBindings()->name('tasks.update');
            Route::delete('tasks/{task}', [Families\FamilyTaskController::class, 'destroy'])->whereNumber('task')->withoutScopedBindings()->name('tasks.destroy');
            Route::post('tasks/{task}/{action}', [Families\FamilyTaskController::class, 'act'])->whereNumber('task')->whereIn('action', ['take', 'drop', 'done', 'reopen'])->withoutScopedBindings()->middleware('throttle:60,1')->name('tasks.act');
            Route::get('promotions', [Families\FamilyPromotionController::class, 'index'])->name('promotions');
            Route::put('promotions/rules/{rank}', [Families\FamilyPromotionController::class, 'rule'])->whereNumber('rank')->name('promotions.rule');
            Route::post('promotions/exam', [Families\FamilyPromotionController::class, 'start'])->middleware('throttle:20,1')->name('promotions.exam.start');
            Route::put('promotions/exam', [Families\FamilyPromotionController::class, 'finish'])->middleware('throttle:20,1')->name('promotions.exam.finish');
            Route::post('promotions/{member}', [Families\FamilyPromotionController::class, 'decide'])->whereNumber('member')->withoutScopedBindings()->middleware('throttle:60,1')->name('promotions.decide');
            Route::get('charter', [Families\FamilyCharterController::class, 'show'])->name('charter');
            Route::post('ai/charter', [Families\FamilyAiController::class, 'charter'])->middleware('throttle:10,1')->name('ai.charter');
            Route::post('ai/ranks', [Families\FamilyAiController::class, 'ranks'])->middleware('throttle:10,1')->name('ai.ranks');
            Route::post('ai/report', [Families\FamilyAiController::class, 'report'])->middleware('throttle:20,1')->name('ai.report');
            Route::put('settings/charter', [Families\FamilyCharterController::class, 'update'])->name('settings.charter');
            Route::post('settings/charter/versions/{version}/restore', [Families\FamilyCharterController::class, 'restore'])->whereNumber('version')->withoutScopedBindings()->middleware('throttle:10,1')->name('settings.charter.restore');
            Route::get('wiki', [Families\FamilyCharterController::class, 'wiki'])->name('wiki');
            Route::get('wiki/{slug}', [Families\FamilyCharterController::class, 'wiki'])->where('slug', '[a-z0-9-]{1,80}')->name('wiki.page');
            Route::post('wiki', [Families\FamilyCharterController::class, 'saveWiki'])->middleware('throttle:30,1')->name('wiki.save');
            Route::delete('wiki/{slug}', [Families\FamilyCharterController::class, 'deleteWiki'])->where('slug', '[a-z0-9-]{1,80}')->name('wiki.delete');
            Route::post('onboarding/{step}', [Families\FamilyOnboardingController::class, 'tick'])->where('step', '[a-z0-9]{1,12}')->middleware('throttle:60,1')->name('onboarding.tick');
            Route::get('shifts', [Families\FamilyShiftController::class, 'index'])->middleware('family.section:shifts')->name('shifts');
            Route::post('shifts', [Families\FamilyShiftController::class, 'store'])->middleware('family.section:shifts')->middleware('throttle:30,1')->name('shifts.store');
            Route::post('shifts/{shift}/assign', [Families\FamilyShiftController::class, 'assign'])->middleware('family.section:shifts')->whereNumber('shift')->name('shifts.assign');
            Route::post('shifts/{shift}/claim', [Families\FamilyShiftController::class, 'claim'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:30,1')->name('shifts.claim');
            Route::post('shifts/{shift}/check-in', [Families\FamilyShiftController::class, 'checkIn'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:30,1')->name('shifts.check-in');
            Route::post('shifts/{shift}/check-out', [Families\FamilyShiftController::class, 'checkOut'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:30,1')->name('shifts.check-out');
            Route::post('shifts/{shift}/release', [Families\FamilyShiftController::class, 'release'])->middleware('family.section:shifts')->whereNumber('shift')->name('shifts.release');
            Route::post('shifts/{shift}/join', [Families\FamilyShiftController::class, 'join'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:30,1')->name('shifts.join');
            Route::post('shifts/{shift}/partners/{partner}', [Families\FamilyShiftController::class, 'partner'])->middleware('family.section:shifts')->whereNumber(['shift', 'partner'])->name('shifts.partner');
            Route::post('shifts/{shift}/leave', [Families\FamilyShiftController::class, 'leave'])->middleware('family.section:shifts')->whereNumber('shift')->name('shifts.leave');
            Route::post('shifts/{shift}/swap', [Families\FamilyShiftController::class, 'swap'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:20,1')->name('shifts.swap');
            Route::post('shifts/{shift}/swap/offer', [Families\FamilyShiftController::class, 'swapOffer'])->middleware('family.section:shifts')->whereNumber('shift')->middleware('throttle:20,1')->name('shifts.swap.offer');
            Route::post('shifts/{shift}/swap/decide', [Families\FamilyShiftController::class, 'swapDecide'])->middleware('family.section:shifts')->whereNumber('shift')->name('shifts.swap.decide');
            Route::delete('shifts/{shift}/swap', [Families\FamilyShiftController::class, 'swapCancel'])->middleware('family.section:shifts')->whereNumber('shift')->name('shifts.swap.cancel');
            Route::delete('shifts/{shift}', [Families\FamilyShiftController::class, 'destroy'])->middleware('family.section:shifts')->whereNumber('shift')->name('shifts.destroy');
            Route::get('rating', [Families\FamilyEventController::class, 'rating'])->middleware('family.section:rating')->name('rating');
            Route::get('rating/seasons/{number}.png', [Families\FamilyEventController::class, 'seasonImage'])->whereNumber('number')->middleware('family.section:rating')->name('rating.season.image');
            Route::post('rating/season', [Families\FamilyEventController::class, 'endSeason'])->middleware('family.section:rating')->middleware('throttle:5,1')->name('rating.season');

            Route::get('assets', [Families\FamilyAssetController::class, 'index'])->name('assets');
            Route::post('assets', [Families\FamilyAssetController::class, 'store'])->middleware('throttle:30,1')->name('assets.store');
            Route::patch('assets/{asset}', [Families\FamilyAssetController::class, 'update'])->whereNumber('asset')->withoutScopedBindings()->name('assets.update');
            Route::post('assets/{asset}/take', [Families\FamilyAssetController::class, 'take'])->whereNumber('asset')->withoutScopedBindings()->middleware('throttle:30,1')->name('assets.take');
            Route::post('assets/{asset}/return', [Families\FamilyAssetController::class, 'release'])->whereNumber('asset')->withoutScopedBindings()->middleware('throttle:30,1')->name('assets.return');
            Route::delete('assets/{asset}', [Families\FamilyAssetController::class, 'destroy'])->whereNumber('asset')->withoutScopedBindings()->name('assets.destroy');
            Route::get('rally', [Families\FamilyRallyController::class, 'show'])->name('rally');
            Route::post('rally', [Families\FamilyRallyController::class, 'store'])->middleware('throttle:10,1')->name('rally.store');
            Route::post('rally/{rally}/reply', [Families\FamilyRallyController::class, 'reply'])->whereNumber('rally')->withoutScopedBindings()->middleware('throttle:30,1')->name('rally.reply');
            Route::post('rally/{rally}/close', [Families\FamilyRallyController::class, 'close'])->whereNumber('rally')->withoutScopedBindings()->name('rally.close');
            Route::get('map', [Families\FamilyMapController::class, 'index'])->name('map');
            Route::post('map', [Families\FamilyMapController::class, 'store'])->middleware('throttle:10,1')->name('map.store');
            Route::get('map/{map}/image', [Families\FamilyMapController::class, 'image'])->whereNumber('map')->withoutScopedBindings()->name('map.image');
            Route::post('map/{map}', [Families\FamilyMapController::class, 'update'])->whereNumber('map')->withoutScopedBindings()->middleware('throttle:20,1')->name('map.update');
            Route::delete('map/{map}', [Families\FamilyMapController::class, 'destroy'])->whereNumber('map')->withoutScopedBindings()->name('map.destroy');
            Route::post('map/{map}/marks', [Families\FamilyMapController::class, 'addMark'])->whereNumber('map')->withoutScopedBindings()->middleware('throttle:40,1')->name('map.marks.store');
            Route::patch('map/marks/{mark}', [Families\FamilyMapController::class, 'updateMark'])->whereNumber('mark')->withoutScopedBindings()->middleware('throttle:60,1')->name('map.marks.update');
            Route::delete('map/marks/{mark}', [Families\FamilyMapController::class, 'removeMark'])->whereNumber('mark')->withoutScopedBindings()->name('map.marks.destroy');
            Route::post('map/marks/{mark}/restore', [Families\FamilyMapController::class, 'restoreMark'])->whereNumber('mark')->withoutScopedBindings()->name('map.marks.restore');
            Route::post('map/marks/{mark}/event', [Families\FamilyMapController::class, 'pin'])->whereNumber('mark')->withoutScopedBindings()->middleware('throttle:30,1')->name('map.marks.event');
            Route::post('map/marks/{mark}/chat', [Families\FamilyMapController::class, 'chat'])->whereNumber('mark')->withoutScopedBindings()->middleware('throttle:10,1')->name('map.marks.chat');
            Route::get('polls', [Families\FamilyPollController::class, 'index'])->name('polls');
            Route::post('polls', [Families\FamilyPollController::class, 'store'])->middleware('throttle:10,1')->name('polls.store');
            Route::post('polls/{poll}/vote', [Families\FamilyPollController::class, 'vote'])->whereNumber('poll')->withoutScopedBindings()->middleware('throttle:30,1')->name('polls.vote');
            Route::post('polls/{poll}/close', [Families\FamilyPollController::class, 'close'])->whereNumber('poll')->withoutScopedBindings()->name('polls.close');
            Route::get('audit', [Families\FamilyAuditController::class, 'index'])->name('audit');

            Route::get('settings', [Families\FamilySettingsController::class, 'index'])->name('settings');
            Route::post('settings/profile', [Families\FamilySettingsController::class, 'profile'])->name('settings.profile');
            Route::put('settings/server', [Families\FamilySettingsController::class, 'server'])->middleware('throttle:10,1')->name('settings.server');
            Route::put('settings', [Families\FamilySettingsController::class, 'update'])->name('settings.update');
            Route::delete('/', [Families\FamilySettingsController::class, 'destroy'])->middleware('leader.2fa')->name('destroy');
            Route::put('settings/webhooks', [Families\FamilySettingsController::class, 'webhooks'])->name('settings.webhooks');
            Route::put('settings/jar', [Families\FamilySettingsController::class, 'jar'])->name('settings.jar');
            Route::post('settings/digest', [Families\FamilySettingsController::class, 'digest'])->middleware('throttle:3,10')->name('settings.digest');
        });
    });

    Route::get('people', [PeopleController::class, 'index'])->middleware('module:people')->name('people.index');
    Route::post('people/saved', [PeopleController::class, 'saveSearch'])->middleware('module:people')->name('people.saved');
    Route::get('search', [SearchController::class, 'index'])->middleware('throttle:120,1')->name('search');
    Route::post('search/screenshot', [SearchController::class, 'screenshot'])->middleware('throttle:10,1')->name('search.screenshot');
    Route::get('search/quick', [PeopleController::class, 'quick'])->middleware('throttle:120,1')->name('search.quick');
    Route::post('search/recent', [PeopleController::class, 'remember'])->middleware('throttle:60,1')->name('search.recent');
    Route::delete('search/recent', [PeopleController::class, 'forgetSearch'])->middleware('throttle:60,1')->name('search.recent.forget');

    Route::get('notifications', [NotificationController::class, 'index'])->name('notifications.index');
    Route::get('notifications/snoozed', [NotificationController::class, 'snoozed'])->name('notifications.snoozed');
    Route::post('notifications/{notification}/snooze', [NotificationController::class, 'snooze'])->whereUuid('notification')->middleware('throttle:60,1')->name('notifications.snooze');
    Route::delete('notifications/snoozed/{notification}', [NotificationController::class, 'unsnooze'])->whereUuid('notification')->middleware('throttle:60,1')->name('notifications.unsnooze');
    Route::post('notifications/read', [NotificationController::class, 'markAllRead'])->name('notifications.read');
    Route::post('notifications/read-section', [NotificationController::class, 'markSectionRead'])->middleware('throttle:30,1')->name('notifications.read-section');
    Route::post('notifications/{notification}/read', [NotificationController::class, 'markOneRead'])->whereUuid('notification')->middleware('throttle:60,1')->name('notifications.read-one');
    Route::get('settings/notify-smart', [RecapController::class, 'settings'])->name('notify-smart.show');
    Route::patch('settings/notify-smart', [RecapController::class, 'updateSettings'])->middleware('throttle:30,1')->name('notify-smart.update');
    Route::get('my-week', [RecapController::class, 'week'])->name('my-week');
    Route::get('day-card', [DayCardController::class, 'show'])->middleware('throttle:60,1')->name('day-card');
    Route::get('day-card/{style}.jpg', [DayCardController::class, 'image'])->whereIn('style', ['poster', 'receipt', 'minimal'])->middleware('throttle:60,1')->name('day-card.image');
    Route::get('day-recap', [RecapController::class, 'day'])->middleware('throttle:60,1')->name('day-recap');
    Route::post('day-recap/hide', [RecapController::class, 'hideDay'])->middleware('throttle:20,1')->name('day-recap.hide');
    Route::get('play-balance', [RecapController::class, 'balance']);
    Route::put('play-balance', [RecapController::class, 'saveBalance']);
    Route::get('capsules', [RecapController::class, 'capsules'])->name('capsules.index');
    Route::post('capsules', [RecapController::class, 'storeCapsule'])->middleware('throttle:10,1')->name('capsules.store');
    Route::delete('capsules/{capsule}', [RecapController::class, 'destroyCapsule'])->whereNumber('capsule')->name('capsules.destroy');

    Route::get('me', [ProfileController::class, 'me'])->name('profile.me');
    // Швидкий статус з емодзі й таймером.
    // «Готовий грати зараз».
    Route::get('ready', [ReadyToPlayController::class, 'show'])->name('ready.show');
    Route::put('ready', [ReadyToPlayController::class, 'update'])->middleware('throttle:30,1')->name('ready.update');
    Route::delete('ready', [ReadyToPlayController::class, 'destroy'])->name('ready.destroy');
    // Мапа тривог і радар цілей (лише для України).
    // Боти: встановити в сім’ю, клан чи гільдію, спільноту або в ЛС; прибрати; список у групі.
    Route::get('bots/installed', [Bots\BotController::class, 'installed'])->middleware('throttle:60,1')->name('bots.installed');
    Route::get('bots/{client}/install', [Bots\BotController::class, 'show'])->name('bots.install');
    Route::post('bots/{client}/report', [Bots\BotController::class, 'report'])->middleware('throttle:10,1')->name('bots.report');
    Route::post('bots/{client}/install', [Bots\BotController::class, 'install'])->middleware('throttle:20,1')->name('bots.install.store');
    Route::delete('bot-installs/{install}', [Bots\BotController::class, 'destroy'])->whereNumber('install')->name('bots.uninstall');
    // Розробникам: свої застосунки, ключі, токен бота, особистий токен.
    Route::prefix('developers')->name('developers.')->group(function () {
        Route::post('apps', [Developer\DeveloperPortalController::class, 'store'])->middleware('throttle:10,1')->name('apps.store');
        // GameCon Dev Pro (№305): купити чи продовжити на 30 днів з балансу.
        Route::post('pro', [Developer\DeveloperPortalController::class, 'buyPro'])->middleware('throttle:10,1')->name('pro.buy');
        Route::put('apps/{app}', [Developer\DeveloperPortalController::class, 'update'])->whereNumber('app')->name('apps.update');
        Route::post('apps/{app}/overlay/publish', [Developer\DeveloperPortalController::class, 'publishOverlay'])->whereNumber('app')->middleware('throttle:20,1')->name('apps.overlay.publish');
        Route::post('apps/{app}/overlay/rollback', [Developer\DeveloperPortalController::class, 'rollbackOverlay'])->whereNumber('app')->middleware('throttle:20,1')->name('apps.overlay.rollback');
        Route::delete('apps/{app}/overlay', [Developer\DeveloperPortalController::class, 'discardOverlay'])->whereNumber('app')->name('apps.overlay.discard');
        Route::put('apps/{app}/overlay', [Developer\DeveloperPortalController::class, 'overlay'])->whereNumber('app')->middleware('throttle:30,1')->name('apps.overlay');
        Route::post('apps/{app}/rotate', [Developer\DeveloperPortalController::class, 'rotate'])->whereNumber('app')->middleware(['throttle:10,1', 'developer.2fa'])->name('apps.rotate');
        Route::post('apps/{app}/rotate/expire', [Developer\DeveloperPortalController::class, 'expirePrevious'])->whereNumber('app')->middleware(['throttle:10,1', 'developer.2fa'])->name('apps.rotate.expire');
        Route::post('apps/{app}/personal-token', [Developer\DeveloperPortalController::class, 'personal'])->whereNumber('app')->middleware(['throttle:10,1', 'developer.2fa'])->name('apps.personal');
        Route::put('apps/{app}/webhook', [Developer\DeveloperPortalController::class, 'webhook'])->whereNumber('app')->middleware(['throttle:20,1', 'developer.2fa'])->name('apps.webhook');
        Route::post('apps/{app}/webhook/secret', [Developer\DeveloperPortalController::class, 'webhookSecret'])->whereNumber('app')->middleware(['throttle:10,1', 'developer.2fa'])->name('apps.webhook.secret');
        Route::post('apps/{app}/webhook/test', [Developer\DeveloperPortalController::class, 'webhookTest'])->whereNumber('app')->middleware('throttle:10,1')->name('apps.webhook.test');
        Route::post('apps/{app}/webhook/deliveries/{delivery}/redeliver', [Developer\DeveloperPortalController::class, 'webhookRedeliver'])->whereNumber(['app', 'delivery'])->middleware('throttle:20,1')->name('apps.webhook.redeliver');
        Route::delete('apps/{app}', [Developer\DeveloperPortalController::class, 'destroy'])->whereNumber('app')->middleware('developer.2fa')->name('apps.destroy');
        // Бот застосунку: ім’я, аватар, Interactions Endpoint URL, наміри; конструктор без коду.
        Route::put('apps/{app}/bot', [Developer\DeveloperBotController::class, 'update'])->whereNumber('app')->middleware('throttle:20,1')->name('apps.bot');
        Route::post('apps/{app}/bot/avatar', [Developer\DeveloperBotController::class, 'avatar'])->whereNumber('app')->middleware('throttle:10,1')->name('apps.bot.avatar');
        Route::put('apps/{app}/bot/builder', [Developer\DeveloperBotController::class, 'builder'])->whereNumber('app')->middleware('throttle:30,1')->name('apps.bot.builder');
        Route::post('apps/{app}/bot/preview', [Developer\DeveloperBotController::class, 'preview'])->whereNumber('app')->middleware('throttle:120,1')->name('apps.bot.preview');
        Route::post('bots/try', [Developer\DeveloperBotController::class, 'tryExample'])->middleware('throttle:60,1')->name('bots.try');
        Route::post('bots/from-example', [Developer\DeveloperBotController::class, 'fromExample'])->middleware('throttle:10,1')->name('bots.from-example');
        Route::get('apps/{app}/bot/stats', [Developer\DeveloperBotController::class, 'stats'])->whereNumber('app')->middleware('throttle:60,1')->name('apps.bot.stats');
        Route::post('apps/{app}/bot/sandbox', [Developer\DeveloperBotController::class, 'sandbox'])->whereNumber('app')->middleware('throttle:10,1')->name('apps.bot.sandbox');
        Route::get('bots/templates', [Developer\DeveloperBotController::class, 'builderTemplates'])->name('bots.templates');
        // GC ID Protect Certification: сертифікати застосунку (CSR → сертифікат), шифрування вебхуків.
        Route::post('apps/{app}/protect', [Developer\ProtectCertificatesController::class, 'store'])->whereNumber('app')->middleware(['throttle:10,1', 'developer.2fa'])->name('apps.protect.store');
        Route::get('apps/{app}/protect/{certificate}', [Developer\ProtectCertificatesController::class, 'download'])->whereNumber(['app', 'certificate'])->name('apps.protect.download');
        Route::post('apps/{app}/protect/{certificate}/revoke', [Developer\ProtectCertificatesController::class, 'revoke'])->whereNumber(['app', 'certificate'])->middleware(['throttle:20,1', 'developer.2fa'])->name('apps.protect.revoke');
        Route::put('apps/{app}/protect/seal', [Developer\ProtectCertificatesController::class, 'seal'])->whereNumber('app')->middleware(['throttle:20,1', 'developer.2fa'])->name('apps.protect.seal');
    });
    // OAuth: екран згоди (лише для тих, хто увійшов).
    Route::get('oauth/authorize', [Developer\OAuthController::class, 'authorize'])->name('oauth.authorize');
    Route::get('link', [Developer\OAuthController::class, 'link'])->middleware('throttle:30,1')->name('oauth.link');
    Route::post('oauth/authorize', [Developer\OAuthController::class, 'decide'])->middleware('throttle:30,1')->name('oauth.decide');
    // Налаштування → Підключені застосунки.
    Route::get('settings/connected-apps', [Developer\ConnectedAppsController::class, 'index'])->name('connected-apps.index');
    Route::delete('settings/connected-apps/{app}', [Developer\ConnectedAppsController::class, 'destroy'])->whereNumber('app')->name('connected-apps.destroy');
    Route::put('settings/connected-apps/{app}/overlay', [Developer\ConnectedAppsController::class, 'overlay'])->whereNumber('app')->name('connected-apps.overlay');
    Route::get('settings/connected-apps/{app}/overlay-prefs', [Developer\ConnectedAppsController::class, 'overlayPrefs'])->whereNumber('app')->name('connected-apps.overlay-prefs');
    Route::put('settings/connected-apps/{app}/overlay-prefs', [Developer\ConnectedAppsController::class, 'saveOverlayPrefs'])->whereNumber('app')->middleware('throttle:30,1')->name('connected-apps.overlay-prefs.save');
    Route::delete('settings/connected-apps/{app}/overlay-prefs', [Developer\ConnectedAppsController::class, 'resetOverlayPrefs'])->whereNumber('app')->name('connected-apps.overlay-prefs.reset');
    Route::get('alerts', [AirAlertController::class, 'index'])->name('alerts.index');
    Route::get('alerts/state', [AirAlertController::class, 'state'])->middleware('throttle:120,1')->name('alerts.state');
    Route::put('alerts/preferences', [AirAlertController::class, 'preferences'])->middleware('throttle:30,1')->name('alerts.preferences');
    Route::get('alerts/units', [AirAlertController::class, 'units'])->middleware('throttle:60,1')->name('alerts.units');
    Route::get('alerts/search', [AirAlertController::class, 'search'])->middleware('throttle:60,1')->name('alerts.search');
    Route::get('alerts/places', [AirAlertController::class, 'places'])->middleware('throttle:120,1')->name('alerts.places');
    Route::get('alerts/history', [AirAlertController::class, 'history'])->middleware('throttle:60,1')->name('alerts.history');
    Route::get('alerts/shelters', [AirAlertController::class, 'shelters'])->middleware('throttle:20,1')->name('alerts.shelters');
    // Четверта колонка на екранах 2K+: друзі онлайн і бесіди.
    Route::get('me/rail', RailController::class)->middleware('throttle:60,1')->name('rail');
    Route::get('me/now', LobbyNowController::class)->middleware('throttle:60,1')->name('lobby.now');
    Route::get('me/hub', HubController::class)->middleware('throttle:60,1')->name('hub');
    Route::put('me/status', [StatusController::class, 'update'])->middleware('throttle:30,1')->name('status.update');
    Route::put('me/presence', [StatusController::class, 'presence'])->middleware('throttle:30,1')->name('presence.update');
    Route::put('me/pause', [StatusController::class, 'pause'])->middleware('throttle:30,1')->name('notifications.pause');
    Route::delete('me/status', [StatusController::class, 'destroy'])->name('status.destroy');
    // «Граю в…»: ручний статус, автоматичний (Discord, Steam, телефон).
    Route::prefix('me/playing')->name('playing.')->group(function () {
        Route::get('/', [PlayingController::class, 'show'])->name('show');
        Route::get('search', [PlayingController::class, 'search'])->middleware('throttle:120,1')->name('search');
        Route::put('/', [PlayingController::class, 'update'])->middleware('throttle:30,1')->name('update');
        Route::delete('/', [PlayingController::class, 'destroy'])->name('destroy');
        Route::put('auto', [PlayingController::class, 'auto'])->name('auto');
        // «Граємо зараз»: друзі в тій самій грі й голосова з ними.
        Route::get('friends', [PlayingController::class, 'friends'])->middleware('throttle:60,1')->name('friends');
        Route::post('voice', [PlayingController::class, 'voice'])->middleware(['throttle:6,1', 'module:party'])->name('voice');
        Route::post('steam', [PlayingController::class, 'linkSteam'])->middleware('throttle:10,1')->name('steam');
        Route::put('consoles', [PlayingController::class, 'consoles'])->middleware('throttle:20,1')->name('consoles');
        Route::delete('steam', [PlayingController::class, 'unlinkSteam'])->name('steam.destroy');
    });
    Route::post('me/avatar', [ProfileController::class, 'updateAvatar'])->name('profile.avatar');
    Route::post('me/cover-video', [ProfileController::class, 'updateCoverVideo'])->middleware('throttle:10,1')->name('profile.cover-video');
    Route::delete('me/cover-video', [ProfileController::class, 'destroyCoverVideo'])->name('profile.cover-video.destroy');
    Route::delete('me/avatar', [ProfileController::class, 'destroyAvatar'])->name('profile.avatar.destroy');
    Route::post('me/cover', [ProfileController::class, 'updateCover'])->name('profile.cover');
    Route::post('me/pin', [ProfileController::class, 'pin'])->name('profile.pin');
    Route::post('me/together', [ProfileController::class, 'together'])->middleware('throttle:30,1')->name('profile.together');

    // Перевірка орфографії для адміністрації й модераторів (права — в контролері).
    Route::post('admin/spellcheck', [Admin\SpellcheckController::class, 'check'])->middleware('throttle:60,1')->name('admin.spellcheck');
    Route::post('admin/spellcheck/words', [Admin\SpellcheckController::class, 'addWord'])->middleware('throttle:30,1')->name('admin.spellcheck.words');
    Route::prefix('admin')->name('admin.')->middleware('admin')->group(function () {
        Route::get('/', Admin\DashboardController::class)->name('dashboard');
        Route::get('digest', Admin\DigestController::class)->name('digest');
        Route::get('status', [Admin\StatusController::class, 'index'])->name('status.index');
        Route::post('status', [Admin\StatusController::class, 'store'])->name('status.store');
        Route::post('status/{incident}', [Admin\StatusController::class, 'update'])->whereNumber('incident')->name('status.update');
        Route::delete('status/{incident}', [Admin\StatusController::class, 'destroy'])->whereNumber('incident')->name('status.destroy');
        Route::get('broadcasts', [Admin\BroadcastController::class, 'index'])->name('broadcasts.index');
        Route::get('system', [Admin\SystemController::class, 'index'])->name('system.index');
        Route::get('search', Admin\SearchController::class)->middleware('throttle:120,1')->name('search');
        Route::get('update', [Admin\SiteUpdateController::class, 'index'])->name('update.index');
        Route::get('update/status', [Admin\SiteUpdateController::class, 'status'])->middleware('throttle:60,1')->name('update.status');
        Route::post('update/builds/hide', [Admin\SiteUpdateController::class, 'hideBuild'])->middleware('throttle:30,1')->name('update.builds.hide');
        Route::delete('update/plan', [Admin\SiteUpdateController::class, 'cancel'])->middleware('throttle:30,1')->name('update.plan.cancel');
        Route::post('update', [Admin\SiteUpdateController::class, 'store'])->middleware('throttle:5,10')->name('update.store');
        Route::prefix('roles')->name('roles.')->controller(Admin\UserRoleController::class)->group(function () {
            Route::get('/', 'index')->name('index');
            Route::post('/', 'store')->name('store');
            Route::post('sync', 'sync')->middleware('throttle:3,1')->name('sync');
            Route::put('{role}', 'update')->whereNumber('role')->name('update');
            Route::delete('{role}', 'destroy')->whereNumber('role')->name('destroy');
            Route::post('{role}/grant', 'grant')->whereNumber('role')->name('grant');
            Route::delete('{role}/users/{user:id}', 'revoke')->whereNumber(['role', 'user'])->name('revoke');
        });
        Route::get('team', [Admin\TeamController::class, 'index'])->name('team.index');
        Route::post('team', [Admin\TeamController::class, 'add'])->name('team.add');
        Route::put('team/{user}', [Admin\TeamController::class, 'update'])->name('team.update');
        Route::post('team/roles', [Admin\TeamController::class, 'storeRole'])->name('team.roles.store');
        Route::put('team/roles/{role}', [Admin\TeamController::class, 'updateRole'])->whereNumber('role')->name('team.roles.update');
        Route::delete('team/roles/{role}', [Admin\TeamController::class, 'destroyRole'])->whereNumber('role')->name('team.roles.destroy');
        Route::get('funnel', [Admin\TeamController::class, 'funnel'])->name('funnel');
        Route::get('view-as', [Admin\TeamController::class, 'samples'])->name('view-as.samples');
        Route::post('view-as', [Admin\TeamController::class, 'viewAsSample'])->name('view-as.sample');
        Route::post('view-as/{user}', [Admin\TeamController::class, 'viewAs'])->name('view-as');
        Route::post('system/backups', [Admin\SystemController::class, 'backup'])->middleware('throttle:3,10')->name('system.backup');
        Route::get('system/backups/{name}', [Admin\SystemController::class, 'download'])->where('name', 'gamecon-\d{8}-\d{6}\.sql\.gz')->name('system.backups.download');
        Route::post('system/errors/{error}/resolve', [Admin\SystemController::class, 'resolve'])->whereNumber('error')->name('system.errors.resolve');
        Route::post('system/errors/resolve-all', [Admin\SystemController::class, 'resolveAll'])->name('system.errors.resolve-all');
        Route::delete('system/errors', [Admin\SystemController::class, 'clear'])->name('system.errors.clear');
        Route::post('system/jobs/{uuid}/retry', [Admin\SystemController::class, 'retryJob'])->where('uuid', 'all|[0-9a-f-]{36}')->middleware('throttle:20,1')->name('system.jobs.retry');
        Route::delete('system/jobs/{uuid}', [Admin\SystemController::class, 'forgetJob'])->where('uuid', 'all|[0-9a-f-]{36}')->name('system.jobs.forget');
        Route::post('broadcasts', [Admin\BroadcastController::class, 'store'])->middleware('throttle:5,10')->name('broadcasts.store');
        Route::get('broadcasts/count', [Admin\BroadcastController::class, 'count'])->middleware('throttle:120,1')->name('broadcasts.count');
        Route::get('users', [Admin\UserController::class, 'index'])->name('users.index');
        Route::post('users/bulk', [Admin\UserController::class, 'bulk'])->name('users.bulk');
        Route::patch('users/{user}', [Admin\UserController::class, 'update'])->name('users.update');
        Route::get('revenue', Admin\RevenueController::class)->name('revenue');
        Route::delete('users/{user}', [Admin\UserController::class, 'destroy'])->name('users.destroy');
        Route::get('posts', [Admin\PostController::class, 'index'])->name('posts.index');
        Route::delete('posts/{post}', [Admin\PostController::class, 'destroy'])->name('posts.destroy');
        Route::post('posts/{post}/restore', [Admin\PostController::class, 'restore'])->name('posts.restore');
        Route::get('photos', [Admin\PhotoController::class, 'index'])->name('photos.index');
        Route::delete('photos/{photo}', [Admin\PhotoController::class, 'destroy'])->whereNumber('photo')->name('photos.destroy');
        Route::post('photos/{photo}/restore', [Admin\PhotoController::class, 'restore'])->whereNumber('photo')->name('photos.restore');
        Route::get('music', [Admin\MusicController::class, 'index'])->name('music.index');
        Route::post('music/enrich', [Admin\MusicController::class, 'enrich'])->middleware('throttle:10,1')->name('music.enrich');
        Route::post('music/metadata/check', [Admin\MusicController::class, 'checkMetadata'])->middleware('throttle:10,1')->name('music.metadata.check');
        Route::delete('music/{track}', [Admin\MusicController::class, 'destroy'])->whereNumber('track')->name('music.destroy');
        Route::post('music/{track}/restore', [Admin\MusicController::class, 'restore'])->whereNumber('track')->name('music.restore');
        // Радіостанції й добірки редакції для розділу «Музика».
        Route::prefix('music/radio')->name('music.radio.')->controller(Admin\MusicRadioController::class)->group(function () {
            Route::get('/', 'stations')->name('index');
            Route::post('/', 'storeStation')->name('store');
            Route::whereNumber('station')->group(function () {
                Route::post('{station}', 'updateStation')->name('update');
                Route::patch('{station}/flags', 'flagStation')->name('flags');
                Route::post('{station}/probe', 'probeStation')->middleware('throttle:20,1')->name('probe');
                Route::delete('{station}', 'destroyStation')->name('destroy');
            });
        });
        Route::get('music/featured', [Admin\MusicFeaturedController::class, 'featured'])->name('music.featured.index');
        Route::patch('music/featured/{playlist}', [Admin\MusicFeaturedController::class, 'feature'])->whereNumber('playlist')->name('music.featured.update');
        Route::prefix('cinema')->name('cinema.')->group(function () {
            Route::get('/', [Admin\CinemaController::class, 'index'])->name('index');
            Route::get('create', [Admin\CinemaController::class, 'create'])->name('create');
            Route::post('/', [Admin\CinemaController::class, 'store'])->name('store');
            Route::get('import', [Admin\CinemaController::class, 'import'])->name('import');
            Route::put('auto', [Admin\CinemaController::class, 'updateAuto'])->name('auto.update');
            Route::put('players', [Admin\CinemaController::class, 'updatePlayers'])->name('players.update');
            Route::post('players/bulk', [Admin\CinemaController::class, 'bulkPlayers'])->middleware('throttle:10,1')->name('players.bulk');
            Route::post('bulk', [Admin\CinemaController::class, 'bulk'])->middleware('throttle:30,1')->name('bulk');
            Route::delete('players/bulk', [Admin\CinemaController::class, 'cancelBulkPlayers'])->name('players.bulk.cancel');
            Route::put('tmdb', [Admin\CinemaController::class, 'updateTmdb'])->name('tmdb.update');
            Route::delete('requests', [Admin\CinemaController::class, 'closeRequest'])->name('requests.close');
            Route::post('auto/run', [Admin\CinemaController::class, 'runAuto'])->middleware('throttle:10,1')->name('auto.run');
            Route::middleware('throttle:60,1')->group(function () {
                Route::get('remote/{provider}/search', [Admin\CinemaController::class, 'remoteSearch'])->whereIn('provider', ['kodik', 'flixcdn', 'videoseed'])->name('remote.search');
                Route::get('remote/{provider}/latest', [Admin\CinemaController::class, 'remoteLatest'])->whereIn('provider', ['kodik', 'flixcdn', 'videoseed'])->name('remote.latest');
                Route::post('remote/import', [Admin\CinemaController::class, 'remoteImport'])->name('remote.import');
            });
            Route::whereNumber(['movie', 'source'])->group(function () {
                Route::get('{movie}/edit', [Admin\CinemaController::class, 'edit'])->name('edit');
                Route::post('{movie}', [Admin\CinemaController::class, 'update'])->name('update');
                Route::patch('{movie}/flags', [Admin\CinemaController::class, 'flags'])->name('flags');
                Route::delete('{movie}', [Admin\CinemaController::class, 'destroy'])->name('destroy');
                Route::post('{movie}/restore', [Admin\CinemaController::class, 'restore'])->name('restore');
                Route::post('{movie}/refresh', [Admin\CinemaController::class, 'refresh'])->middleware('throttle:20,1')->name('refresh');
                Route::post('{movie}/enrich', [Admin\CinemaController::class, 'enrich'])->middleware('throttle:30,1')->name('enrich');
                Route::post('{movie}/sources', [Admin\CinemaController::class, 'storeSource'])->name('sources.store');
                Route::delete('{movie}/sources/{source}', [Admin\CinemaController::class, 'destroySource'])->name('sources.destroy');
                Route::patch('{movie}/sources/{source}', [Admin\CinemaController::class, 'toggleSource'])->name('sources.toggle');
            });
        });
        Route::get('integrations', [Admin\IntegrationController::class, 'index'])->name('integrations.index');
        Route::put('integrations/cinema/{provider}', [Admin\IntegrationController::class, 'updateCinema'])->name('integrations.cinema');
        Route::post('integrations/cinema/{provider}/test', [Admin\IntegrationController::class, 'testCinema'])->middleware('throttle:20,1')->name('integrations.cinema.test');
        Route::put('integrations/spotify', [Admin\IntegrationController::class, 'updateSpotify'])->name('integrations.spotify');
        Route::post('integrations/spotify/test', [Admin\IntegrationController::class, 'testSpotify'])->middleware('throttle:10,1')->name('integrations.spotify.test');
        Route::prefix('plus')->name('plus.')->group(function () {
            Route::get('/', [Admin\PlusController::class, 'index'])->name('index');
            Route::post('grants', [Admin\PlusController::class, 'grant'])->name('grant');
            Route::delete('grants/{grant}', [Admin\PlusController::class, 'revoke'])->whereNumber('grant')->name('revoke');
            Route::post('codes', [Admin\PlusController::class, 'storeCode'])->name('codes.store');
            Route::delete('codes/{code}', [Admin\PlusController::class, 'destroyCode'])->whereNumber('code')->name('codes.destroy');
        });
        Route::prefix('billing')->name('billing.')->controller(Admin\BillingController::class)->group(function () {
            Route::get('/', 'index')->name('index');
            Route::post('orders/{order}/refund', 'refundOrder')->whereNumber('order')->name('orders.refund');
            Route::post('payments/{payment}/refund', 'refund')->whereNumber('payment')->name('payments.refund');
            Route::post('adjust', 'adjust')->name('adjust');
            Route::put('products', 'products')->name('products');
            Route::put('rules', 'rules')->name('rules');
            Route::put('google-pay', 'googlePay')->name('google-pay');
        });
        Route::get('seasons', [Admin\SeasonController::class, 'index'])->name('seasons.index');
        Route::get('card-characters', [Admin\CardCharacterController::class, 'index'])->name('card-characters.index');
        Route::post('card-characters', [Admin\CardCharacterController::class, 'store'])->name('card-characters.store');
        Route::post('card-characters/sync', [Admin\CardCharacterController::class, 'sync'])->middleware('throttle:5,1')->name('card-characters.sync');
        Route::put('card-characters/autopilot', [Admin\CardCharacterController::class, 'autopilot'])->name('card-characters.autopilot');
        Route::post('card-characters/autopilot/run', [Admin\CardCharacterController::class, 'autopilotRun'])->middleware('throttle:3,1')->name('card-characters.autopilot.run');
        Route::post('card-characters/ai-rank', [Admin\CardCharacterController::class, 'aiRank'])->middleware('throttle:5,1')->name('card-characters.ai-rank');
        Route::post('card-characters/ai-themes', [Admin\CardCharacterController::class, 'aiThemes'])->middleware('throttle:5,1')->name('card-characters.ai-themes');
        Route::post('card-characters/{character}/rank', [Admin\CardCharacterController::class, 'rank'])->whereNumber('character')->name('card-characters.rank');
        Route::post('card-characters/{character}/toggle', [Admin\CardCharacterController::class, 'toggle'])->whereNumber('character')->name('card-characters.toggle');
        Route::get('profile-skins', [Admin\ProfileSkinTrackController::class, 'index'])->name('profile-skins.index');
        Route::post('profile-skins/{skin}/track', [Admin\ProfileSkinTrackController::class, 'store'])->where('skin', '[a-z0-9_]+')->name('profile-skins.track.store');
        Route::put('profile-skins/{skin}/track', [Admin\ProfileSkinTrackController::class, 'update'])->where('skin', '[a-z0-9_]+')->name('profile-skins.track.update');
        Route::delete('profile-skins/{skin}/track', [Admin\ProfileSkinTrackController::class, 'destroy'])->where('skin', '[a-z0-9_]+')->name('profile-skins.track.destroy');
        Route::get('site-events', [Admin\SiteEventController::class, 'index'])->name('site-events.index');
        Route::post('site-events', [Admin\SiteEventController::class, 'store'])->name('site-events.store');
        Route::put('site-events/{event}', [Admin\SiteEventController::class, 'update'])->whereNumber('event')->name('site-events.update');
        Route::delete('site-events/{event}', [Admin\SiteEventController::class, 'destroy'])->whereNumber('event')->name('site-events.destroy');
        Route::put('seasons/{key}', [Admin\SeasonController::class, 'update'])->where('key', '\d{4}-\d{2}')->name('seasons.update');
        Route::get('stickers', [Admin\StickerController::class, 'index'])->name('stickers.index');
        Route::post('stickers', [Admin\StickerController::class, 'store'])->name('stickers.store');
        Route::patch('stickers/{pack}', [Admin\StickerController::class, 'update'])->name('stickers.update');
        Route::delete('stickers/{pack}', [Admin\StickerController::class, 'destroy'])->name('stickers.destroy');
        Route::post('stickers/{pack}/items', [Admin\StickerController::class, 'upload'])->name('stickers.upload');
        Route::delete('stickers/{pack}/items/{sticker}', [Admin\StickerController::class, 'destroySticker'])->scopeBindings()->name('stickers.items.destroy');
        Route::get('gift-packs', [Admin\GcGiftPackController::class, 'index'])->name('gift-packs.index');
        Route::post('gift-packs', [Admin\GcGiftPackController::class, 'storePack'])->name('gift-packs.store');
        Route::patch('gift-packs/{pack}', [Admin\GcGiftPackController::class, 'updatePack'])->whereNumber('pack')->name('gift-packs.update');
        Route::delete('gift-packs/{pack}', [Admin\GcGiftPackController::class, 'destroyPack'])->whereNumber('pack')->name('gift-packs.destroy');
        Route::post('gift-packs/gifts', [Admin\GcGiftPackController::class, 'storeGift'])->name('gift-packs.gifts.store');
        Route::patch('gift-packs/gifts/{gift}', [Admin\GcGiftPackController::class, 'updateGift'])->whereNumber('gift')->name('gift-packs.gifts.update');
        Route::delete('gift-packs/gifts/{gift}', [Admin\GcGiftPackController::class, 'destroyGift'])->whereNumber('gift')->name('gift-packs.gifts.destroy');
        Route::prefix('phones')->name('phones.')->controller(Admin\PhoneNumbersController::class)->group(function () {
            Route::get('/', 'index')->name('index');
            Route::put('/', 'update')->name('update');
            Route::post('rules', 'storeRule')->name('rules.store');
            Route::delete('rules/{rule}', 'destroyRule')->whereNumber('rule')->name('rules.destroy');
            Route::delete('numbers/{number}', 'destroyNumber')->whereNumber('number')->name('numbers.destroy');
        });
        Route::get('modes', [Admin\ModesController::class, 'index'])->name('modes.index');
        Route::put('modes', [Admin\ModesController::class, 'update'])->name('modes.update');
        Route::post('modes/reset', [Admin\ModesController::class, 'reset'])->name('modes.reset');
        Route::put('modes/goals', [Admin\ModesController::class, 'goals'])->name('modes.goals');
        Route::post('modes/goals/reset', [Admin\ModesController::class, 'resetGoals'])->name('modes.goals.reset');
        Route::prefix('design')->name('design.')->controller(Admin\DesignController::class)->group(function () {
            Route::get('/', 'index')->name('index');
            Route::get('template', 'template')->name('template');
            Route::post('/', 'store')->middleware('throttle:30,1')->name('store');
            Route::post('reset', 'reset')->name('reset');
            Route::post('seasonal', 'seasonal')->name('seasonal');
            Route::put('app-links', 'appLinks')->name('app-links');
            Route::post('app-files/{platform}', 'appFileChunk')->whereIn('platform', ['apk', 'windows', 'macos', 'linux'])->middleware('throttle:600,1')->name('app-files.chunk');
            Route::delete('app-files/{platform}', 'deleteAppFile')->whereIn('platform', ['apk', 'windows', 'macos', 'linux'])->name('app-files.destroy');
            Route::post('wallpapers', 'wallpapers')->name('wallpapers');
            Route::post('background', 'background')->middleware('throttle:30,1')->name('background');
            Route::delete('background/{kind}', 'deleteBackground')->whereIn('kind', ['desktop', 'mobile'])->name('background.destroy');
            Route::post('videos', 'storeVideo')->middleware('throttle:30,1')->name('videos.store');
            Route::post('videos/{video}/toggle', 'toggleVideo')->whereNumber('video')->name('videos.toggle');
            Route::delete('videos/{video}', 'destroyVideo')->whereNumber('video')->name('videos.destroy');
            Route::post('auth-images', 'authImages')->middleware('throttle:30,1')->name('auth-images');
            Route::delete('auth-images/{kind}', 'deleteAuthImage')->whereIn('kind', ['site_desktop', 'site_mobile', 'app_phone', 'app_tablet'])->name('auth-images.destroy');
            Route::whereNumber('theme')->group(function () {
                Route::post('{theme}', 'update')->middleware('throttle:30,1')->name('update');
                Route::post('{theme}/activate', 'activate')->name('activate');
                Route::delete('{theme}', 'destroy')->name('destroy');
            });
        });
        Route::get('communities', [Admin\CommunityController::class, 'index'])->name('communities.index');
        Route::patch('communities/{community:id}', [Admin\CommunityController::class, 'update'])->name('communities.update');
        Route::delete('communities/{community}', [Admin\CommunityController::class, 'destroy'])->whereNumber('community')->name('communities.destroy');
        Route::post('communities/{community:id}/promote', [Admin\CommunityController::class, 'promote'])->name('communities.promote');
        Route::post('communities/{community}/restore', [Admin\CommunityController::class, 'restore'])->whereNumber('community')->name('communities.restore');
        Route::prefix('server-partners')->name('server-partners.')->whereNumber('partnership')->controller(Admin\ServerPartnershipController::class)->group(function () {
            Route::get('/', 'index')->name('index');
            Route::post('{partnership}/approve', 'approve')->name('approve');
            Route::post('{partnership}/reject', 'reject')->name('reject');
            Route::post('{partnership}/revoke', 'revoke')->name('revoke');
        });
        Route::prefix('servers')->name('servers.')->group(function () {
            Route::get('/', [Admin\ServerController::class, 'index'])->name('index');
            Route::post('/', [Admin\ServerController::class, 'store'])->name('store');
            Route::post('sync', [Admin\ServerController::class, 'sync'])->middleware('throttle:10,1')->name('sync');
            Route::put('settings', [Admin\ServerController::class, 'settings'])->name('settings');
            Route::whereNumber('server')->group(function () {
                Route::post('{server:id}', [Admin\ServerController::class, 'update'])->name('update');
                Route::patch('{server:id}/moderate', [Admin\ServerController::class, 'moderate'])->name('moderate');
                Route::post('{server:id}/refresh', [Admin\ServerController::class, 'refresh'])->middleware('throttle:30,1')->name('refresh');
                Route::delete('{server:id}', [Admin\ServerController::class, 'destroy'])->name('destroy');
                Route::post('{server}/restore', [Admin\ServerController::class, 'restore'])->name('restore');
            });
        });
        Route::prefix('games')->name('games.')->group(function () {
            Route::get('/', [Admin\GameController::class, 'index'])->name('index');
            Route::put('features', [Admin\GameController::class, 'features'])->name('features');
            Route::post('sync', [Admin\GameController::class, 'sync'])->middleware('throttle:5,1')->name('sync');
            Route::post('tidy', [Admin\GameController::class, 'tidy'])->middleware('throttle:5,1')->name('tidy');
            Route::patch('{game:id}', [Admin\GameController::class, 'update'])->whereNumber('game')->name('update');
        });
        Route::prefix('geo')->name('geo.')->group(function () {
            Route::get('/', [Admin\GeoController::class, 'index'])->name('index');
            Route::put('/', [Admin\GeoController::class, 'update'])->name('update');
            Route::put('maxmind', [Admin\GeoController::class, 'maxmind'])->name('maxmind');
            Route::post('refresh', [Admin\GeoController::class, 'refresh'])->middleware('throttle:5,1')->name('refresh');
            Route::get('restrictions', [Admin\GeoRestrictionController::class, 'index'])->name('restrictions.index');
            Route::put('restrictions/{country}', [Admin\GeoRestrictionController::class, 'update'])->where('country', '[A-Z]{2}')->name('restrictions.update');
            Route::get('restrictions/{country}/recommendations', [Admin\GeoRestrictionController::class, 'recommendations'])->where('country', '[A-Z]{2}')->name('restrictions.recommendations');
        });
        Route::prefix('languages')->name('languages.')->group(function () {
            Route::get('/', [Admin\LanguageController::class, 'index'])->name('index');
            Route::post('/', [Admin\LanguageController::class, 'store'])->name('store');
            Route::put('settings', [Admin\LanguageController::class, 'settings'])->name('settings');
            Route::post('libretranslate/test', [Admin\LanguageController::class, 'testLibre'])->middleware('throttle:20,1')->name('libretranslate.test');
            Route::post('deepl/refresh', [Admin\LanguageController::class, 'refreshDeepl'])->middleware('throttle:20,1')->name('deepl.refresh');
            Route::where(['code' => '[A-Za-z]{2,3}(-[A-Za-z0-9]{2,4}){0,2}'])->group(function () {
                Route::patch('{code}', [Admin\LanguageController::class, 'update'])->name('update');
                Route::delete('{code}', [Admin\LanguageController::class, 'destroy'])->name('destroy');
                Route::post('{code}/translate', [Admin\LanguageController::class, 'translate'])->middleware('throttle:10,1')->name('translate');
                Route::get('{code}/strings', [Admin\LanguageController::class, 'strings'])->name('strings');
                Route::put('{code}/strings', [Admin\LanguageController::class, 'updateString'])->name('strings.update');
            });
        });
        Route::prefix('antispam')->name('antispam.')->group(function () {
            Route::get('/', [Admin\AntispamController::class, 'index'])->name('index');
            Route::put('links', [Admin\AntispamController::class, 'links'])->name('links');
            Route::post('bans', [Admin\AntispamController::class, 'ban'])->name('bans.store');
            Route::delete('bans/{ban}', [Admin\AntispamController::class, 'lift'])->whereNumber('ban')->name('bans.destroy');
        });
        Route::get('chats', [Admin\ChatStatsController::class, 'index'])->name('chats.index');
        Route::prefix('verification')->name('verification.')->group(function () {
            Route::get('/', [Admin\VerificationController::class, 'index'])->name('index');
            Route::post('{verificationRequest}', [Admin\VerificationController::class, 'decide'])->whereNumber('verificationRequest')->name('decide');
            Route::get('{verificationRequest}/document', [Admin\VerificationController::class, 'document'])->whereNumber('verificationRequest')->name('document');
            Route::post('users/{user:id}/revoke', [Admin\VerificationController::class, 'revoke'])->whereNumber('user')->name('revoke');
        });
        Route::prefix('moderation')->name('moderation.')->group(function () {
            Route::get('/', [Admin\ModerationController::class, 'index'])->name('index');
            Route::put('settings', [Admin\ModerationController::class, 'settings'])->name('settings');
            Route::post('bulk', [Admin\ModerationController::class, 'bulk'])->middleware('throttle:30,1')->name('bulk');
            Route::post('reports/{report}', [Admin\ModerationController::class, 'resolve'])->whereNumber('report')->name('resolve');
            Route::post('users/{user:id}/unmute', [Admin\ModerationController::class, 'unmute'])->whereNumber('user')->name('unmute');
            Route::post('users/{user:id}/trust', [Admin\ModerationController::class, 'trust'])->whereNumber('user')->name('trust');
            Route::post('users/{user:id}/reviewed', [Admin\ModerationController::class, 'reviewed'])->whereNumber('user')->name('reviewed');
            Route::delete('strikes/{strike}', [Admin\ModerationController::class, 'revokeStrike'])->whereNumber('strike')->name('strikes.revoke');
            Route::post('people/{user:id}', [Admin\ModerationController::class, 'resolvePerson'])->whereNumber('user')->name('people.resolve');
            Route::post('appeals/{appeal}', [Admin\ModerationController::class, 'answerAppeal'])->whereNumber('appeal')->name('appeals.answer');
            Route::post('feedback/{feedback}', [Admin\ModerationController::class, 'readFeedback'])->whereNumber('feedback')->name('feedback.read');
            Route::post('images/{flag}', [Admin\ModerationController::class, 'resolveImage'])->whereNumber('flag')->name('images.resolve');
        });
        Route::get('families', [Admin\FamilyController::class, 'index'])->name('families.index');
        Route::get('community-verifications', [Admin\CommunityVerificationController::class, 'index'])->name('community-verifications.index');
        Route::post('community-verifications/{verification}/approve', [Admin\CommunityVerificationController::class, 'approve'])->whereNumber('verification')->name('community-verifications.approve');
        Route::post('community-verifications/{verification}/reject', [Admin\CommunityVerificationController::class, 'reject'])->whereNumber('verification')->name('community-verifications.reject');
        Route::post('community-verifications/{type}/{id}/revoke', [Admin\CommunityVerificationController::class, 'revoke'])->whereIn('type', ['family', 'clan', 'guild'])->whereNumber('id')->name('community-verifications.revoke');
        Route::get('partners', [Admin\PartnerController::class, 'index'])->name('partners.index');
        Route::post('partners', [Admin\PartnerController::class, 'store'])->name('partners.store');
        Route::patch('partners/{grant}', [Admin\PartnerController::class, 'update'])->whereNumber('grant')->name('partners.update');
        Route::post('partners/{grant}/reject', [Admin\PartnerController::class, 'reject'])->whereNumber('grant')->name('partners.reject');
        Route::post('partners/{grant}/revoke', [Admin\PartnerController::class, 'revoke'])->whereNumber('grant')->name('partners.revoke');
        Route::patch('families/{family:id}', [Admin\FamilyController::class, 'update'])->whereNumber('family')->name('families.update');
        Route::delete('families/{family:id}', [Admin\FamilyController::class, 'destroy'])->whereNumber('family')->name('families.destroy');
        Route::get('clans', [Admin\ClanController::class, 'index'])->name('clans.index');
        Route::get('metrics', Admin\MetricsController::class)->name('metrics');
        Route::get('banners', [Admin\PromoBannerController::class, 'index'])->name('banners.index');
        Route::post('banners', [Admin\PromoBannerController::class, 'store'])->name('banners.store');
        Route::put('banners/{banner}/status', [Admin\PromoBannerController::class, 'status'])->whereNumber('banner')->name('banners.status');
        Route::put('banners/{banner}/winner/{variant}', [Admin\PromoBannerController::class, 'winner'])->whereNumber(['banner', 'variant'])->name('banners.winner');
        Route::delete('banners/{banner}', [Admin\PromoBannerController::class, 'destroy'])->whereNumber('banner')->name('banners.destroy');
        Route::get('vitals', [Admin\VitalsController::class, 'index'])->name('vitals.index');
        Route::get('usage', Admin\FeatureUsesController::class)->name('usage');
        // Живий зразок компонентів сайту: сторінка й рамка з однією темою.
        Route::inertia('ui', 'admin/ui')->name('ui');
        Route::get('ui/{theme}', fn (string $theme) => Inertia::render('admin/ui-sample')->withViewData('forcedTheme', $theme))
            ->whereIn('theme', ['light', 'dark'])->name('ui.sample');
        Route::get('app-errors', [Admin\AppErrorsController::class, 'index'])->name('app-errors.index');
        Route::put('app-errors/{fingerprint}', [Admin\AppErrorsController::class, 'resolve'])->name('app-errors.resolve');
        // Відгуки Google Play: перегляд і відповідь від імені GameCon.
        Route::get('play-reviews', [Admin\PlayReviewsController::class, 'index'])->name('play-reviews.index');
        Route::post('play-reviews/refresh', [Admin\PlayReviewsController::class, 'refresh'])->middleware('throttle:6,1')->name('play-reviews.refresh');
        Route::post('play-reviews/reply', [Admin\PlayReviewsController::class, 'reply'])->middleware('throttle:20,1')->name('play-reviews.reply');
        Route::get('experiments', [Admin\ExperimentController::class, 'index'])->name('experiments.index');
        Route::post('experiments', [Admin\ExperimentController::class, 'store'])->name('experiments.store');
        Route::put('experiments/{experiment}/status', [Admin\ExperimentController::class, 'status'])->whereNumber('experiment')->name('experiments.status');
        Route::delete('experiments/{experiment}', [Admin\ExperimentController::class, 'destroy'])->whereNumber('experiment')->name('experiments.destroy');
        Route::get('health', [Admin\HealthController::class, 'index'])->name('health.index');
        Route::post('health/snooze', [Admin\HealthController::class, 'snooze'])->name('health.snooze');
        Route::put('health/threshold', [Admin\HealthController::class, 'threshold'])->name('health.threshold');
        Route::get('alerts', [Admin\AlertsController::class, 'index'])->name('alerts.index');
        Route::get('developer-apps', [Admin\DeveloperAppsController::class, 'index'])->name('developer-apps.index');
        Route::get('gcid-protect', [Admin\ProtectCertificatesController::class, 'index'])->name('gcid-protect.index');
        Route::post('gcid-protect/{certificate}/revoke', [Admin\ProtectCertificatesController::class, 'revoke'])->whereNumber('certificate')->name('gcid-protect.revoke');
        Route::get('push-stats', [Admin\PushStatsController::class, 'index'])->name('push-stats.index');
        Route::post('developer-apps/{app}/block', [Admin\DeveloperAppsController::class, 'block'])->whereNumber('app')->name('developer-apps.block');
        Route::put('developer-apps/{app}/limit', [Admin\DeveloperAppsController::class, 'limit'])->whereNumber('app')->name('developer-apps.limit');
        Route::post('developer-apps/{app}/bot-catalog', [Admin\DeveloperAppsController::class, 'catalog'])->whereNumber('app')->name('developer-apps.bot-catalog');
        Route::post('developer-apps/{app}/bot-reports/resolve', [Admin\DeveloperAppsController::class, 'resolveReports'])->whereNumber('app')->name('developer-apps.bot-reports');
        Route::post('alerts/check', [Admin\AlertsController::class, 'check'])->middleware('throttle:10,1')->name('alerts.check');
        Route::post('alerts/webhook', [Admin\AlertsController::class, 'webhook'])->middleware('throttle:10,1')->name('alerts.webhook');
        Route::get('links', [Admin\LinkCheckController::class, 'index'])->name('links.index');
        Route::post('links/{check}/ignore', [Admin\LinkCheckController::class, 'ignore'])->whereNumber('check')->name('links.ignore');
        Route::post('links/{check}/recheck', [Admin\LinkCheckController::class, 'recheck'])->whereNumber('check')->middleware('throttle:30,1')->name('links.recheck');
        Route::delete('clans/{clan:id}', [Admin\ClanController::class, 'destroy'])->whereNumber('clan')->name('clans.destroy');
        Route::post('families/voice-rooms', [Admin\VoiceTemplateController::class, 'store'])->name('voice-templates.store');
        Route::patch('families/voice-rooms/{template}', [Admin\VoiceTemplateController::class, 'update'])->name('voice-templates.update');
        Route::delete('families/voice-rooms/{template}', [Admin\VoiceTemplateController::class, 'destroy'])->name('voice-templates.destroy');
        Route::get('plugins', [Admin\PluginController::class, 'index'])->name('plugins.index');
        Route::patch('plugins/{plugin}', [Admin\PluginController::class, 'update'])->name('plugins.update');
        Route::put('plugins/{plugin}/rollout', [Admin\PluginController::class, 'rollout'])->name('plugins.rollout');
        Route::get('modules', [Admin\ModuleController::class, 'index'])->name('modules.index');
        Route::get('android', [Admin\AndroidController::class, 'index'])->name('android.index');
        Route::put('android/icon', [Admin\AndroidController::class, 'icon'])->name('android.icon');
        Route::put('android/carousel', [Admin\AndroidController::class, 'carousel'])->name('android.carousel');
        Route::patch('modules/{module}', [Admin\ModuleController::class, 'update'])->name('modules.update');
        Route::put('modules/{module}/maintenance', [Admin\ModuleController::class, 'maintenance'])->name('modules.maintenance');
        Route::get('changes', [Admin\ChangeController::class, 'index'])->name('changes.index');
        Route::post('changes/{change}/revert', [Admin\ChangeController::class, 'revert'])->whereNumber('change')->middleware('throttle:30,1')->name('changes.revert');
        Route::get('settings', [Admin\SettingsController::class, 'edit'])->name('settings.edit');
        Route::put('settings', [Admin\SettingsController::class, 'update'])->name('settings.update');
        Route::post('settings/mail-test', [Admin\SettingsController::class, 'mailTest'])->middleware('throttle:6,1')->name('settings.mail-test');
    });
});

require __DIR__.'/settings.php';

// Колбек Spotify поза сесією браузера: застосунок передає користувача в state.
// Сторінка посилань відкрита всім (як «link in bio»).
Route::get('l/{user:username}', [BioLinksController::class, 'show'])->middleware('throttle:120,1')->name('bio.show');
Route::get('l/{user:username}/go/{index}', [BioLinksController::class, 'go'])->whereNumber('index')->middleware('throttle:60,1')->name('bio.go');

Route::match(['get', 'post'], 'mail/unsubscribe/{user:id}', UnsubscribeController::class)
    ->whereNumber('user')->middleware(['signed', 'throttle:20,1'])->name('mail.unsubscribe');

Route::get('music/spotify/callback', [SpotifyController::class, 'callback'])
    ->middleware('module:music')
    ->name('spotify.callback');

// Плеєр для застосунку: сторінка на нашому домені, всередині iframe Kodik/YouTube.
Route::get('play/embed', [CinemaController::class, 'embed'])
    ->middleware('throttle:120,1')
    ->name('cinema.embed');

// Каталог і сторінки ігор відкриті гостям і пошуковикам; дії з грою — лише після входу (вище).
Route::prefix('games')->name('games.')->middleware('module:games')->group(function () {
    Route::get('/', [GameController::class, 'index'])->name('index');
    Route::get('{game}', [GameController::class, 'show'])->name('show');
    Route::get('{game}/news', [GameNewsController::class, 'index'])->middleware('throttle:60,1')->name('news');
    Route::get('{game}/questions', [GameQaController::class, 'questions'])->middleware('throttle:60,1')->name('questions');
    Route::get('{game}/fps', [GamePlayController::class, 'fps'])->middleware('throttle:60,1')->name('fps');
    Route::get('{game}/mentors', [GameQaController::class, 'mentors'])->middleware('throttle:60,1')->name('mentors');
});

Route::middleware('module:communities')->group(function () {
    // Каталог спільнот відкритий і гостям; гостьова сторінка й гостьовий чат — для відвідувачів без акаунта.
    Route::get('communities', [CommunityController::class, 'index'])->name('communities.index');
    Route::get('c/{community}/guest', [CommunityGuestController::class, 'show'])->name('communities.guest');
    Route::post('c/{community}/guest/{channel}', [CommunityGuestController::class, 'store'])->whereNumber('channel')->middleware('throttle:6,1')->name('communities.guest.store');
});

Route::get('calendar/{token}.ics', [EventController::class, 'feed'])->middleware('throttle:30,1')->name('calendar.feed');

Route::get('{user}/card', [ProfileController::class, 'card'])
    ->where('user', '[A-Za-z][A-Za-z0-9_.]{1,30}[A-Za-z0-9]')
    ->name('profile.card');
// Тайтл, сервер і клан — за одним адресом для всіх: учасник бачить сторінку, гість і пошуковик — картку.
// Після груп за входом, щоб cinema/my, servers/compare тощо зіставлялися раніше.
// Значок GameCon для Discord і «Вітрини» Steam (картинка й JSON за посиланням).
Route::get('u/{user:username}/badge.svg', [ProfileSocialController::class, 'badge'])->middleware('throttle:120,1')->name('profile.badge');
Route::get('u/{user:username}/badge.json', [ProfileSocialController::class, 'badgeData'])->middleware('throttle:120,1')->name('profile.badge-data');
Route::get('cinema/{movie}', [PublicPageController::class, 'movie'])->middleware('module:cinema')->name('cinema.show');
Route::get('servers/{server}', [PublicPageController::class, 'server'])->middleware('module:servers')->name('servers.show');
Route::get('clans/{clan}', [PublicPageController::class, 'clan'])->middleware('module:clans')->name('clans.show');
Route::get('{user}/tab/{tab}', [ProfileController::class, 'tab'])
    ->where('user', '[A-Za-z][A-Za-z0-9_.]{1,30}[A-Za-z0-9]')->whereIn('tab', ['activity', 'wishlist'])
    ->middleware(['throttle:60,1', 'profile.preview'])->name('profile.tab');
// Адреси профілів із застосунку, API розробників і старих посилань.
Route::get('u/{user:username}', fn (User $user) => redirect('/'.$user->username, 301))->name('profile.short');
Route::get('id{id}', [ProfileController::class, 'byId'])->whereNumber('id')->name('profile.id');
Route::get('{user}', [ProfileController::class, 'show'])
    ->where('user', '[A-Za-z][A-Za-z0-9_.]{1,30}[A-Za-z0-9]')
    ->middleware('profile.preview')->name('profile.show');
