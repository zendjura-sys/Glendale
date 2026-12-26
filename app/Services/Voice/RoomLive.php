<?php

namespace App\Services\Voice;

use App\Jobs\ImportRoomRecording;
use App\Models\BroadcastRecording;
use App\Models\CallParticipant;
use App\Models\Clan;
use App\Models\Community;
use App\Models\Family;
use App\Models\GtaServer;
use App\Models\ListenParty;
use App\Models\Livecast;
use App\Models\LiveShow;
use App\Models\PartyPost;
use App\Models\User;
use App\Models\VoiceCaption;
use App\Models\VoiceParticipant;
use App\Models\VoiceRoom;
use App\Models\VoiceRoomEvent;
use App\Models\VoiceSound;
use App\Services\Ai\AiException;
use App\Services\Ai\SpeechToText;
use App\Services\FriendshipService;
use App\Services\I18n\AzureTranslator;
use App\Services\ListenParties;
use App\Services\Party\RoomBoards;
use App\Services\System\S3Storage;
use App\Support\Plugins\Plugins;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * «Жива» частина розмови поверх LiveKit: субтитри (з перекладом), звукова панель,
 * спільна музика й караоке, запис подкасту з кімнати. Клієнти опитують `live()` раз на 2 с.
 *
 * Ключ розмови: room-{id} (голосова кімната), call-{id} (дзвінок), show-{id}, livecast-{id} (ефіри).
 */
class RoomLive
{
    public const TYPES = ['room', 'call', 'show', 'livecast'];

    /** Шаблон ключа розмови для маршрутів. */
    public const KEY = '(room|call|show|livecast)-[0-9]+';

    /** Вбудовані звуки панелі (файли — public/sounds/board). */
    public const BUILTIN = [
        'airhorn' => ['Гудок', '📯'],
        'drumroll' => ['Барабани', '🥁'],
        'applause' => ['Оплески', '👏'],
        'victory' => ['Перемога', '🏆'],
        'fail' => ['Провал', '💀'],
        'ding' => ['Дзвіночок', '🔔'],
        'buzzer' => ['Неправильно', '❌'],
        'whoosh' => ['Вжух', '💨'],
    ];

    /** Субтитри живуть добу — для «щойно сказали», не архів. */
    public const KEEP_HOURS = 24;

    public function __construct(
        private readonly VoiceRooms $rooms,
        private readonly SpeechToText $stt,
        private readonly Plugins $plugins,
    ) {}

    /** @return array{0: string, 1: int} */
    public function parse(string $key): array
    {
        abort_unless(preg_match('/^(room|call|show|livecast)-(\d+)$/', $key, $m) === 1, 404);

        return [$m[1], (int) $m[2]];
    }

    /** Чи бачить людина цю розмову (субтитри, звуки). */
    public function canListen(User $user, string $key): bool
    {
        [$type, $id] = $this->parse($key);

        return match ($type) {
            'room' => ($room = VoiceRoom::query()->find($id)) instanceof VoiceRoom && $this->rooms->canEnter($user, $room),
            'call' => CallParticipant::query()->where('call_id', $id)->where('user_id', $user->id)->exists(),
            'show' => LiveShow::query()->whereKey($id)->exists(),
            default => Livecast::query()->whereKey($id)->exists(),
        };
    }

    /** Чи може людина говорити в розмову (надсилати свої субтитри, звуки). */
    public function canSpeak(User $user, string $key): bool
    {
        [$type, $id] = $this->parse($key);

        return match ($type) {
            'show' => LiveShow::query()->whereKey($id)->value('host_id') === $user->id,
            'livecast' => Livecast::query()->whereKey($id)->value('host_id') === $user->id,
            default => $this->canListen($user, $key),
        };
    }

    public function ensure(User $user, string $key, bool $speak = false): void
    {
        abort_unless($speak ? $this->canSpeak($user, $key) : $this->canListen($user, $key), 403, 'Ви не в цій розмові.');
    }

