<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Account\PrivacyCheck;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Перевірка приватності: що про людину бачать інші, з перемикачами на місці (сайт і застосунок). */
class PrivacyCheckController extends Controller
{
    public function __construct(private readonly PrivacyCheck $check) {}

    public function edit(Request $request): Response|JsonResponse
    {
        $state = $this->check->for($this->user($request));

        return $request->wantsJson() && ! $request->header('X-Inertia')
            ? response()->json($state)
            : Inertia::render('settings/privacy-check', [...$state, ...AppearanceController::close($this->user($request))]);
    }

    public function show(Request $request): JsonResponse
    {
        return response()->json($this->check->for($this->user($request)));
    }

    public function update(Request $request): JsonResponse
    {
        $user = $this->user($request);
        $this->check->update($user, $request->validate($this->check->rules($user)));

        return response()->json($this->check->for($user->refresh()));
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
