<?php

namespace App\Http\Controllers;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\TimeCapsule;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Notify\DayRecap;
use App\Services\Notify\MyWeek;
use App\Services\Wellbeing\PlayBalance;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/** «Підсумок дня», «Мій тиждень», капсула часу й перемикачі розумних сповіщень. */
class RecapController extends Controller
{
    /** Перемикачі: зведення раз на день, «Що пропустили», «Цього дня», «Мій тиждень», «Підсумок дня». */
    public const SWITCHES = ['notify_digest' => false, 'missed_you' => true, 'memories_notify' => true, 'my_week' => true, 'day_recap' => true];

    public function settings(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json(collect(self::SWITCHES)->map(fn (bool $default, string $key) => $user->pref($key, $default) === true)->all());
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $rules = collect(self::SWITCHES)->map(fn () => ['sometimes', 'boolean'])->all();
        $data = $request->validate($rules);
        $request->user()->mergePref(array_map(fn ($v) => (bool) $v, $data));

        return $this->settings($request);
    }

    /** «Підсумок дня»: картка лобі (JSON) і сторінка. Час рахується за поясом пристрою. */
    public function day(Request $request, DayRecap $recap): JsonResponse|Response
    {
        app(Plugins::class)->ensure('day_recap');
        $data = $request->validate(['tz' => ['nullable', 'string', 'max:64'], 'offset' => ['nullable', 'integer', 'between:-840,840']]);
        $user = $request->user();
        if (! isset($data['tz']) && isset($data['offset'])) {
            $data['tz'] = $recap->zoneFor($user, (int) $data['offset']);
        }
        $tz = $recap->zone($user, $data['tz'] ?? null);
        // Пам’ятаємо пояс: вечірнє зведення у фоні теж має знати, чи настав вечір у людини.
        if (isset($data['tz']) && $data['tz'] === $tz && $user->pref('tz', DayRecap::TZ) !== $tz) {
            $user->mergePref(['tz' => $tz]);
        }
        $day = $recap->for($user, $tz);

        return $request->expectsJson() ? response()->json($day) : Inertia::render('recaps/day', ['day' => $day]);
    }

    /** Сховати картку на сьогодні; сторінка лишається доступною. */
    public function hideDay(Request $request, DayRecap $recap): JsonResponse
    {
        app(Plugins::class)->ensure('day_recap');
        $user = $request->user();
        $user->mergePref(['day_recap_hidden' => CarbonImmutable::now($recap->zone($user))->toDateString()]);

        return response()->json(['hidden' => true]);
    }

    public function week(Request $request, MyWeek $week): JsonResponse|Response
    {
        app(Plugins::class)->ensure('my_week');
        $data = $week->for($request->user());

        return $request->expectsJson() ? response()->json($data) : Inertia::render('recaps/my-week', ['week' => $data]);
    }

    /** Баланс гри й життя: тиждень і ціль. */
    public function balance(Request $request, PlayBalance $balance): JsonResponse
    {
        app(Plugins::class)->ensure('play_balance');

        return response()->json($balance->week($request->user()));
    }

    public function saveBalance(Request $request, PlayBalance $balance): JsonResponse
    {
        app(Plugins::class)->ensure('play_balance');
        $data = $request->validate([
            'goal_hours' => ['nullable', 'integer', 'min:1', 'max:168'],
            'remind' => ['sometimes', 'boolean'],
            'enabled' => ['sometimes', 'boolean'],
        ]);
        $user = $request->user();
        $balance->save(
            $user,
            isset($data['goal_hours']) ? (int) $data['goal_hours'] : null,
            (bool) ($data['remind'] ?? true),
            (bool) ($data['enabled'] ?? true),
        );

        return response()->json($balance->week($user->refresh()));
    }