    /**
     * Нове в розмові з моменту останнього опитування.
     *
     * @return array<string, mixed>
     */
    public function live(User $user, string $key, int $afterCaption = 0, int $afterEvent = 0, ?string $lang = null): array
    {
        $this->ensure($user, $key);
        $since = now()->subMinutes(2);
        $captions = VoiceCaption::query()->with('user:id,name,first_name,username,avatar_path')->where('room_key', $key)
            ->where('id', '>', $afterCaption)->where('created_at', '>=', $since)->orderBy('id')->limit(30)->get();
        $events = VoiceRoomEvent::query()->with('user:id,name,first_name,username,avatar_path')->where('room_key', $key)
            ->where('id', '>', $afterEvent)->where('created_at', '>=', now()->subMinute())->orderBy('id')->limit(30)->get();
        $translate = $lang !== null && $lang !== '' && $lang !== 'uk' && $this->plugins->on('voice_translate');
        [$type, $id] = $this->parse($key);
        $room = $type === 'room' ? VoiceRoom::query()->find($id) : null;

        return [
            'captions_on' => $this->captionsOn($key),
            'captions' => array_values($captions->map(fn (VoiceCaption $c) => [
                'id' => $c->id,
                'user' => ['id' => $c->user_id, 'name' => $c->user->name],
                'text' => $translate ? $this->translated($c, (string) $lang) : $c->text,
                'original' => $translate ? $c->text : null,
                'at' => $c->created_at?->toIso8601String(),
            ])->all()),
            'events' => array_values($events->map(fn (VoiceRoomEvent $e) => [
                'id' => $e->id,
                'kind' => $e->kind,
                'user' => $e->user ? ['id' => $e->user->id, 'name' => $e->user->name] : null,
                'payload' => $e->payload ?? [],
            ])->all()),
            'last_caption' => (int) ($captions->last()->id ?? $afterCaption),
            'last_event' => (int) ($events->last()->id ?? $afterEvent),
            'quiet' => (bool) $room?->is_quiet,
            'music' => $room ? $this->musicCard($room) : null,
            'recording' => $room ? $this->recordingCard($room) : null,
        ];
    }

    // Субтитри

    public function captionsOn(string $key): bool
    {
        return (bool) Cache::get('voice:captions:'.$key, false);
    }

    /** Будь-хто в розмові вмикає субтитри для всіх (говорять — і їхні фрази розпізнаються). */
    public function setCaptions(User $user, string $key, bool $on): void
    {
        $this->plugins->ensure('live_captions');
        $this->ensure($user, $key);
        $on ? Cache::put('voice:captions:'.$key, true, now()->addHours(6)) : Cache::forget('voice:captions:'.$key);
        $this->event($key, $user, 'captions', ['on' => $on]);
    }

    /**
     * Шматок мовлення (кілька секунд) — у текст. Без ключа розпізнавання — 422 з поясненням.
     *
     * @return array{id: int, text: string}|null
     */
    public function caption(User $user, string $key, UploadedFile $audio): ?array
    {
        $this->plugins->ensure('live_captions');
        $this->ensure($user, $key, true);
        abort_unless($this->stt->configured(), 422, 'Субтитри ще не підключено: адміністрація не додала ключ розпізнавання.');
        abort_unless($this->captionsOn($key), 422, 'Субтитри в цій розмові вимкнено.');
        $path = $audio->getRealPath();
        if ($path === false) {
            return null;
        }
        try {
            $text = trim(implode(' ', array_map(fn (array $s) => $s['text'], $this->stt->segments($path))));
        } catch (AiException $e) {
            abort(422, $e->getMessage());
        }
        // Whisper на тиші «вигадує» стандартні фрази — відкидаємо найчастіші.
        if ($text === '' || mb_strlen($text) < 2 || preg_match('/^(дякую за перегляд|субтитри|thanks for watching|продовження)/iu', $text) === 1) {
            return null;
        }
        $caption = VoiceCaption::query()->create(['room_key' => $key, 'user_id' => $user->id, 'text' => Str::limit($text, 590, '…'), 'created_at' => now()]);

        return ['id' => $caption->id, 'text' => $caption->text];
    }

