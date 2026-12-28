<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\ClanMatch;
use App\Models\User;
use App\Services\Clans\ClanScrims;
use App\Support\Plugins\Plugins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;

/** Скріми кланів: запропонувати, відповісти, перенести, внести й підтвердити рахунок. */
class ClanScrimController extends Controller
{
    public const ACTIONS = ['accept', 'decline', 'cancel', 'confirm', 'dispute', 'reschedule', 'report'];

    public function __construct(private readonly ClanScrims $scrims, Plugins $plugins)
    {
        $plugins->ensure('clan_scrims');
    }

    public function store(Request $request, Clan $clan): RedirectResponse
    {
        $data = $request->validate([
            'tag' => ['required', 'string', 'max:6'],
            'starts_at' => ['required', 'date'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);
        $this->scrims->propose($clan, $this->user($request), $data['tag'], $this->time($data['starts_at']), trim((string) ($data['note'] ?? '')) ?: null);

        return $this->done('Пропозицію скріму надіслано.');
    }

    public function act(Request $request, Clan $clan, ClanMatch $match, string $action): RedirectResponse
    {
        $user = $this->user($request);
        switch ($action) {
            case 'accept':
                $this->scrims->accept($clan, $match, $user);
                break;
            case 'decline':
                $this->scrims->decline($clan, $match, $user);
                break;
            case 'cancel':
                $this->scrims->cancel($clan, $match, $user);
                break;
            case 'confirm':
                $this->scrims->confirm($clan, $match, $user);
                break;
            case 'dispute':
                $this->scrims->dispute($clan, $match, $user);
                break;
            case 'reschedule':
                $data = $request->validate(['starts_at' => ['required', 'date']]);
                $this->scrims->reschedule($clan, $match, $user, $this->time($data['starts_at']));
                break;
            case 'report':
                $data = $request->validate(['score_home' => ['required', 'integer', 'min:0', 'max:999'], 'score_away' => ['required', 'integer', 'min:0', 'max:999']]);
                $this->scrims->report($clan, $match, $user, (int) $data['score_home'], (int) $data['score_away']);
                break;
            default:
                abort(404);
        }

        return $this->done(match ($action) {
            'accept' => 'Скрім прийнято.',
            'decline' => 'Скрім відхилено.',
            'cancel' => 'Скрім скасовано.',
            'confirm' => 'Рахунок підтверджено.',
            'dispute' => 'Рахунок повернуто на узгодження.',
            'reschedule' => 'Новий час надіслано суперникові.',
            default => 'Рахунок надіслано на підтвердження.',
        });
    }

    /** Час із форми — київський; застосунок надсилає його вже зі зсувом. */
    private function time(string $value): Carbon
    {
        return Carbon::parse($value, 'Europe/Kyiv')->utc();
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    private function done(string $message): RedirectResponse
    {
        Inertia::flash('toast', ['type' => 'success', 'message' => $message]);

        return back();
    }
}
