<?php

namespace App\Services\Broadcasts;

use App\Models\BroadcastRecording;
use App\Models\Livecast;
use App\Models\LivecastCohost;
use App\Models\LivecastIntegration;
use App\Models\LivecastMessage;
use App\Models\User;
use App\Services\Ai\StreamCopilot;
use App\Services\Voice\LiveKit;
use App\Support\LiveCast\DonationPresets;
use App\Support\LiveCast\StreamerMode;
use App\Support\LiveCast\StreamGifts;
use App\Support\Plugins\Plugins;
use App\Support\TeenMode;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * LiveCast — нативна стрім-площадка на LiveKit (окремо від GameCast).
 * Вихід в ефір — лише з застосунку; веб — перегляд, чат, подарунки й донат-лінки.
 */
class LiveCastService
{
    /** Глядача вважаємо онлайн, якщо заходив у state за цей час. */
    private const SEEN_SECONDS = 45;

    public function __construct(private readonly LiveKit $livekit) {}

    /**
     * @param  list<array{provider?: string, key?: string, url?: string}>|null  $donations
     */
    public function start(User $host, string $title, ?string $category = null, ?array $donations = null): Livecast
    {
        abort_unless($this->livekit->configured(), 503, 'Голосовий сервер не налаштовано.');
        // Програма впала посеред ефіру — старий, у якому ведучого вже немає, не заважає почати новий.
        foreach (Livecast::query()->where('host_id', $host->id)->where('status', Livecast::LIVE)->where('started_at', '<', now()->subMinute())->get() as $old) {
            if ($this->hostPresent($old) === false) {
                $this->end($old, $host);
            }
        }
        abort_if(
            Livecast::query()->where('host_id', $host->id)->where('status', Livecast::LIVE)->exists(),
            422,
            'У вас уже є стрім LiveCast — завершіть його спершу.',
        );

        $stream = Livecast::query()->create([
            'host_id' => $host->id,
            'title' => $title,
            'category' => $category,
            'donations' => $this->donationLinksFor($host, $donations),
            'status' => Livecast::LIVE,
            'started_at' => now(),
            'viewers' => 0,
            'peak_viewers' => 0,
        ]);
        $this->forgetCaches();
        StreamerMode::forget($host);
        app(LiveCastExtras::class)->linkSchedule($stream);

        return $stream;
    }

    /**
     * Токен LiveKit. Публікувати (камера/екран) може лише ведучий із застосунку.
     *
     * @return array{url: string, token: string, identity: string, broadcast: array<string, mixed>}
     */
    public function join(Livecast $livecast, User $user, bool $canPublish = false): array
    {
        abort_unless($livecast->isLive(), 422, 'Стрім уже завершено.');
        $this->guardTeen($livecast, $user);
        abort_unless($this->livekit->configured(), 503, 'Голосовий сервер не налаштовано.');

        $host = $livecast->host_id === $user->id;
        $cohost = ! $host && app(CoStream::class)->isLive($livecast, $user);
        $publish = ($host || $cohost) && $canPublish;
        // Гість, якого ведучий покликав в ефір: голос (і камера, якщо просився з нею).
        $guest = $host ? null : app(LiveCastExtras::class)->isGuestOnAir($livecast, $user);
        $guestSources = $guest === null ? null : ($guest->camera ? ['microphone', 'camera'] : ['microphone']);
        $identity = 'u'.$user->id;
        $this->touch($livecast, $user);
        $this->forgetCaches();
        if ($publish && $host) {
            app(Recordings::class)->kick(BroadcastRecording::LIVECAST, $livecast->id);
        }

        return [
            'url' => (string) $this->livekit->url(),
            'token' => $this->livekit->token(
                $identity,
                $user->name,
                $livecast->livekitName(),
                $publish
                    ? ['canPublishSources' => LiveKit::BROADCAST_SOURCES]
                    : ($guestSources !== null ? ['canPublishSources' => $guestSources] : ['canPublish' => false, 'canPublishSources' => []]),
                (string) json_encode(['user_id' => $user->id, 'role' => $publish ? ($host ? 'host' : 'cohost') : ($guestSources !== null ? 'guest' : 'viewer')]),
            ),
            'identity' => $identity,
            'guest_sources' => $guestSources,
            'broadcast' => $this->card($livecast),
        ];
    }

