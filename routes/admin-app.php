<?php

// Адмінка в застосунку: ті самі контролери, права (`admin`) і журнал, що й на сайті.
// Підключається всередині мосту `/api/v1/site`. Налаштування, гроші, ключі й видалення людей — лише на сайті.

use App\Http\Controllers\Admin;
use Illuminate\Support\Facades\Route;

Route::get('admin/overview', Admin\OverviewController::class)->middleware('throttle:60,1');

Route::prefix('admin/support')->controller(Admin\SupportController::class)->group(function () {
    Route::get('/', 'index');
    Route::get('{ticket}', 'show')->whereNumber('ticket');
    Route::post('{ticket}/reply', 'reply')->whereNumber('ticket')->middleware('throttle:60,1');
    Route::post('{ticket}/draft', 'draft')->whereNumber('ticket')->middleware('throttle:10,1');
    Route::patch('{ticket}', 'update')->whereNumber('ticket');
    Route::post('{ticket}/access', 'access')->whereNumber('ticket')->middleware('throttle:20,1');
});

Route::prefix('admin')->middleware('admin')->group(function () {
    Route::prefix('moderation')->controller(Admin\ModerationController::class)->group(function () {
        Route::get('/', 'index');
        Route::post('reports/{report}', 'resolve')->whereNumber('report');
        Route::post('people/{user:id}', 'resolvePerson')->whereNumber('user');
        Route::post('appeals/{appeal}', 'answerAppeal')->whereNumber('appeal');
        Route::post('feedback/{feedback}', 'readFeedback')->whereNumber('feedback');
        Route::post('images/{flag}', 'resolveImage')->whereNumber('flag');
        Route::post('users/{user:id}/unmute', 'unmute')->whereNumber('user');
        Route::post('users/{user:id}/reviewed', 'reviewed')->whereNumber('user');
    });
    Route::prefix('verification')->controller(Admin\VerificationController::class)->group(function () {
        Route::get('/', 'index');
        Route::post('{verificationRequest}', 'decide')->whereNumber('verificationRequest');
    });
    Route::get('posts', [Admin\PostController::class, 'index']);
    Route::delete('posts/{post}', [Admin\PostController::class, 'destroy'])->whereNumber('post');
    Route::post('posts/{post}/restore', [Admin\PostController::class, 'restore'])->whereNumber('post');
    Route::get('users', [Admin\UserController::class, 'index']);
    Route::patch('users/{user}', [Admin\UserController::class, 'update']);
    Route::prefix('system')->controller(Admin\SystemController::class)->group(function () {
        Route::get('/', 'index');
        Route::post('backups', 'backup')->middleware('throttle:3,10');
        Route::post('errors/{error}/resolve', 'resolve')->whereNumber('error');
        Route::post('errors/resolve-all', 'resolveAll');
        Route::post('jobs/{uuid}/retry', 'retryJob')->where('uuid', 'all|[0-9a-f-]{36}')->middleware('throttle:20,1');
    });
});
