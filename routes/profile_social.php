<?php

use App\Http\Controllers\ProfileSocialController as Social;
use Illuminate\Support\Facades\Route;

/*
| Група 10 «Профіль і соціальне» — однакові шляхи на сайті (routes/web.php) і в мосту
| застосунку (/api/v1/site): файл підключається в обидві групи.
*/
Route::get('u/{user:username}/social', [Social::class, 'show'])->middleware(['throttle:120,1', 'profile.preview']);
Route::get('u/{user:username}/timeline', [Social::class, 'timeline'])->middleware('throttle:60,1');
Route::get('u/{user:username}/player-cards', [Social::class, 'userCards'])->middleware('throttle:60,1');
Route::post('u/{user:username}/questions', [Social::class, 'ask'])->middleware('throttle:10,1');

Route::get('settings/social', [Social::class, 'settings']);
Route::patch('settings/social', [Social::class, 'settingsUpdate'])->middleware('throttle:30,1');
Route::patch('settings/social/path/{path}', [Social::class, 'pathHide'])->whereNumber('path')->middleware('throttle:60,1');

Route::prefix('profile')->group(function () {
    Route::post('voice-status', [Social::class, 'voiceStore'])->middleware('throttle:10,1');
    Route::delete('voice-status', [Social::class, 'voiceDestroy']);
    Route::post('watching', [Social::class, 'watching'])->middleware('throttle:30,1');
    Route::delete('watching', [Social::class, 'watchingStop']);
    Route::get('questions', [Social::class, 'inbox'])->middleware('throttle:60,1');
    Route::put('questions/settings', [Social::class, 'questionsSettings']);
    Route::post('questions/{question}/answer', [Social::class, 'answer'])->whereNumber('question')->middleware('throttle:20,1');
    Route::post('questions/{question}/reject', [Social::class, 'reject'])->whereNumber('question');
    Route::post('game-avatar', [Social::class, 'avatar'])->middleware('throttle:6,1');
    Route::post('game-avatar/apply', [Social::class, 'applyAvatar'])->middleware('throttle:10,1');
    Route::get('showcase', [Social::class, 'showcase']);
    Route::put('showcase', [Social::class, 'saveShowcase'])->middleware('throttle:30,1');
    Route::get('clips', [Social::class, 'clips'])->middleware(['module:moments', 'throttle:60,1']);
    Route::put('clips', [Social::class, 'saveClips'])->middleware(['module:moments', 'throttle:60,1']);
});

Route::get('player-cards', [Social::class, 'cards'])->middleware('throttle:60,1');
Route::post('player-cards/pull', [Social::class, 'pull'])->middleware('throttle:20,1');
Route::post('player-cards/trades', [Social::class, 'trade'])->middleware('throttle:20,1');
Route::post('player-cards/trades/{trade}', [Social::class, 'settleTrade'])->whereNumber('trade')->middleware('throttle:30,1');
Route::post('clans/{clan}/game-avatars', [Social::class, 'clanAvatars'])->middleware(['module:clans', 'throttle:2,1']);

Route::get('shared-collections/{scope}/{id}', [Social::class, 'collections'])->whereIn('scope', ['party', 'clan', 'family'])->whereNumber('id')->middleware('throttle:60,1');
Route::post('shared-collections', [Social::class, 'collectionStore'])->middleware('throttle:20,1');
Route::post('shared-collections/{collection}/items', [Social::class, 'collectionItem'])->whereNumber('collection')->middleware('throttle:30,1');
Route::delete('shared-collections/items/{item}', [Social::class, 'collectionItemDestroy'])->whereNumber('item');
