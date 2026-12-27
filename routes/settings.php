<?php

use App\Http\Controllers\AppealController;
use App\Http\Controllers\BioLinksController;
use App\Http\Controllers\Settings\AccountController;
use App\Http\Controllers\Settings\AccountTypeController;
use App\Http\Controllers\Settings\AppearanceController;
use App\Http\Controllers\Settings\DefaultsController;
use App\Http\Controllers\Settings\DigestController;
use App\Http\Controllers\Settings\GameThemeController;
use App\Http\Controllers\Settings\ListeningController;
use App\Http\Controllers\Settings\NavigationController;
use App\Http\Controllers\Settings\ParentalController;
use App\Http\Controllers\Settings\PartnerController;
use App\Http\Controllers\Settings\PrivacyCheckController;
use App\Http\Controllers\Settings\ProfileController;
use App\Http\Controllers\Settings\ProfileSkinController;
use App\Http\Controllers\Settings\SectionsController;
use App\Http\Controllers\Settings\SecurityCenterController;
use App\Http\Controllers\Settings\SecurityController;
use App\Http\Controllers\Settings\StreamController;
use App\Support\SettingsDefaults;
use Illuminate\Auth\Middleware\RequirePassword;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth'])->group(function () {
    Route::inertia('settings', 'settings/index')->name('settings.home');

    Route::get('settings/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('settings/profile', [ProfileController::class, 'update'])->name('profile.update');

    Route::get('settings/appearance', [AppearanceController::class, 'edit'])->name('appearance.edit');
    Route::get('settings/appearance/photo/{filename}', [AppearanceController::class, 'photo'])->where('filename', '[a-zA-Z0-9]+[.](jpg|jpeg|png|webp)')->name('appearance.photo');
    Route::get('settings/notifications', [AppearanceController::class, 'notifications'])->name('notifications.settings');
    Route::get('settings/feed', [AppearanceController::class, 'feed'])->name('feed.settings');
    Route::put('settings/appearance', [AppearanceController::class, 'update'])->name('appearance.update');
    // «Повернути типові» внизу розділу: що зміниться, скидання й «Повернути».
    Route::get('settings/defaults/{section}', [DefaultsController::class, 'show'])->whereIn('section', SettingsDefaults::SECTIONS)->middleware('throttle:120,1')->name('settings.defaults');
    Route::post('settings/defaults/{section}', [DefaultsController::class, 'reset'])->whereIn('section', SettingsDefaults::SECTIONS)->middleware('throttle:10,1')->name('settings.defaults.reset');
    Route::post('settings/defaults/{section}/undo', [DefaultsController::class, 'restore'])->whereIn('section', SettingsDefaults::SECTIONS)->middleware('throttle:10,1')->name('settings.defaults.undo');
    Route::put('settings/theme', [AppearanceController::class, 'theme'])->name('appearance.theme');
    Route::put('settings/snow', [AppearanceController::class, 'snow'])->middleware('throttle:30,1')->name('appearance.snow');
    Route::put('settings/reaction', [AppearanceController::class, 'reaction'])->middleware('throttle:30,1')->name('appearance.reaction');
    Route::put('settings/density', [AppearanceController::class, 'density'])->middleware('throttle:30,1')->name('appearance.density');
    // Безпека: перевірка одним екраном, «Це не я», довірені друзі (група 13).
    Route::get('settings/security-check', [SecurityCenterController::class, 'check'])->name('security.check');
    Route::post('settings/security/not-me', [SecurityCenterController::class, 'notMe'])->middleware('throttle:5,1')->name('security.not-me');
    Route::get('settings/trusted-friends', [SecurityCenterController::class, 'trusted'])->name('security.trusted');
    Route::put('settings/trusted-friends', [SecurityCenterController::class, 'saveTrusted'])->middleware('throttle:10,1')->name('security.trusted.save');
    Route::get('recovery/vouch/{recovery}', [SecurityCenterController::class, 'vouch'])->whereNumber('recovery')->name('recovery.vouch');
    Route::post('recovery/vouch/{recovery}', [SecurityCenterController::class, 'reveal'])->whereNumber('recovery')->middleware('throttle:10,1')->name('recovery.vouch.reveal');
    // Батьківський контроль (№227).
    // Перевірка приватності: що бачать інші, одним списком.
    Route::get('settings/privacy-check', [PrivacyCheckController::class, 'edit'])->name('privacy-check.edit');
    Route::put('settings/privacy-check', [PrivacyCheckController::class, 'update'])->middleware('throttle:60,1,privacy-check')->name('privacy-check.update');
    Route::get('settings/parental', [ParentalController::class, 'edit'])->name('parental.edit');
    Route::post('settings/parental', [ParentalController::class, 'invite'])->middleware('throttle:10,1')->name('parental.invite');
    Route::post('settings/parental/{link}/accept', [ParentalController::class, 'accept'])->whereNumber('link')->name('parental.accept');
    Route::put('settings/parental/{link}/pin', [ParentalController::class, 'pin'])->whereNumber('link')->middleware('throttle:10,1')->name('parental.pin');
    Route::put('settings/parental/{link}', [ParentalController::class, 'update'])->whereNumber('link')->name('parental.update');
    Route::delete('settings/parental/{link}', [ParentalController::class, 'destroy'])->whereNumber('link')->name('parental.destroy');
    Route::put('settings/simple-ui', [AppearanceController::class, 'simple'])->middleware('throttle:30,1')->name('appearance.simple');
    Route::put('settings/accent', [AppearanceController::class, 'accent'])->middleware('throttle:30,1')->name('appearance.accent');
    Route::put('settings/mode', [AppearanceController::class, 'mode'])->name('appearance.mode');
    // «Мій GameCon»: пресет або свій набір із цілей + додаткові функції; «Ще в GameCon» → додати.
    Route::get('settings/sections', [SectionsController::class, 'show'])->name('sections.show');
    Route::put('settings/sections', [SectionsController::class, 'update'])->middleware('throttle:30,1')->name('sections.update');
    Route::post('settings/sections/add', [SectionsController::class, 'add'])->middleware('throttle:30,1')->name('sections.add');
    Route::put('settings/sections/rules', [SectionsController::class, 'rules'])->middleware('throttle:30,1')->name('sections.rules');
    Route::put('settings/sections/devices', [SectionsController::class, 'devices'])->middleware('throttle:30,1')->name('sections.devices');
    Route::put('settings/sections/simple', [SectionsController::class, 'simple'])->middleware('throttle:30,1')->name('sections.simple');
    Route::delete('settings/sections/simple', [SectionsController::class, 'showAll'])->middleware('throttle:30,1')->name('sections.all');
    Route::post('settings/sections/switch', [SectionsController::class, 'switch'])->middleware('throttle:60,1')->name('sections.switch');
    Route::delete('settings/sections/switch', [SectionsController::class, 'resume'])->middleware('throttle:60,1')->name('sections.resume');
    Route::put('settings/sections/look', [SectionsController::class, 'look'])->middleware('throttle:30,1')->name('sections.look');
    Route::post('settings/sections/hint/dismiss', [SectionsController::class, 'dismissHint'])->middleware('throttle:30,1')->name('sections.hint.dismiss');
    Route::get('settings/sections/share', [SectionsController::class, 'share'])->name('sections.share');
    Route::get('settings/sections/shared/{code}', [SectionsController::class, 'shared'])->where('code', '[A-Za-z0-9_-]{1,1200}')->name('sections.shared');
    Route::post('settings/sections/import', [SectionsController::class, 'import'])->middleware('throttle:30,1')->name('sections.import');

    Route::get('settings/navigation', [NavigationController::class, 'edit'])->name('navigation.edit');
    Route::put('settings/navigation', [NavigationController::class, 'update'])->name('navigation.update');
    Route::put('settings/navigation/header', [NavigationController::class, 'header'])->name('navigation.header');
    Route::put('settings/navigation/order', [NavigationController::class, 'order'])->name('navigation.order');
    Route::get('settings/partner', [PartnerController::class, 'edit'])->name('partner.edit');
    Route::post('settings/partner', [PartnerController::class, 'store'])->middleware('throttle:5,10')->name('partner.store');

    Route::get('settings/account', [AccountController::class, 'edit'])->name('account.edit');
    Route::delete('settings/account/sessions/{session}', [AccountController::class, 'revokeSession'])->whereNumber('session')->name('account.sessions.destroy');
    Route::delete('settings/account/tokens/{token}', [AccountController::class, 'revokeToken'])->whereNumber('token')->name('account.tokens.destroy');
    Route::delete('settings/account/sessions', [AccountController::class, 'revokeOthers'])->name('account.sessions.others');
    Route::put('settings/stream', [StreamController::class, 'update'])->middleware('throttle:10,1')->name('stream.update');
    Route::delete('settings/stream', [StreamController::class, 'destroy'])->name('stream.destroy');
    Route::post('settings/stream/live', [StreamController::class, 'live'])->middleware('throttle:20,1')->name('stream.live');
    Route::delete('settings/account/connections/{client}', [AccountController::class, 'disconnect'])->whereNumber('client')->name('account.connections.destroy');
    Route::patch('settings/digest', [DigestController::class, 'update'])->middleware('throttle:30,1')->name('digest.update');
    Route::put('settings/game-theme', [GameThemeController::class, 'update'])->middleware('throttle:20,1')->name('game-theme.update');
    Route::patch('settings/notify-sound', [GameThemeController::class, 'sound'])->middleware('throttle:30,1')->name('notify-sound.update');
    Route::get('settings/links', [BioLinksController::class, 'edit'])->name('bio.edit');
    Route::put('settings/links', [BioLinksController::class, 'update'])->middleware('throttle:20,1')->name('bio.update');
    Route::get('settings/account-type', [AccountTypeController::class, 'edit'])->name('account-type.edit');
    Route::put('settings/account-type', [AccountTypeController::class, 'update'])->middleware('throttle:20,1')->name('account-type.update');
    Route::post('settings/account-type/roster', [AccountTypeController::class, 'invite'])->middleware('throttle:30,1')->name('account-type.invite');
    Route::post('settings/account-type/links/{link}', [AccountTypeController::class, 'answer'])->whereNumber('link')->name('account-type.answer');
    Route::delete('settings/account-type/links/{link}', [AccountTypeController::class, 'remove'])->whereNumber('link')->name('account-type.remove');
    Route::post('settings/verification', [AccountTypeController::class, 'verify'])->middleware('throttle:5,1')->name('verification.apply');
    Route::patch('settings/streamer-mode', [GameThemeController::class, 'streamerMode'])->middleware('throttle:30,1')->name('streamer-mode.update');
    Route::patch('settings/data-saver', [GameThemeController::class, 'dataSaver'])->middleware('throttle:30,1')->name('data-saver.update');
    Route::patch('settings/night-feed', [GameThemeController::class, 'nightFeed'])->middleware('throttle:30,1')->name('night-feed.update');
    Route::patch('settings/color-vision', [GameThemeController::class, 'colorVision'])->middleware('throttle:30,1')->name('color-vision.update');
    Route::get('settings/profile-skin', [ProfileSkinController::class, 'index'])->name('profile-skin.index');
    Route::put('settings/profile-skin', [ProfileSkinController::class, 'update'])->middleware('throttle:30,1')->name('profile-skin.update');
    Route::patch('settings/listening', [ListeningController::class, 'update'])->middleware('throttle:30,1')->name('listening.update');
    Route::put('settings/account/profanity', [AccountController::class, 'profanity'])->name('account.profanity');
    Route::put('settings/account/login-alerts', [AccountController::class, 'loginAlerts'])->name('account.login-alerts');
    Route::put('settings/account/teen-mode', [AccountController::class, 'teenMode'])->name('account.teen-mode');
    Route::get('settings/account/export', [AccountController::class, 'export'])->middleware('throttle:3,60')->name('account.export');
    Route::post('settings/account/exports', [AccountController::class, 'requestArchive'])->middleware('throttle:3,60')->name('account.exports.store');
    Route::get('settings/account/exports/{export}', [AccountController::class, 'downloadArchive'])->whereNumber('export')->middleware('throttle:10,1')->name('account.exports.download');
    Route::post('settings/account/freeze', [AccountController::class, 'freeze'])->middleware('throttle:6,1')->name('account.freeze');
    Route::post('settings/account/appeals', [AccountController::class, 'appeal'])->middleware('throttle:5,60')->name('account.appeals.store');
});