    public function end(Livecast $livecast, User $actor): void
    {
        abort_unless(
            $livecast->host_id === $actor->id || $actor->isStaff(),
            403,
            'Лише ведучий може завершити стрім.',
        );
        if (! $livecast->isLive()) {
            return;
        }
        $livecast->update(['status' => Livecast::ENDED, 'ended_at' => now(), 'viewers' => 0]);
        LivecastCohost::query()->where('livecast_id', $livecast->id)->where('status', '!=', LivecastCohost::LEFT)->update(['status' => LivecastCohost::LEFT]);
        app(Recordings::class)->stop(BroadcastRecording::LIVECAST, $livecast->id);
        $this->livekit->deleteRoom($livecast->livekitName());
        $this->forgetCaches();
        StreamerMode::forget($livecast->host_id);
        // ШІ-таймкоди — після відповіді: ведучий одразу бачить підсумок, а таймкоди дозріють за мить.
        if (app(Plugins::class)->on('stream_highlights')) {
            $id = $livecast->id;
            dispatch(function () use ($id) {
                $fresh = Livecast::query()->find($id);
                if ($fresh instanceof Livecast) {
                    app(StreamHighlights::class)->detect($fresh);
                }
            })->afterResponse();
        }
    }

    /** Скільки чекаємо на ведучого після обриву. */
    public const AWAY_MINUTES = 5;

    /** Ведучий у кімнаті ефіру? null — сервер голосу не відповів, нічого не вирішуємо. */
    private function hostPresent(Livecast $livecast): ?bool
    {
        $people = $this->livekit->participants($livecast->livekitName());

        return $people === null ? null : in_array('u'.$livecast->host_id, $people, true);
    }

    /** Ведучий зник (сіла батарея, впала програма) і не повернувся — ефір завершується сам, а не висить днями. */
    public function endAbandoned(): int
    {
        $ended = 0;
        foreach (Livecast::query()->with('host')->where('status', Livecast::LIVE)->where('started_at', '<', now()->subMinutes(2))->get() as $stream) {
            $key = 'livecast:'.$stream->id.':away';
            $present = $this->hostPresent($stream);
            if ($present === null) {
                continue;
            }
            if ($present || $stream->host === null) {
                Cache::forget($key);

                continue;
            }
            $since = (int) Cache::remember($key, now()->addHour(), fn () => now()->getTimestamp());
            if (now()->getTimestamp() - $since >= self::AWAY_MINUTES * 60) {
                $this->end($stream, $stream->host);
                Cache::forget($key);
                $ended++;
            }
        }

        return $ended;
    }

    /** Ефір підлітка бачать друзі, інші підлітки й модератори — не незнайомі дорослі. */
    private function guardTeen(Livecast $livecast, ?User $viewer): void
    {
        abort_if(TeenMode::shields($livecast->host, $viewer), 403, 'Цей ефір бачать лише друзі автора.');
    }

    public function leave(Livecast $livecast, User $user): void
    {
        $key = $this->viewersKey($livecast);
        /** @var array<int|string, int> $ids */
        $ids = Cache::get($key, []);
        unset($ids[$user->id]);
        Cache::put($key, $ids, self::SEEN_SECONDS + 15);
        if ($livecast->host_id === $user->id && $livecast->isLive()) {
            $this->end($livecast, $user);
        }
    }

    /**
     * @param  list<array{provider?: string, key?: string, url?: string}>  $donations
     */
    public function updateDonations(Livecast $livecast, User $actor, array $donations): Livecast
    {
        abort_unless($livecast->host_id === $actor->id || $actor->isStaff(), 403, 'Лише ведучий.');
        $livecast->update(['donations' => DonationPresets::sanitize($donations)]);

        return $livecast->fresh();
    }

    public function chat(Livecast $livecast, User $user, string $body): LivecastMessage
    {
        abort_unless($livecast->isLive(), 422, 'Стрім уже завершено.');
        $body = trim($body);
        abort_if($body === '', 422, 'Порожнє повідомлення.');

        return LivecastMessage::query()->create([
            'livecast_id' => $livecast->id,
            'user_id' => $user->id,
            'kind' => LivecastMessage::CHAT,
            'gift_key' => null,
            'body' => mb_substr($body, 0, 280),
        ]);
    }