    /** Переклад фрази мовою глядача (бета), один раз на мову. */
    public function translated(VoiceCaption $caption, string $lang): string
    {
        return (string) Cache::remember('voice:caption:'.$caption->id.':'.$lang, now()->addDay(), function () use ($caption, $lang) {
            $translator = app(AzureTranslator::class);
            if (! $translator->available()) {
                return $caption->text;
            }
            $target = $translator->target($lang) ?? $lang;

            return $translator->content($caption->text, $target)['text'] ?? $caption->text;
        });
    }

    /** Старі субтитри й події — геть (раз на годину з планувальника). */
    public function purge(): int
    {
        return VoiceCaption::query()->where('created_at', '<', now()->subHours(self::KEEP_HOURS))->delete()
            + app(RoomBoards::class)->purge()
            + VoiceRoomEvent::query()->where('created_at', '<', now()->subHours(2))->delete();
    }

    // Звукова панель

    /**
     * Звуки для панелі: вбудовані, свої й набір групи, якій належить кімната.
     *
     * @return array{builtin: list<array<string, mixed>>, mine: list<array<string, mixed>>, group: list<array<string, mixed>>, group_name: string|null, can_upload_group: bool}
     */
    public function sounds(User $user, ?string $key = null): array
    {
        $owner = $key !== null ? $this->groupOf($key) : null;
        $group = $owner === null ? collect() : VoiceSound::query()->where('owner_type', $owner[0])->where('owner_id', $owner[1])->orderBy('id')->get();

        return [
            'builtin' => array_values(array_map(fn (string $k, array $v) => ['id' => $k, 'name' => $v[0], 'emoji' => $v[1], 'url' => url('/sounds/board/'.$k.'.mp3'), 'mine' => false], array_keys(self::BUILTIN), self::BUILTIN)),
            'mine' => array_values(VoiceSound::query()->where('user_id', $user->id)->whereNull('owner_type')->orderBy('id')->get()->map(fn (VoiceSound $s) => $s->toCard($user))->all()),
            'group' => array_values($group->map(fn (VoiceSound $s) => $s->toCard($user))->all()),
            'group_name' => $owner[2] ?? null,
            'can_upload_group' => $owner !== null && $this->rooms->canManage($user, $this->rooms->owner($owner[0], $owner[1])),
        ];
    }

    /**
     * Звук — усім у кімнаті; не частіше разу на 3 с від людини.
     *
     * @return array<string, mixed>
     */
    public function play(User $user, string $key, string $sound): array
    {
        $this->plugins->ensure('voice_soundboard');
        $this->ensure($user, $key, true);
        $card = $this->soundCard($user, $key, $sound);
        abort_if($card === null, 404, 'Такого звуку немає.');
        abort_if(RateLimiter::tooManyAttempts('voice-sound:'.$user->id, 1), 429, 'Зачекайте кілька секунд.');
        RateLimiter::hit('voice-sound:'.$user->id, 3);
        $this->event($key, $user, 'sound', $card);

        return $card;
    }

    /** Свій звук (до 5 с) — собі або в набір групи кімнати. */
    public function upload(User $user, UploadedFile $file, string $name, ?string $emoji, ?string $key = null): VoiceSound
    {
        $this->plugins->ensure('voice_soundboard');
        $owner = null;
        if ($key !== null) {
            $owner = $this->groupOf($key);
            abort_if($owner === null || ! $this->rooms->canManage($user, $this->rooms->owner($owner[0], $owner[1])), 403, 'Звуки групи додають керівники.');
            abort_if(VoiceSound::query()->where('owner_type', $owner[0])->where('owner_id', $owner[1])->count() >= VoiceSound::MAX_GROUP, 422, 'У наборі групи вже '.VoiceSound::MAX_GROUP.' звуків.');
        } else {
            abort_if(VoiceSound::query()->where('user_id', $user->id)->whereNull('owner_type')->count() >= VoiceSound::MAX_OWN, 422, 'Своїх звуків може бути до '.VoiceSound::MAX_OWN.'.');
        }
        $path = $file->storeAs('voice-sounds', Str::random(24).'.'.($file->guessExtension() ?: 'mp3'), 'public');

        return VoiceSound::query()->create([
            'user_id' => $user->id,
            'owner_type' => $owner[0] ?? null,
            'owner_id' => $owner[1] ?? null,
            'name' => Str::limit(trim($name), 40, ''),
            'emoji' => $emoji !== null ? Str::limit($emoji, 8, '') : null,
            'path' => (string) $path,
        ]);
    }

