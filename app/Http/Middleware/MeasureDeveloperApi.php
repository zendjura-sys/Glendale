<?php

namespace App\Http\Middleware;

use App\Services\Status\ApiMetrics;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Рахує запити до публічного API для сторінки статусу (див. ApiMetrics). */
class MeasureDeveloperApi
{
    public function __construct(private ApiMetrics $metrics) {}

    public function handle(Request $request, Closure $next): Response
    {
        $start = hrtime(true);
        $response = $next($request);
        rescue(fn () => $this->metrics->record($response->getStatusCode(), (int) round((hrtime(true) - $start) / 1e6)), report: false);

        return $response;
    }
}
