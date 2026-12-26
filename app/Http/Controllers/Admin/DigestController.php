<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\System\OwnerDigest;
use App\Support\NotifyPrefs;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Адмінка → Зведення дня. Лише адміністратори: тут є гроші й стан системи (StaffRoles). */
class DigestController extends Controller
{
    public function __invoke(Request $request, OwnerDigest $digest): Response
    {
        $latest = OwnerDigest::latestDay();
        $oldest = $latest->subDays(OwnerDigest::HISTORY_DAYS - 1);
        $value = $request->query('day');
        $day = is_string($value) && CarbonImmutable::hasFormat($value, 'Y-m-d') ? CarbonImmutable::parse($value, OwnerDigest::TZ)->startOfDay() : $latest;
        // День поза межами (ще не завершений або надто давній) — найближчий доступний.
        $day = $day->gt($latest) ? $latest : ($day->lt($oldest) ? $oldest : $day);

        return Inertia::render('admin/digest', [
            'report' => $digest->report($day),
            'previous' => $day->gt($oldest) ? $day->subDay()->toDateString() : null,
            'next' => $day->lt($latest) ? $day->addDay()->toDateString() : null,
            'notify' => NotifyPrefs::enabled($request->user(), OwnerDigest::KIND),
        ]);
    }
}