    public function deleteSound(User $user, VoiceSound $sound): void
    {
        $allowed = ($sound->owner_type === null && $sound->user_id === $user->id)
            || ($sound->owner_type !== null && $this->rooms->canManage($user, $this->rooms->owner($sound->owner_type, (int) $sound->owner_id)));
        abort_unless($allowed, 403);
        Storage::disk('public')->delete($sound->path);
        $sound->delete();
    }

    /** @return array<string, mixed>|null */
    private function soundCard(User $user, string $key, string $sound): ?array
    {
        if (isset(self::BUILTIN[$sound])) {
            return ['id' => $sound, 'name' => self::BUILTIN[$sound][0], 'emoji' => self::BUILTIN[$sound][1], 'url' => url('/sounds/board/'.$sound.'.mp3')];
        }
        $row = ctype_digit($sound) ? VoiceSound::query()->find((int) $sound) : null;
        if ($row === null) {
            return null;
        }
        $owner = $this->groupOf($key);
        $ok = ($row->owner_type === null && $row->user_id === $user->id) || ($owner !== null && $row->owner_type === $owner[0] && $row->owner_id === $owner[1]);

        return $ok ? ['id' => (string) $row->id, 'name' => $row->name, 'emoji' => $row->emoji, 'url' => Storage::disk('public')->url($row->path)] : null;
    }

    /**
     * Група кімнати (для набору звуків): [тип, id, назва]; дзвінки й ефіри — без групи.
     *
     * @return array{0: string, 1: int, 2: string}|null
     */
    private function groupOf(string $key): ?array
    {
        [$type, $id] = $this->parse($key);
        if ($type !== 'room') {
            return null;
        }
        $room = VoiceRoom::query()->find($id);
        if ($room === null || $room->owner_type === VoiceRoom::OWNER_PARTY) {
            return null;
        }
        $owner = $this->rooms->ownerOf($room);
        $name = match (true) {
            $owner instanceof GtaServer, $owner instanceof Family, $owner instanceof Clan, $owner instanceof Community => (string) $owner->name,
            default => '',
        };

        return [$room->owner_type, $room->owner_id, $name];
    }

    // Музика й караоке

    /**
     * Спільна музика кімнати: одна «спільна прослуховка» на кімнату, кожен крутить гучність у себе.
     *
     * @return array<string, mixed>
     */
    public function music(User $user, VoiceRoom $room): array
    {
        $this->plugins->ensure('voice_music');
        abort_unless($this->rooms->canEnter($user, $room), 403);
        $party = $room->listen_party_id ? ListenParty::query()->find($room->listen_party_id) : null;
        if ($party === null || ! $party->isLive()) {
            $party = app(ListenParties::class)->create($user, null);
            $party->update(['title' => 'Музика: '.$room->name, 'shared_control' => true]);
            $room->update(['listen_party_id' => $party->id]);
            $this->event('room-'.$room->id, $user, 'music', ['code' => $party->code]);
        }

        return $this->musicCard($room->refresh()) ?? [];
    }