// Заблоковані не можуть увійти — оскаржують з пошти й пароля.
Route::middleware(['guest'])->group(function () {
    Route::get('appeal', [AppealController::class, 'create'])->name('appeal.create');
    Route::post('appeal', [AppealController::class, 'store'])->middleware('throttle:5,10')->name('appeal.store');
});

Route::middleware(['auth', 'verified'])->group(function () {
    Route::delete('settings/profile', [ProfileController::class, 'destroy'])->middleware('throttle:6,1')->name('profile.destroy');
    Route::post('settings/profile/delete-code', [ProfileController::class, 'deleteCode'])->middleware('throttle:3,10')->name('profile.delete-code');

    Route::get('settings/security', [SecurityController::class, 'edit'])
        ->middleware(RequirePassword::class)
        ->name('security.edit');
    Route::delete('settings/security/recovery-codes', [SecurityController::class, 'forgetRecoveryCodes'])
        ->middleware([RequirePassword::class, 'throttle:6,1'])
        ->name('security.recovery-codes.forget');

    Route::put('settings/password', [SecurityController::class, 'update'])
        ->middleware('throttle:6,1')
        ->name('user-password.update');

});

Route::get('.well-known/passkey-endpoints', function () {
    return response()->json([
        'enroll' => route('security.edit'),
        'manage' => route('security.edit'),
    ]);
})->name('well-known.passkeys');
