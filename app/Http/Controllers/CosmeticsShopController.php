<?php

namespace App\Http\Controllers;

use App\Models\PaymentOrder;
use App\Services\Billing\Checkout;
use App\Services\Billing\CosmeticsShop;
use App\Services\Quests\SeasonPass;
use App\Support\Plugins\Plugins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Магазин оформлення (№255): вітрина, покупка за баланс, вдягнути/зняти. Лише сайт. */
class CosmeticsShopController extends Controller
{
    public function index(Request $request, CosmeticsShop $shop): Response
    {
        app(Plugins::class)->ensure('cosmetics_shop');
        $user = $request->user();

        return Inertia::render('shop/index', [
            'items' => $shop->catalog($user),
        ]);
    }

    /** Купити оформлення: карткою через банк (сторінка monobank), GC Coin тут не витрачаються. */
    public function buy(Request $request, Checkout $checkout): \Symfony\Component\HttpFoundation\Response
    {
        app(Plugins::class)->ensure('cosmetics_shop');
        $data = $request->validate([
            'key' => ['required', 'string', 'max:40'],
            'consent' => ['accepted'],
        ], ['consent.accepted' => 'Підтвердіть, що просите почати надання послуги одразу (галочка над кнопкою оплати).']);
        $order = $checkout->start($request->user(), CosmeticsShop::product($data['key']), [], false, false);
        if ($order->status === PaymentOrder::PENDING && $order->page_url) {
            return Inertia::location($order->page_url);
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Куплено й вдягнуто.']);

        return back();
    }

    public function equip(Request $request, SeasonPass $season): RedirectResponse
    {
        app(Plugins::class)->ensure('cosmetics_shop');
        $data = $request->validate([
            'type' => ['required', Rule::in(SeasonPass::EQUIPPABLE)],
            'value' => ['nullable', 'string', 'max:40'],
        ]);
        $season->equip($request->user(), $data['type'], $data['value'] ?? null);

        return back();
    }
}