    public function capsules(Request $request, FriendshipService $friends): JsonResponse|Response
    {
        app(Plugins::class)->ensure('time_capsule');
        $user = $request->user();
        $card = fn (TimeCapsule $c, bool $mine) => [
            'id' => $c->id,
            'to_type' => $c->to_type,
            'to' => $this->recipientLabel($c),
            'author' => $c->author->toCard(),
            'open_at' => $c->open_at->toIso8601String(),
            'opened' => $c->delivered_at !== null,
            // Текст — лише після відкриття (автор бачить свій завжди).
            'body' => $mine || $c->delivered_at !== null ? $c->body : null,
            'mine' => $mine,
        ];
        $data = [
            'received' => TimeCapsule::query()->for($user)->whereNotNull('delivered_at')->with('author')->latest('open_at')->limit(50)->get()
                ->map(fn (TimeCapsule $c) => $card($c, false))->values(),
            'waiting' => TimeCapsule::query()->for($user)->whereNull('delivered_at')->where('author_id', '!=', $user->id)->count(),
            'sent' => TimeCapsule::query()->where('author_id', $user->id)->with('author')->latest()->limit(50)->get()
                ->map(fn (TimeCapsule $c) => $card($c, true))->values(),
            'friends' => User::query()->whereIn('id', $friends->friendIds($user))->orderBy('name')->limit(200)->get()->map(fn (User $u) => $u->toCard())->values(),
            'families' => Family::query()->whereIn('id', FamilyMember::query()->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->pluck('family_id'))
                ->get()->map(fn (Family $f) => ['id' => $f->id, 'name' => $f->name, 'tag' => $f->tag])->values(),
        ];

        return $request->expectsJson() ? response()->json($data) : Inertia::render('recaps/capsules', $data);
    }

    public function storeCapsule(Request $request, FriendshipService $friends): JsonResponse
    {
        app(Plugins::class)->ensure('time_capsule');
        $user = $request->user();
        $data = $request->validate([
            'to_type' => ['required', 'in:'.implode(',', TimeCapsule::TO)],
            'to_id' => ['nullable', 'integer'],
            'body' => ['required', 'string', 'max:2000'],
            // month / year / anniversary (річниця сім’ї) або точна дата.
            'when' => ['required', 'string', 'max:20'],
        ]);
        $toId = $data['to_type'] === 'self' ? null : (int) ($data['to_id'] ?? 0);
        if ($data['to_type'] === 'user' && ! in_array($toId, $friends->friendIds($user), true)) {
            throw ValidationException::withMessages(['to_id' => 'Капсулу можна надіслати лише другу.']);
        }
        $family = $data['to_type'] === 'family' ? Family::query()->find($toId) : null;
        if ($data['to_type'] === 'family' && ($family === null || ! FamilyMember::query()->where('family_id', $toId)->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->exists())) {
            throw ValidationException::withMessages(['to_id' => 'Капсулу можна надіслати лише своїй сім’ї.']);
        }
        if (TimeCapsule::query()->where('author_id', $user->id)->whereNull('delivered_at')->count() >= 50) {
            throw ValidationException::withMessages(['body' => 'Забагато закритих капсул: дочекайтеся, поки відкриються попередні.']);
        }
        $capsule = TimeCapsule::query()->create([
            'author_id' => $user->id,
            'to_type' => $data['to_type'],
            'to_id' => $toId,
            'body' => $data['body'],
            'open_at' => $this->openAt($data['when'], $family),
        ]);

        return response()->json(['id' => $capsule->id, 'open_at' => $capsule->open_at->toIso8601String()], 201);
    }

    public function destroyCapsule(Request $request, TimeCapsule $capsule): JsonResponse
    {
        abort_unless($capsule->author_id === $request->user()->id && $capsule->delivered_at === null, 403);
        $capsule->delete();

        return response()->json(['ok' => true]);
    }

    private function openAt(string $when, ?Family $family): CarbonImmutable
    {
        $now = CarbonImmutable::now('Europe/Kyiv');
        if ($when === 'month') {
            return $now->addMonth();
        }
        if ($when === 'year') {
            return $now->addYear();
        }
        if ($when === 'anniversary') {
            if ($family === null) {
                throw ValidationException::withMessages(['when' => 'Річниця є лише в сім’ї.']);
            }
            $next = CarbonImmutable::parse($family->created_at)->setYear($now->year)->setTime(10, 0);

            return $next->lte($now) ? $next->addYear() : $next;
        }
        try {
            $date = CarbonImmutable::parse($when, 'Europe/Kyiv')->setTime(10, 0);
        } catch (\Throwable) {
            throw ValidationException::withMessages(['when' => 'Невідома дата.']);
        }
        if ($date->lte($now) || $date->gt($now->addYears(10))) {
            throw ValidationException::withMessages(['when' => 'Дата має бути в майбутньому (до 10 років).']);
        }

        return $date;
    }

    private function recipientLabel(TimeCapsule $capsule): ?string
    {
        return match ($capsule->to_type) {
            'user' => User::query()->find($capsule->to_id)?->name,
            'family' => Family::query()->find($capsule->to_id)?->name,
            default => null,
        };
    }
}
