<?php

namespace App\Services\Party;

use App\Events\Calls\BoardOpened;
use App\Models\Call;
use App\Models\CallParticipant;
use App\Models\Clan;
use App\Models\Conversation;
use App\Models\Family;
use App\Models\TacticBoard;
use App\Models\User;
use App\Models\VoiceParticipant;
use App\Models\VoiceRoom;
use App\Models\VoiceRoomEvent;
use App\Services\ImageStorage;
use App\Services\Voice\VoiceRooms;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Та сама тактична дошка, але для дзвінка чи голосової кімнати: одна на розмову, лише для тих, хто
 * зараз у ній. Ведучий — хто відкрив; якщо він вийшов, ним стає перший, хто діє як ведучий.
 */
class RoomBoards
{
    /** Незбережена дошка живе добу після останнього штриха. */
    public const KEEP_HOURS = 24;

    public function open(User $user, string $key): TacticBoard
    {
        abort_unless($this->inside($user, $key), 403, 'Ви не в цій розмові.');

        return Cache::lock('room-board:'.$key, 10)->block(5, function () use ($user, $key) {
            $board = TacticBoard::query()->where('room_key', $key)->where('saved', false)->latest('id')->first();
            if ($board !== null) {
                return $board;
            }
            $board = TacticBoard::query()->create(['user_id' => $user->id, 'room_key' => $key, 'map' => 'blank', 'title' => 'Дошка розмови', 'strokes' => [], 'saved' => false]);
            VoiceRoomEvent::query()->create(['room_key' => $key, 'user_id' => $user->id, 'kind' => 'board', 'payload' => ['id' => $board->id], 'created_at' => now()]);
            $others = array_values(array_diff($this->people($key), [$user->id]));
            if ($others !== []) {
                rescue(fn () => broadcast(new BoardOpened($board->id, $user->first_name ?: $user->name, $others)));
            }

            return $board;
        });
    }

    public function inside(User $user, string $key): bool
    {
        return in_array($user->id, $this->people($key), true);
    }

    /** @return list<int> хто зараз у розмові */
    private function people(string $key): array
    {
        if (preg_match('/^(room|call)-(\d+)$/', $key, $m) !== 1) {
            return [];
        }
        $ids = $m[1] === 'room'
            ? VoiceParticipant::query()->where('voice_room_id', (int) $m[2])->pluck('user_id')
            : CallParticipant::query()->where('call_id', (int) $m[2])->where('state', CallParticipant::STATE_JOINED)->pluck('user_id');

        return array_values(array_map(intval(...), $ids->all()));
    }

    public function isHost(TacticBoard $board, User $user): bool
    {
        if ($board->user_id === $user->id) {
            return true;
        }

        return $board->room_key !== null && ! $board->saved && $this->inside($user, $board->room_key) && ! $this->inside($board->user, $board->room_key);
    }

    /** Дія ведучого: коли попередній вийшов, місце переходить тому, хто її робить. */
    public function asHost(TacticBoard $board, User $user): void
    {
        abort_unless($this->isHost($board, $user), 403, 'Це може лише ведучий дошки.');
        $board->user_id = $user->id;
    }

    public function setImage(TacticBoard $board, User $user, ?UploadedFile $file): TacticBoard
    {
        $this->asHost($board, $user);
        $old = $board->image_path;
        $board->image_path = $file === null ? null : $this->store($file);
        $board->version++;
        $board->save();
        if ($old !== null) {
            Storage::disk('local')->delete($old);
        }

        return $board;
    }

    /** Скріншот чужої бази чи чату не має відкриватися за посиланням: лежить поза публічною текою. */
    private function store(UploadedFile $file): string
    {
        $stored = app(ImageStorage::class)->store($file, 'boards-tmp', 1600)['path'];
        $path = 'boards/'.Str::random(32).'.'.pathinfo($stored, PATHINFO_EXTENSION);
        Storage::disk('local')->put($path, (string) Storage::disk('public')->get($stored));
        app(ImageStorage::class)->delete($stored);

        return $path;
    }

    public function copyImage(TacticBoard $board): ?string
    {
        if ($board->image_path === null || ! Storage::disk('local')->exists($board->image_path)) {
            return null;
        }
        $path = 'boards/'.Str::random(32).'.'.pathinfo($board->image_path, PATHINFO_EXTENSION);
        Storage::disk('local')->copy($board->image_path, $path);

        return $path;
    }

    /** Чат розмови, куди людина може надіслати дошку картинкою. */
    public function chatId(TacticBoard $board, User $viewer): ?int
    {
        if ($board->room_key === null) {
            return null;
        }
        [$type, $id] = explode('-', $board->room_key);
        $chat = null;
        if ($type === 'call') {
            $chat = Call::query()->whereKey((int) $id)->value('conversation_id');
        } elseif (($room = VoiceRoom::query()->find((int) $id)) instanceof VoiceRoom) {
            $owner = in_array($room->owner_type, [VoiceRoom::OWNER_FAMILY, VoiceRoom::OWNER_CLAN], true) ? app(VoiceRooms::class)->ownerOf($room) : null;
            $chat = $owner instanceof Family || $owner instanceof Clan ? $owner->conversation_id : null;
        }
        $conversation = $chat === null ? null : Conversation::query()->whereKey($chat)->first();

        return $conversation?->participantFor($viewer) === null ? null : $conversation->id;
    }

    public function delete(TacticBoard $board): void
    {
        if ($board->image_path !== null) {
            Storage::disk('local')->delete($board->image_path);
        }
        $board->delete();
    }

    /** Дошки давно закінчених розмов; збережені «собі» лишаються. */
    public function purge(): int
    {
        $old = TacticBoard::query()->whereNotNull('room_key')->where('saved', false)->where('updated_at', '<', now()->subHours(self::KEEP_HOURS))->limit(200)->get();
        $old->each(fn (TacticBoard $board) => $this->delete($board));

        return $old->count();
    }
}
