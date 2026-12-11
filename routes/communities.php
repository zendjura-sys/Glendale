<?php

use App\Http\Controllers\CommunityVerificationController as Verify;
use Illuminate\Support\Facades\Route;

/*
| «Лобі v2»: значок верифікації сім’ї, клану, гільдії — окремо від створення.
| Однакові шляхи на сайті (routes/web.php) і в мосту застосунку (/api/v1/site).
*/
Route::get('communities/{type}/{id}/verification', [Verify::class, 'show'])->whereIn('type', ['family', 'clan', 'guild'])->whereNumber('id');
Route::post('communities/{type}/{id}/verification', [Verify::class, 'store'])->whereIn('type', ['family', 'clan', 'guild'])->whereNumber('id')->middleware('throttle:5,10');
