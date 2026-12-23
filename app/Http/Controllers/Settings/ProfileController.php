<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\ProfileDeleteRequest;
use App\Http\Requests\Settings\ProfileUpdateRequest;
use App\Models\UserStream;
use App\Services\Account\AccountDeletion;
use App\Services\Auth\DiscordOAuth;
use App\Services\Auth\FirebaseAuth;
use App\Services\Auth\SocialLogin;
use App\Services\Streams\LiveStreams;
use App\Support\Countries;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;
use Inertia\Response;

class ProfileController extends Controller
{
    /**
     * Show the user's profile settings page.
     */
    public function edit(Request $request, SocialLogin $social, DiscordOAuth $discord, FirebaseAuth $firebase): Response
    {
        $user = $request->user();

        $stream = UserStream::query()->where('user_id', $user->id)->first();

        return Inertia::render('settings/profile', [
            'stream' => $stream ? app(LiveStreams::class)->card($stream, $request->getHost()) : null,
            'mustVerifyEmail' => $user instanceof MustVerifyEmail,
            'status' => $request->session()->get('status'),
            'profile' => [
                'first_name' => $user->first_name,
                'last_name' => $user->last_name,
                'username' => $user->username,
                'email' => $user->email,
                'status' => $user->statusExpired() ? null : $user->status,
                'about' => $user->about,
                'city' => $user->city,
                'country' => $user->country,
                'birthday' => $user->birthday?->toDateString(),
                'gender' => $user->gender,
                'website' => $user->website,
                'is_private' => $user->is_private,
                'message_privacy' => $user->message_privacy,
                'call_privacy' => $user->pref('call_privacy', 'everyone'),
                'group_add' => $user->pref('group_add', 'friends'),
                'email_social' => $user->email_social,
                'news_email' => $user->pref('news_email', false) === true,
            ],
            'countries' => Countries::options(),
            'connections' => $social->connections($user, [
                'discord' => $discord->configured(),
                'google' => $firebase->configured(),
            ]),
        ]);
    }

    /**
     * Update the user's profile information.
     */
    public function update(ProfileUpdateRequest $request): RedirectResponse
    {
        $data = $request->validated();
        $news = array_key_exists('news_email', $data) ? (bool) $data['news_email'] : null;
        unset($data['news_email']);
        $request->user()->fill($request->user()->applyContactPrivacy($data));

        // Статус, змінений у налаштуваннях, — постійний: таймер швидкого статусу знімається.
        if ($request->user()->isDirty('status')) {
            $request->user()->status_until = null;
        }

        if ($request->user()->isDirty('email')) {
            $request->user()->email_verified_at = null;
        }

        $request->user()->save();
        if ($news !== null && $news !== ($request->user()->pref('news_email', false) === true)) {
            $request->user()->mergePref(['news_email' => $news]);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Профіль оновлено.']);

        return to_route('profile.edit');
    }

    /**
     * Delete the user's profile.
     */
    public function destroy(ProfileDeleteRequest $request, AccountDeletion $deletion): RedirectResponse|JsonResponse
    {
        $user = $request->user();

        $deletion->confirm($user, $request->input('password'), $request->input('code'));
        $deletion->request($user, $request->boolean('messages'));
        if ($request->expectsJson() && ! $request->hasSession()) {
            return response()->json(['ok' => true, 'delete_at' => $user->delete_at?->toIso8601String()]);
        }

        Auth::logout();

        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return to_route('login')->with('status', 'Акаунт сховано. Через '.AccountDeletion::DAYS.' днів його буде видалено назавжди. Передумаєте — просто увійдіть.');
    }

    /** Код на пошту замість пароля (вхід через Google). */
    public function deleteCode(Request $request, AccountDeletion $deletion): JsonResponse
    {
        $deletion->sendCode($request->user());

        return response()->json(['ok' => true]);
    }
}
