<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Support\AndroidCarousel;
use App\Support\AndroidIcon;
use App\Support\AppFiles;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class AndroidController extends Controller
{
    public function index(SiteSettings $settings, IntegrationController $integrations): Response
    {
        return Inertia::render('admin/android', [
            'carousel' => AndroidCarousel::selected(),
            'cards' => AndroidCarousel::CARDS,
            'icon' => AndroidIcon::selected(),
            'icons' => AndroidIcon::ICONS,
            'appLinks' => (object) array_intersect_key($settings->configuredAppLinks(), array_flip(AndroidCarousel::STORES)),
            'appFiles' => (object) array_intersect_key(AppFiles::all(), ['apk' => true]),
            'appFileTypes' => AppFiles::PLATFORMS,
            'providers' => $integrations->androidCards(),
        ]);
    }

    public function icon(Request $request, SiteSettings $settings): RedirectResponse
    {
        $data = $request->validate(['icon' => ['required', 'string', Rule::in(array_keys(AndroidIcon::ICONS))]]);
        $settings->put(['android_icon' => $data['icon']]);
        Log::info('modules: android icon', ['icon' => $data['icon'], 'by' => $request->user()?->id]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Значок застосунку змінено.']);

        return back();
    }

    public function carousel(Request $request, SiteSettings $settings): RedirectResponse
    {
        $data = $request->validate([
            'cards' => ['present', 'array', 'list', 'max:'.count(AndroidCarousel::CARDS)],
            'cards.*' => ['string', 'distinct', Rule::in(array_keys(AndroidCarousel::CARDS))],
        ]);
        $settings->put(['android_carousel' => $data['cards']]);
        Log::info('modules: android carousel', ['cards' => $data['cards'], 'by' => $request->user()?->id]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Карусель Android оновлено.']);

        return back();
    }
}
