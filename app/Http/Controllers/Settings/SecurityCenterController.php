<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\ApiToken;
use App\Models\User;
use App\Services\Auth\AccountSecurity;
use App\Services\Auth\FriendRecovery;
use App\Services\Auth\SecurityCheck;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Password;
use Inertia\Inertia;
use Inertia\Response;

/** Перевірка безпеки, «Це не я», довірені друзі й відновлення через них. */
class SecurityCenterController extends Controller
{
    public function __construct(private readonly FriendRecovery $recovery, private readonly AccountSecurity $security) {}

    public function check(Request $request, SecurityCheck $check): JsonResponse
    {
        return response()->json($check->for($this->user($request)));
    }

    /**
     * «Це не я» зі сповіщення про новий вхід: завершуємо всі інші входи й надсилаємо лист для нового пароля.
     */
    public function notMe(Request $request): JsonResponse|RedirectResponse
    {
        $user = $this->user($request);
        $keepSession = $request->hasSession() ? $request->session()->getId() : null;
        $keepToken = $request->attributes->get('api_token_id');
        $tokens = ApiToken::query()->where('user_id', $user->id)->when($keepToken !== null, fn ($q) => $q->whereKeyNot($keepToken))->pluck('id')->map(fn ($id) => (int) $id)->values()->all();
        $tokens = array_values($tokens);
        $count = $this->security->revoke($user, $keepSession, null, $tokens);
        if ($user->email) {
            Password::broker()->sendResetLink(['email' => $user->email]);
        }
        Log::warning('security: not me', ['user' => $user->id, 'revoked' => $count]);
        $message = 'Інші входи завершено. На пошту надіслали посилання для нового пароля — змініть його й увімкніть 2FA.';

        return $request->expectsJson() ? response()->json(['message' => $message, 'revoked' => $count]) : back()->with('toast', ['type' => 'success', 'message' => $message]);
    }

    /** Те саме з листа (без входу): підписане посилання завершує всі входи. */
    public function notMeSigned(Request $request, User $user): RedirectResponse
    {
        $this->security->revoke($user, null, null, null);
        if ($user->email) {
            Password::broker()->sendResetLink(['email' => $user->email]);
        }
        Log::warning('security: not me (mail)', ['user' => $user->id]);

        return redirect('/login')->with('toast', ['type' => 'success', 'message' => 'Усі входи в акаунт завершено. Перевірте пошту — там посилання для нового пароля.']);
    }

    public function trusted(Request $request): JsonResponse
    {
        return response()->json($this->recovery->state($this->user($request)));
    }

    public function saveTrusted(Request $request): JsonResponse
    {
        $data = $request->validate(['contacts' => ['present', 'array', 'max:5'], 'contacts.*' => ['integer']]);
        $user = $this->user($request);
        $this->recovery->setContacts($user, array_values(array_map('intval', $data['contacts'])));

        return response()->json($this->recovery->state($user));
    }

    public function vouch(Request $request, int $recovery): JsonResponse|Response
    {
        $state = $this->recovery->vouchState($this->user($request), $recovery);

        return $request->wantsJson() ? response()->json($state) : Inertia::render('settings/recovery-vouch', ['request' => $state]);
    }

    public function reveal(Request $request, int $recovery): JsonResponse
    {
        return response()->json($this->recovery->vouchState($this->user($request), $recovery, true));
    }

    /** Гостьова сторінка відновлення: ввести нік чи пошту, потім коди друзів. */
    public function recoveryPage(Request $request): Response
    {
        return Inertia::render('auth/friend-recovery', ['token' => $request->string('token')->toString() ?: null]);
    }

    public function startRecovery(Request $request): JsonResponse
    {
        $data = $request->validate(['login' => ['required', 'string', 'max:190']]);
        $token = $this->recovery->start($data['login'], $request->ip());

        return response()->json([
            'token' => $token,
            'message' => $token !== null
                ? 'Запит надіслано вашим довіреним друзям. Попросіть їх відкрити сповіщення й продиктувати коди.'
                : 'Якщо в акаунта є довірені друзі, ми надіслали їм запит. Інакше скористайтеся відновленням через пошту.',
        ]);
    }

    public function verifyRecovery(Request $request, string $token): JsonResponse
    {
        $data = $request->validate(['codes' => ['required', 'array', 'min:1', 'max:5'], 'codes.*' => ['nullable', 'string', 'max:12']]);

        return response()->json(['reset_url' => $this->recovery->verify($token, array_values(array_map('strval', array_filter($data['codes']))))]);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
