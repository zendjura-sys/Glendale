<?php

namespace App\Http\Middleware;

use App\Services\System\SiteUpdate;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Кожна відповідь API каже, на коли заплановано оновлення сайту: застосунок сам покаже й прибере оголошення. */
class AnnounceSiteUpdate
{
    public function __construct(private readonly SiteUpdate $update) {}

    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $at = $this->update->plannedAt();
        if ($at !== null) {
            $response->headers->set('X-Site-Update-At', (string) $at);
        }

        return $response;
    }
}