    public function gift(Livecast $livecast, User $user, string $giftKey, ?string $note = null): LivecastMessage
    {
        abort_unless($livecast->isLive(), 422, 'Стрім уже завершено.');
        $gift = StreamGifts::find($giftKey);
        abort_unless($gift !== null, 422, 'Невідомий подарунок.');
        $note = trim((string) $note);
        $body = $gift['emoji'].' '.$gift['label'];
        if ($note !== '') {
            $body .= ' — '.mb_substr($note, 0, 120);
        }

        return LivecastMessage::query()->create([
            'livecast_id' => $livecast->id,
            'user_id' => $user->id,
            'kind' => LivecastMessage::GIFT,
            'gift_key' => $gift['key'],
            'body' => $body,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public function card(Livecast $livecast): array
    {
        $livecast->loadMissing('host');

        return [
            'id' => $livecast->id,
            'title' => $livecast->title,
            'category' => $livecast->category,
            // Через ту саму очистку: назва сервісу є навіть у старих записах.
            'donations' => DonationPresets::sanitize($livecast->donations ?? []),
            'status' => $livecast->status,
            'started_at' => $livecast->started_at?->toIso8601String(),
            'ended_at' => $livecast->ended_at?->toIso8601String(),
            'viewers' => $livecast->isLive() ? $this->countViewers($livecast) : 0,
            'peak_viewers' => $livecast->peak_viewers,
            'likes' => (int) $livecast->likes_count,
            'host' => $livecast->host?->toCard(),
            'cover' => $livecast->cover_path ? Storage::disk('public')->url($livecast->cover_path) : null,
            'recording' => $livecast->isLive() && app(Recordings::class)->isRecording(BroadcastRecording::LIVECAST, $livecast->id),
            // Спільний ефір: хто ще транслює, і куди ще йде рестрім з ПК-студії.
            'cohosts' => $livecast->isLive() && CoStream::on() ? $this->cohostCards($livecast) : [],
            'restream' => CoStream::restreamCard($livecast),
        ];
    }

    /** @return list<array<string, mixed>> */
    private function cohostCards(Livecast $livecast): array
    {
        return array_values(LivecastCohost::query()->with('user')->where('livecast_id', $livecast->id)->where('status', LivecastCohost::LIVE)
            ->orderBy('updated_at')->get()->map(fn (LivecastCohost $c) => $c->user->toCard())->all());
    }

    /** Лайк стріму (ще раз — зняти). Повертає новий стан: чи лайкнуто й скільки всього. */
    public function like(Livecast $livecast, User $user): bool
    {
        return DB::transaction(function () use ($livecast, $user) {
            $query = DB::table('livecast_likes')->where('livecast_id', $livecast->id)->where('user_id', $user->id);
            if ($query->exists()) {
                $query->delete();
                Livecast::query()->whereKey($livecast->id)->where('likes_count', '>', 0)->decrement('likes_count');

                return false;
            }
            DB::table('livecast_likes')->insertOrIgnore(['livecast_id' => $livecast->id, 'user_id' => $user->id, 'created_at' => now()]);
            Livecast::query()->whereKey($livecast->id)->increment('likes_count');

            return true;
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function state(Livecast $livecast, ?User $viewer, bool $fromApp = false): array
    {
        $this->guardTeen($livecast, $viewer);
        if ($viewer !== null && $livecast->isLive()) {
            $this->touch($livecast, $viewer);
        }
        $viewers = $livecast->isLive() ? $this->countViewers($livecast) : 0;
        if ($viewers > $livecast->peak_viewers) {
            $livecast->update(['peak_viewers' => $viewers, 'viewers' => $viewers]);
        } elseif ($livecast->viewers !== $viewers) {
            $livecast->update(['viewers' => $viewers]);
        }

        $messages = LivecastMessage::query()
            ->with('user')
            ->where('livecast_id', $livecast->id)
            ->latest('id')
            ->limit(80)
            ->get()
            ->reverse()
            ->values()
            ->map(fn (LivecastMessage $m) => $this->messageCard($m));

        $isHost = $viewer !== null && $livecast->host_id === $viewer->id;
        $extras = app(LiveCastExtras::class);
        $guests = $livecast->isLive() ? $extras->guests($livecast, $viewer) : null;

        return [
            'broadcast' => $this->card($livecast->fresh()),
            'messages' => $messages,
            'gifts' => StreamGifts::all(),
            'donation_presets' => DonationPresets::all(),
            'me' => $viewer ? [
                'is_host' => $isHost,
                'liked' => DB::table('livecast_likes')->where('livecast_id', $livecast->id)->where('user_id', $viewer->id)->exists(),
                // Публікувати відео можна лише з застосунку.
                'can_publish' => ($isHost || app(CoStream::class)->isLive($livecast, $viewer)) && $fromApp && $livecast->isLive(),
                'is_cohost' => ! $isHost && app(CoStream::class)->isLive($livecast, $viewer),
            ] : null,
            'can_manage' => $viewer !== null && ($isHost || $viewer->isStaff()),
            'go_live_on_app' => true,
            'goals' => $extras->goals($livecast),
            'goal_kinds' => LiveCastExtras::GOALS,
            'poll' => $livecast->isLive() ? $extras->pollCard($livecast, $viewer) : null,
            'guests' => $guests,
            'costream' => $livecast->isLive() ? app(CoStream::class)->card($livecast, $viewer) : null,
            // Глядачі завершеного ефіру переходять туди, куди повів рейд.
            'raid' => $extras->raidCard($livecast),
            'features' => [
                'raid' => app(Plugins::class)->on('livecast_raid'),
                'poll' => app(Plugins::class)->on('livecast_poll'),
                'guests' => app(Plugins::class)->on('livecast_guests'),
                'schedule' => app(Plugins::class)->on('livecast_schedule'),
                'costream' => CoStream::on(),
                'restream' => app(Plugins::class)->on('livecast_restream'),
            ],
            'ai' => [
                'available' => app(StreamCopilot::class)->available('livecast')
                    && $viewer !== null
                    && ($isHost || $viewer->isStaff()),
            ],
        ];
    }

    /**
     * Підставити лінки Donatik/Donatello з інтеграцій ведучого, якщо в start() їх не передали.
     *
     * @param  array<int, mixed>|null  $donations
     * @return list<array{provider: string, name: string, url: string}>
     */
    public function donationLinksFor(User $host, ?array $donations = null): array
    {
        $given = DonationPresets::sanitize($donations ?? []);
        if ($given !== []) {
            return $given;
        }

        $fromIntegrations = [];
        foreach (LivecastIntegration::query()->where('user_id', $host->id)->whereNotNull('page_url')->get() as $row) {
            foreach (DonationPresets::sanitize([['provider' => $row->provider, 'url' => $row->page_url]]) as $link) {
                $fromIntegrations[] = $link;
            }
        }

        return $fromIntegrations;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function live(int $limit = 40): array
    {
        return array_values(Livecast::query()
            ->with('host')
            ->where('status', Livecast::LIVE)
            ->latest('started_at')
            ->limit($limit)
            ->get()
            ->reject(fn (Livecast $b) => TeenMode::shields($b->host, auth()->user()))
            ->map(fn (Livecast $b) => $this->card($b))
            ->all());
    }

    /** @return array{live: int, viewers: int} */
    public function pulse(): array
    {
        return Cache::remember('livecast.pulse', 20, function () {
            $live = Livecast::query()->where('status', Livecast::LIVE)->get();
            $viewers = $live->sum(fn (Livecast $b) => $this->countViewers($b));

            return ['live' => $live->count(), 'viewers' => $viewers];
        });
    }

    /**
     * @return array{live: list<array<string, mixed>>, pulse: array{live: int, viewers: int}, gifts: list<array<string, mixed>>, donation_presets: list<array<string, mixed>>, go_live_on_app: bool, upcoming: list<array<string, mixed>>}
     */
    public function catalog(): array
    {
        return [
            'live' => $this->live(),
            'pulse' => $this->pulse(),
            'gifts' => StreamGifts::all(),
            'donation_presets' => DonationPresets::all(),
            'go_live_on_app' => true,
            'upcoming' => app(LiveCastExtras::class)->upcoming(),
        ];
    }

    /** @return array<string, mixed> */
    private function messageCard(LivecastMessage $m): array
    {
        $gift = $m->gift_key ? StreamGifts::find($m->gift_key) : null;

        return [
            'id' => $m->id,
            'kind' => $m->kind ?: LivecastMessage::CHAT,
            'gift_key' => $m->gift_key,
            'gift' => $gift,
            'meta' => $m->meta,
            'body' => $m->body,
            'created_at' => $m->created_at?->toIso8601String(),
            'user' => $m->user?->toCard(),
        ];
    }

    private function touch(Livecast $livecast, User $user): void
    {
        $key = $this->viewersKey($livecast);
        /** @var array<int|string, int> $ids */
        $ids = Cache::get($key, []);
        $ids[$user->id] = time();
        $cutoff = time() - self::SEEN_SECONDS;
        $ids = array_filter($ids, static fn (int $at) => $at >= $cutoff);
        Cache::put($key, $ids, self::SEEN_SECONDS + 15);
    }

    private function forgetCaches(): void
    {
        Cache::forget('livecast.pulse');
        Cache::forget('widgets:livecast');
    }

    private function countViewers(Livecast $livecast): int
    {
        /** @var array<int|string, int> $ids */
        $ids = Cache::get($this->viewersKey($livecast), []);
        $cutoff = time() - self::SEEN_SECONDS;
        $ids = array_filter($ids, static fn (int $at) => $at >= $cutoff);

        return max(count($ids), $livecast->isLive() ? 1 : 0);
    }

    private function viewersKey(Livecast $livecast): string
    {
        return 'livecast:'.$livecast->id.':viewers';
    }
}
