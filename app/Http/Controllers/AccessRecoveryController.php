<?php

namespace App\Http\Controllers;

use App\Models\AccessRecovery;
use App\Services\Auth\AccessRecoveries;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Повернення доступу через підтримку: прохання гостя, посилання з листів, скасування власником. */
class AccessRecoveryController extends Controller
{
    public function __construct(private readonly AccessRecoveries $recoveries) {}

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'login' => ['required', 'string', 'max:190'],
            'contact_email' => ['required', 'email', 'max:190'],
            'story' => ['required', 'string', 'min:20', 'max:2000'],
        ]);
        $this->recoveries->ask($data['login'], $data['contact_email'], $data['story']);

        return response()->json(['message' => 'Запит прийнято. Якщо такий акаунт є, відповідь надійде на вказану пошту.']);
    }

    public function open(AccessRecovery $recovery): RedirectResponse
    {
        $url = $this->recoveries->resetUrl($recovery);

        return $url !== null ? redirect()->away($url) : redirect('/account-recovery')->with('status', 'Посилання більше не діє.');
    }

    /** Лист відкривають і поштові сканери, тому скасування — лише кнопкою. */
    public function confirmCancel(AccessRecovery $recovery, Request $request): Response
    {
        return Inertia::render('auth/recovery-cancel', [
            'action' => $request->getRequestUri(),
            'open' => in_array($recovery->status, AccessRecovery::OPEN, true),
        ]);
    }

    public function cancel(AccessRecovery $recovery): RedirectResponse
    {
        $this->recoveries->cancel($recovery);

        return redirect('/login')->with('status', 'Запит скасовано. Про всяк випадок змініть пароль.');
    }
}
