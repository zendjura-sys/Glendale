<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Services\Uploads\ResumableUploads;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Файли, завантажені частинами (`_upload[поле]`), стають звичайними файлами запиту. */
class AttachUploads
{
    public function __construct(private readonly ResumableUploads $uploads) {}

    public function handle(Request $request, Closure $next): Response
    {
        if ($request->input('_upload') === null) {
            return $next($request);
        }
        $used = $this->uploads->attach($request);
        $response = $next($request);
        // Форму відхилено (наприклад, немає назви) — файл лишаємо: людина виправить поле, а не чекатиме знову.
        $failed = $response->getStatusCode() >= 400 || ($request->hasSession() && $request->session()->has('errors'));
        $user = $request->user();
        if (! $failed && $user instanceof User) {
            foreach ($used as $id) {
                $this->uploads->forget($user, $id);
            }
        }

        return $response;
    }
}