    /** @return array{code: string, url: string, title: string|null, playing: bool}|null */
    public function musicCard(VoiceRoom $room): ?array
    {
        if ($room->listen_party_id === null) {
            return null;
        }
        $party = ListenParty::query()->with('track')->find($room->listen_party_id);
        if ($party === null || ! $party->isLive()) {
            return null;
        }

        return ['code' => $party->code, 'url' => '/listen/'.$party->code, 'title' => $party->track ? $party->track->artist.' — '.$party->track->title : null, 'playing' => $party->playing];
    }

    /**
     * Караоке: текст пісні, що зараз грає в кімнаті, і рядок за позицією — однаково в усіх.
     *
     * @return array<string, mixed>
     */
    public function karaoke(User $user, VoiceRoom $room): array
    {
        $this->plugins->ensure('voice_karaoke');
        abort_unless($this->rooms->canEnter($user, $room), 403);
        $party = $room->listen_party_id ? ListenParty::query()->with('track')->find($room->listen_party_id) : null;
        $track = $party?->track;
        if ($party === null || $track === null) {
            return ['track' => null, 'lines' => [], 'line' => -1];
        }
        $lines = array_values(array_filter(array_map('trim', preg_split('/\R/u', (string) $track->lyrics) ?: []), fn (string $l) => $l !== '' && ! str_starts_with($l, '[')));
        $state = app(ListenParties::class)->playback($party);
        $position = (float) $state['position'] + ($state['playing'] ? max(0, ($state['server_ms'] - $state['state_ms']) / 1000) : 0);
        $duration = max(1, (int) $track->duration);
        // Без синхронного тексту — рівномірно за тривалістю, з паузою на вступ (8 %).
        $progress = max(0, min(1, ($position / $duration - 0.08) / 0.88));

        return [
            'track' => ['title' => $track->title, 'artist' => $track->artist, 'duration' => $duration],
            'lines' => $lines,
            'line' => $lines === [] ? -1 : min(count($lines) - 1, (int) floor($progress * count($lines))),
            'position' => round($position, 1),
            'playing' => (bool) $state['playing'],
            'seconds_per_line' => $lines === [] ? null : round($duration * 0.88 / count($lines), 2),
        ];
    }

    // Запис подкасту

    /**
     * Запис кімнати: спільний файл + окрема доріжка кожного, хто зараз у кімнаті.
     *
     * @return array<string, mixed>
     */
    public function startRecording(User $user, VoiceRoom $room): array
    {
        $this->plugins->ensure('voice_podcast');
        abort_unless($this->rooms->canManage($user, $this->rooms->ownerOf($room)) || $room->created_by === $user->id, 403, 'Записує керівник кімнати.');
        $livekit = app(LiveKit::class);
        $storage = app(S3Storage::class);
        abort_unless($livekit->configured() && $storage->configured(), 422, 'Запис недоступний: адміністрація ще не підключила сховище записів.');
        abort_if($this->recordingCard($room) !== null, 422, 'Кімната вже записується.');
        $prefix = $storage->prefix().'recordings/voice-'.$room->id.'-'.Str::lower(Str::random(6));
        $main = $livekit->startRecording($room->livekitName(), $prefix.'.ogg', $storage->egressConfig(), true);
        abort_if($main === null, 422, 'Сервер голосу не почав запис. Спробуйте ще раз.');
        BroadcastRecording::query()->create([
            'user_id' => $user->id, 'kind' => BroadcastRecording::VOICE, 'source_id' => $room->id, 'title' => Str::limit('Подкаст: '.$room->name, 120, ''),
            'audio_only' => true, 'egress_id' => $main, 'status' => BroadcastRecording::RECORDING, 'file_key' => $prefix.'.ogg', 'started_at' => now(),
        ]);
        foreach (VoiceParticipant::query()->with('user')->where('voice_room_id', $room->id)->get() as $p) {
            $identity = $this->rooms->identity($p->user);
            $track = $livekit->startParticipantRecording($room->livekitName(), $identity, $prefix.'-'.$identity.'.ogg', $storage->egressConfig());
            if ($track !== null) {
                BroadcastRecording::query()->create([
                    'user_id' => $user->id, 'kind' => BroadcastRecording::VOICE_TRACK, 'source_id' => $room->id, 'identity' => $identity, 'title' => Str::limit($p->user->name, 120, ''),
                    'audio_only' => true, 'egress_id' => $track, 'status' => BroadcastRecording::RECORDING, 'file_key' => $prefix.'-'.$identity.'.ogg', 'started_at' => now(),
                ]);
            }
        }
        $this->event('room-'.$room->id, $user, 'recording', ['on' => true]);

        return $this->recordingCard($room) ?? [];
    }

