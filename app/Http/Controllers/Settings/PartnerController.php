<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\Clan;
use App\Models\User;
use App\Services\Partners\Packs;
use App\Services\Partners\Partners;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * «Партнерство й пакети»: партнерські програми (заявка, статус, привілеї) і платні пакети
 * «Студія+» та «Клан+». Купівля — карткою через банк (POST /plus/billing/purchase, товари studio_month
 * і clan_month); у застосунку — лише статус (оплата в застосунку — тільки Google Play).
 */
class PartnerController extends Controller
{
    public function __construct(private readonly Partners $partners) {}

    public function edit(Request $request): Response
    {
        return Inertia::render('settings/partner', $this->state($request->user()));
    }

    public function show(Request $request): JsonResponse
    {
        return response()->json($this->state($request->user()));
    }

    public function store(Request $request): JsonResponse
    {
        /** @var array{program: string, note?: string|null, link?: string|null} $data */
        $data = $request->validate([
            'program' => ['required', 'string', Rule::in(array_keys(Partners::programs()))],
            'note' => ['nullable', 'string', 'max:1000'],
            'link' => ['nullable', 'url', 'max:500'],
        ], ['program.in' => 'Оберіть програму зі списку.']);
        $this->partners->request($request->user(), $data);

        return response()->json([...$this->state($request->user()), 'message' => 'Заявку надіслано. Відповідь прийде в сповіщення.']);
    }

    /** @return array<string, mixed> */
    private function state(User $user): array
    {
        return [
            ...$this->partners->overview($user),
            'studio' => Packs::studioCard($user),
            'clan_pack' => Packs::pack('clan'),
            'clans' => Clan::query()->where('owner_id', $user->id)->orderBy('name')->get()
                ->map(fn (Clan $c) => ['id' => $c->id, 'name' => $c->name, 'type' => $c->type, 'plus' => Packs::clanCard($c)])->all(),
        ];
    }
}
