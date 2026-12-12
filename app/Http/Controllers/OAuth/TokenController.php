<?php

namespace App\Http\Controllers\OAuth;

use App\Http\Controllers\Controller;
use App\Services\Families\FamilyAssetSync;
use App\Services\Servers\ServerOAuth;
use App\Services\Servers\ServerQuests;
use App\Services\Servers\ServerWhitelist;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Публічні кінцеві точки OAuth для серверів: токен, профіль гравця й синхронізація. */
class TokenController extends Controller
{
    public function __construct(private readonly ServerOAuth $oauth) {}

    public function token(Request $request): JsonResponse
    {
        [$clientId, $secret] = $this->credentials($request);
        if (($request->input('grant_type') ?? '') !== 'authorization_code' || ! is_string($request->input('code'))) {
            return response()->json(['error' => 'unsupported_grant_type'], 400);
        }

        return response()->json($this->oauth->exchange(
            $clientId,
            $secret,
            $request->input('code'),
            (string) $request->input('redirect_uri', ''),
            is_string($request->input('code_verifier')) ? $request->input('code_verifier') : null,
        ))->header('Cache-Control', 'no-store');
    }

    public function userinfo(Request $request): JsonResponse
    {
        return response()->json($this->oauth->userinfo($this->oauth->token($request->bearerToken())));
    }

    public function sync(Request $request): JsonResponse
    {
        [$clientId, $secret] = $this->credentials($request);
        $client = $this->oauth->client($clientId, $secret);
        $data = $request->validate([
            'online' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'max' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'queue' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'players' => ['nullable', 'array', 'max:5000'],
            'players.*.user_id' => ['required', 'integer'],
            'players.*.nickname' => ['nullable', 'string', 'max:60'],
            'players.*.online' => ['nullable', 'boolean'],
        ]);

        return response()->json($this->oauth->sync($client, $data));
    }

    /** Майно сімей з підключеного сервера: машини, будинки, бізнеси (див. FamilyAssetSync). */
    public function assets(Request $request, FamilyAssetSync $assets): JsonResponse
    {
        [$clientId, $secret] = $this->credentials($request);
        $client = $this->oauth->client($clientId, $secret);
        $data = $request->validate([
            'assets' => ['nullable', 'array', 'max:2000'],
            'assets.*.id' => ['required', 'string', 'max:64'],
            'assets.*.family' => ['required', 'string', 'max:64'],
            'assets.*.kind' => ['required', 'string', 'max:16'],
            'assets.*.name' => ['required', 'string', 'max:80'],
            'assets.*.details' => ['nullable', 'string', 'max:120'],
            'assets.*.condition' => ['nullable', 'string', 'max:16'],
            'assets.*.owner_user_id' => ['nullable', 'integer'],
            'assets.*.holder_user_id' => ['nullable', 'integer'],
            'removed' => ['nullable', 'array', 'max:2000'],
            'removed.*.id' => ['required', 'string', 'max:64'],
            'removed.*.family' => ['required', 'string', 'max:64'],
        ]);

        /** @var array{assets?: list<array<string, mixed>>, removed?: list<array{id: string, family: string}>} $data */
        return response()->json($assets->sync($client, $data));
    }

    /** Квести сервера: прогрес/виконання гравцем (вид «server» чи «streak»). */
    public function questProgress(Request $request, ServerQuests $quests, int $quest): JsonResponse
    {
        [$clientId, $secret] = $this->credentials($request);
        $client = $this->oauth->client($clientId, $secret);
        $data = $request->validate(['user_id' => ['required', 'integer'], 'progress' => ['nullable', 'integer', 'min:0', 'max:1000']]);

        return response()->json($quests->serverProgress($client, $quest, (int) $data['user_id'], isset($data['progress']) ? (int) $data['progress'] : null));
    }

    /** Черга нагород за квести, які сервер має видати в грі. */
    public function questRewards(Request $request, ServerQuests $quests): JsonResponse
    {
        [$clientId, $secret] = $this->credentials($request);

        return response()->json(['rewards' => $quests->rewards($this->oauth->client($clientId, $secret))]);
    }

    public function questRewardAck(Request $request, ServerQuests $quests, int $reward): JsonResponse
    {
        [$clientId, $secret] = $this->credentials($request);

        return response()->json(['ok' => $quests->ack($this->oauth->client($clientId, $secret), $reward)]);
    }

    /** Статус гравця у вайтлисті за GC ID (без входу гравця). */
    public function whitelist(Request $request, ServerWhitelist $whitelist, int $user): JsonResponse
    {
        [$clientId, $secret] = $this->credentials($request);
        $client = $this->oauth->client($clientId, $secret);

        return response()->json(['user_id' => $user, 'status' => $whitelist->status($client->server, $user)]);
    }

    /**
     * Дані клієнта: заголовок Basic або поля client_id і client_secret.
     *
     * @return array{0: string, 1: string|null}
     */
    private function credentials(Request $request): array
    {
        if ($request->getUser() !== null) {
            return [(string) $request->getUser(), $request->getPassword()];
        }

        return [(string) $request->input('client_id', ''), is_string($request->input('client_secret')) ? $request->input('client_secret') : null];
    }
}