    public function stopRecording(User $user, VoiceRoom $room): void
    {
        abort_unless($this->rooms->canManage($user, $this->rooms->ownerOf($room)) || $room->created_by === $user->id, 403);
        $livekit = app(LiveKit::class);
        BroadcastRecording::query()->whereIn('kind', [BroadcastRecording::VOICE, BroadcastRecording::VOICE_TRACK])->where('source_id', $room->id)
            ->where('status', BroadcastRecording::RECORDING)->get()
            ->each(function (BroadcastRecording $r) use ($livekit) {
                if ($r->egress_id !== null) {
                    $livekit->stopEgress($r->egress_id);
                }
                $r->update(['ended_at' => now()]);
            });
        $this->event('room-'.$room->id, $user, 'recording', ['on' => false]);
    }

    /** @return array{since: string|null, tracks: int}|null */
    public function recordingCard(VoiceRoom $room): ?array
    {
        $main = BroadcastRecording::query()->where('kind', BroadcastRecording::VOICE)->where('source_id', $room->id)
            ->where('status', BroadcastRecording::RECORDING)->whereNull('ended_at')->latest('id')->first();

        return $main === null ? null : [
            'since' => $main->started_at?->toIso8601String(),
            'tracks' => BroadcastRecording::query()->where('kind', BroadcastRecording::VOICE_TRACK)->where('source_id', $room->id)->where('status', BroadcastRecording::RECORDING)->count(),
        ];
    }

    /** Вебхук: спільний файл готовий — у подкасти автора (фоновим завданням). */
    public function recordingReady(BroadcastRecording $recording): void
    {
        if ($recording->kind === BroadcastRecording::VOICE && $recording->podcast_episode_id === null) {
            ImportRoomRecording::dispatch($recording->id);
        }
    }

    // Кімната за грою

    /**
     * Порада для ПК: людина зайшла в гру — кімната паті цієї гри, де вона є, або друзі в тій самій грі.
     *
     * @return array<string, mixed>|null
     */
    public function forGame(User $user): ?array
    {
        $playing = $user->playing();
        if ($playing === null || $playing['id'] === null) {
            return null;
        }
        $column = $playing['kind'] === 'server' ? 'gta_server_id' : 'game_id';
        $party = PartyPost::query()->open()->where($column, $playing['id'])
            ->where(fn ($q) => $q->where('user_id', $user->id)->orWhereHas('members', fn ($m) => $m->where('user_id', $user->id)))
            ->latest('id')->first();
        if ($party !== null) {
            return ['kind' => 'party', 'title' => $party->title, 'url' => '/party/'.$party->id, 'game' => $playing['label']];
        }
        $friends = app(FriendshipService::class)->friendIds($user);
        $same = User::query()->whereIn('id', $friends)->where('playing_kind', $playing['kind'])->where('playing_ref_id', $playing['id'])
            ->where('playing_at', '>=', now()->subMinutes(15))->count();

        return $same > 0 ? ['kind' => 'friends', 'title' => 'Друзі в '.$playing['label'].': '.$same, 'url' => null, 'game' => $playing['label'], 'friends' => $same] : null;
    }

    /** @param  array<string, mixed>  $payload */
    private function event(string $key, ?User $user, string $kind, array $payload): void
    {
        VoiceRoomEvent::query()->create(['room_key' => $key, 'user_id' => $user?->id, 'kind' => $kind, 'payload' => $payload, 'created_at' => now()]);
    }
}
