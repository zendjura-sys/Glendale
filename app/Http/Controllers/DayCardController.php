<?php

namespace App\Http\Controllers;

use App\Services\Profile\DayCard;
use App\Services\Profile\DayCardImage;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\Cache;
use Inertia\Inertia;
use Inertia\Response;

/** Ігрова картка дня для сторіс: сторінка з вибором стилю й сама картинка. */
class DayCardController extends Controller
{
    public function __construct(private readonly DayCard $cards) {}

    public function show(Request $request): JsonResponse|Response
    {
        app(Plugins::class)->ensure('day_card');
        $user = $request->user();
        $card = $this->cards->for($user);
        $data = [
            'date' => $card['date'],
            'closed' => $card['closed'],
            'empty' => $card['games'] === [] && $card['track'] === null,
            // Що є на картці — і що з цього людина може прибрати.
            'parts' => array_values(array_filter(DayCard::PARTS, fn (string $part) => ! empty($card[$part]))),
            // Змінився день чи дані — інша адреса картинки, а не стара з кеша.
            'version' => substr(md5((string) json_encode([$card, $user->username, $user->avatar_path])), 0, 10),
            'url' => url('/'.$user->username),
        ];

        return $request->expectsJson() ? response()->json($data) : Inertia::render('recaps/day-card', $data);
    }

    public function image(Request $request, string $style, DayCardImage $image): HttpResponse
    {
        app(Plugins::class)->ensure('day_card');
        $user = $request->user();
        $hide = array_values(array_intersect(DayCard::PARTS, explode(',', (string) $request->query('hide', ''))));
        $card = $this->cards->for($user);
        if (in_array('games', $hide, true)) {
            [$card['games'], $card['minutes'], $card['mates']] = [[], 0, []];
        }
        if (in_array('mates', $hide, true)) {
            $card['mates'] = [];
        }
        if (in_array('track', $hide, true)) {
            $card['track'] = null;
        }
        $key = 'day-card.'.$user->id.'.'.$style.'.'.md5((string) json_encode([$card, $user->username, $user->avatar_path]));
        $jpeg = base64_decode((string) Cache::remember($key, now()->addMinutes(10), fn () => base64_encode($image->jpeg($user, $card, $style))));

        return response($jpeg, 200, ['Content-Type' => 'image/jpeg', 'Cache-Control' => 'private, max-age=600']);
    }
}
