<?php

namespace App\Services\Billing;

use App\Models\Community;
use Illuminate\Support\Carbon;

/** Просування спільноти в каталозі: 7 днів угорі «Огляду» з позначкою «Просувається». Оплата — карткою (товар community_promo_7). */
class CommunityPromotion
{
    public const DAYS = 7;

    public const PRODUCT = 'community_promo_7';

    public function __construct(private readonly Catalog $catalog) {}

    /** Ціна в копійках (з каталогу; адмін змінює в Білінг → Товари). */
    public function price(): int
    {
        return $this->catalog->price(self::PRODUCT);
    }

    public function extend(Community $community, int $days): void
    {
        $from = $community->promoted_until && $community->promoted_until->isFuture() ? Carbon::parse($community->promoted_until) : now();
        $community->forceFill(['promoted_until' => $from->addDays($days)])->save();
    }

    /** Кошти повернули — відняти оплачені дні. */
    public function shorten(Community $community, int $days): void
    {
        if ($community->promoted_until && $community->promoted_until->isFuture()) {
            $community->forceFill(['promoted_until' => Carbon::parse($community->promoted_until)->subDays($days)->max(now())])->save();
        }
    }

    public function stop(Community $community): void
    {
        $community->forceFill(['promoted_until' => null])->save();
    }
}
