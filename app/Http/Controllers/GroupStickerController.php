<?php

namespace App\Http\Controllers;

use App\Models\Message;
use App\Models\Sticker;
use App\Models\StickerPack;
use App\Services\Chat\GroupStickers;
use App\Support\Plugins\Plugins;
use App\Support\StickerFiles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Стікери й емодзі сім'ї, клану чи сервера: завантажують керівники, надсилають учасники в будь-якому чаті.
 */
class GroupStickerController extends Controller
{
    public function __construct(private readonly GroupStickers $stickers) {}

    public function show(Request $request, string $type, int $id): Response|JsonResponse
    {
        $this->guard($type);
        $card = $this->stickers->groupCard($type, $id);
        abort_if($card === null, 404);
        $user = $request->user();
        $manage = $this->stickers->canManage($user, $type, $id);
        abort_unless($manage || $this->stickers->isMember($user, $type, $id), 403, 'Набір бачать учасники групи.');
        $pack = StickerPack::query()->with('stickers')->where('owner_type', $type)->where('owner_id', $id)->first();
        $props = [
            'group' => $card,
            'pack' => $pack === null ? null : ['id' => $pack->id, 'name' => $pack->name, 'stickers' => array_values($pack->stickers->map->toCard()->all())],
            'can_manage' => $manage,
            'limit' => GroupStickers::MAX,
        ];

        return $request->expectsJson() ? response()->json($props) : Inertia::render('stickers/group', $props);
    }

    public function upload(Request $request, string $type, int $id): RedirectResponse|JsonResponse
    {
        $this->guard($type);
        abort_unless($this->stickers->canManage($request->user(), $type, $id), 403, 'Набір змінюють керівники.');
        $request->validate([
            'stickers' => ['required', 'array', 'max:20'],
            'stickers.*' => StickerFiles::rules(512, 512),
            'shortcodes' => ['nullable', 'array'],
            'shortcodes.*' => ['nullable', 'string', 'regex:/^[a-z0-9_]{2,32}$/'],
        ], [
            'stickers.*.mimetypes' => 'Підтримуються PNG, WebP, GIF і відеостікери WebM.',
            'shortcodes.*.regex' => 'Код емодзі — латиниця, цифри й «_», 2–32 символи.',
        ]);
        $card = $this->stickers->groupCard($type, $id);
        abort_if($card === null, 404);
        $pack = StickerPack::query()->firstOrCreate(
            ['owner_type' => $type, 'owner_id' => $id],
            ['slug' => substr($type, 0, 1).$id.'_'.Str::lower(Str::random(6)), 'name' => $card['name'], 'is_active' => true, 'is_plus' => false, 'position' => 900],
        );
        $raw = $request->file('stickers', []);
        $files = is_array($raw) ? array_values($raw) : [$raw];
        abort_if($pack->stickers()->count() + count($files) > GroupStickers::MAX, 422, 'У наборі може бути до '.GroupStickers::MAX.' стікерів.');
        $codes = (array) $request->input('shortcodes', []);
        $position = (int) $pack->stickers()->max('position');
        foreach ($files as $i => $file) {
            $code = isset($codes[$i]) && is_string($codes[$i]) && $codes[$i] !== '' ? $codes[$i] : null;
            $pack->stickers()->create([
                'path' => $file->storeAs("stickers/{$pack->slug}", Str::random(24).'.'.StickerFiles::extension($file), 'public'),
                'position' => ++$position,
                'shortcode' => $code !== null && ! $pack->stickers()->where('shortcode', $code)->exists() ? $code : null,
            ]);
        }
        Log::info('group stickers: added', ['type' => $type, 'id' => $id, 'count' => count($files), 'by' => $request->user()->id]);

        return $request->expectsJson() ? response()->json(['ok' => true]) : back();
    }

    public function update(Request $request, string $type, int $id, Sticker $sticker): RedirectResponse|JsonResponse
    {
        $this->guard($type);
        abort_unless($this->stickers->canManage($request->user(), $type, $id), 403);
        $pack = $this->packOf($sticker, $type, $id);
        $data = $request->validate(['shortcode' => ['nullable', 'string', 'regex:/^[a-z0-9_]{2,32}$/', Rule::unique('stickers', 'shortcode')->where('sticker_pack_id', $pack->id)->ignore($sticker->id)]]);
        $sticker->update(['shortcode' => $data['shortcode'] ?? null]);

        return $request->expectsJson() ? response()->json(['sticker' => $sticker->toCard()]) : back();
    }

    public function destroy(Request $request, string $type, int $id, Sticker $sticker): RedirectResponse|JsonResponse
    {
        $this->guard($type);
        abort_unless($this->stickers->canManage($request->user(), $type, $id), 403);
        $this->packOf($sticker, $type, $id);
        $sticker->delete();
        // Файл лишається, якщо стікер уже надсилали: старі повідомлення не ламаються.
        if (! Message::query()->where('type', Message::TYPE_STICKER)->where('meta->sticker->id', $sticker->id)->exists()) {
            Storage::disk('public')->delete($sticker->path);
        }
        Log::info('group stickers: removed', ['type' => $type, 'id' => $id, 'sticker' => $sticker->id, 'by' => $request->user()->id]);

        return $request->expectsJson() ? response()->json(['ok' => true]) : back();
    }

    private function guard(string $type): void
    {
        app(Plugins::class)->ensure($type === 'user' ? 'personal_stickers' : 'group_stickers');
        abort_unless(in_array($type, GroupStickers::OWNERS, true), 404);
    }

    private function packOf(Sticker $sticker, string $type, int $id): StickerPack
    {
        $pack = $sticker->pack;
        abort_unless($pack !== null && $pack->owner_type === $type && $pack->owner_id === $id, 404);

        return $pack;
    }
}
