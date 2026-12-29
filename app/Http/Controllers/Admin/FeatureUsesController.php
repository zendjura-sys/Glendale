<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Analytics\FeatureUses;
use Inertia\Inertia;
use Inertia\Response;

/** Адмінка → Що відкривають: розділи й функції за 30 днів, без імен. */
class FeatureUsesController extends Controller
{
    public function __invoke(FeatureUses $uses): Response
    {
        return Inertia::render('admin/usage', ['report' => $uses->report(), 'total' => FeatureUses::DAYS]);
    }
}
