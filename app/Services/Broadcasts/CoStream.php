<?php

namespace App\Services\Broadcasts;

use App\Models\Livecast;
use App\Models\LivecastCohost;
use App\Models\LivecastMessage;
use App\Models\User;
use App\Notifications\LivecastNotice;
use App\Services\FriendshipService;
use App\Services\Partners\Packs;
use App\Support\Plugins\Plugins;

/**
 * Група 8C: спільний ефір LiveCast — 2–4 стримери в одній кімнаті LiveKit. Ведучий запрошує друзів,
 * ті приймають і виходять у той самий ефір зі своєю трансляцією (застосунок чи ПК-студія). Глядачі
 * бачать усіх сіткою або одного у фокусі (вирішує ведучий), чат і подарунки — спільні.
 * Тут же — рестрім із ПК-студії: на яких ще платформах іде ефір (показуємо глядачам GameCon).
 */
class CoStream
{
    /** Платформи рестріму, які знає ПК-студія. */
    public const PLATFORMS = ['twitch' => 'Twitch', 'youtube' => 'YouTube', 'kick' => 'Kick', 'facebook' => 'Facebook', 'custom' => 'RTMP'];

    public function __construct(private readonly FriendshipService $friendships) {}

    public static function on(): bool
    {
        return app(Plugins::class)->on('livecast_costream');
    }

    private function hostOnly(Livecast $livecast, User $actor): void
    {
        abort_unless($livecast->host_id === $actor->id || $actor->isStaff(), 403, 'Це може лише ведучий ефіру.');
    }

    private function event(Livecast $livecast, User $actor, string $body, string $type): void
    {
        LivecastMessage::query()->create(['livecast_id' => $livecast->id, 'user_id' => $actor->id, 'kind' => LivecastMessage::EVENT, 'gift_key' => null, 'meta' => ['type' => $type], 'body' => mb_substr($body, 0, 280)]);
    }

    /** Ведучий запрошує друга в спільний ефір (до трьох співведучих). */
    public function invite(Livecast $livecast, User $actor, User $user): LivecastCohost
    {
        abort_unless(self::on(), 404);
        $this->hostOnly($livecast, $actor);
        abort_unless($livecast->isLive(), 422, 'Ефір уже завершено.');
        abort_if($user->id === $livecast->host_id, 422, 'Це ведучий.');
        abort_unless(in_array($user->id, $this->friendships->friendIds($livecast->host), true) || $actor->isStaff(), 422, 'У спільний ефір можна покликати друга.');
        $busy = LivecastCohost::query()->where('livecast_id', $livecast->id)->whereIn('status', [LivecastCohost::INVITED, LivecastCohost::LIVE])->where('user_id', '!=', $user->id)->count();
        $seats = min(LivecastCohost::MAX, Packs::limit('costream_guests', Packs::studio($livecast->host)));
        abort_if($busy >= $seats, 422, $seats >= LivecastCohost::MAX ? 'У спільному ефірі може бути до 4 стримерів.' : 'Без «Студія+» у спільному ефірі до 2 стримерів.');
        $row = LivecastCohost::query()->firstOrNew(['livecast_id' => $livecast->id, 'user_id' => $user->id]);
        abort_if($row->exists && $row->status === LivecastCohost::LIVE, 422, 'Вже в ефірі.');
        $row->fill(['status' => LivecastCohost::INVITED])->save();
        $user->notify(new LivecastNotice('livecast_costream', 'кличе вас у спільний ефір', '/livecast/'.$livecast->id, $actor->id, $livecast->title));

        return $row;
    }

    /** Запрошений приймає: тепер він співведучий і може транслювати в цей ефір. */
    public function accept(Livecast $livecast, User $user): LivecastCohost
    {
        abort_unless(self::on(), 404);
        abort_unless($livecast->isLive(), 422, 'Ефір уже завершено.');
        $row = LivecastCohost::query()->where('livecast_id', $livecast->id)->where('user_id', $user->id)->first();
        abort_unless($row instanceof LivecastCohost && $row->status !== LivecastCohost::LEFT, 403, 'Вас не запрошено в цей ефір.');
        if ($row->status !== LivecastCohost::LIVE) {
            $row->update(['status' => LivecastCohost::LIVE]);
            $this->event($livecast, $user, '🤝 '.$user->name.' приєднується до спільного ефіру', 'costream');
        }

        return $row;
    }

    /** Співведучий іде (чи відхиляє запрошення), або ведучий прибирає його з ефіру. */
    public function leave(Livecast $livecast, User $actor, User $user): void
    {
        abort_unless($actor->id === $user->id || $livecast->host_id === $actor->id || $actor->isStaff(), 403);
        $row = LivecastCohost::query()->where('livecast_id', $livecast->id)->where('user_id', $user->id)->first();
        if (! $row instanceof LivecastCohost) {
            return;
        }
        $wasLive = $row->status === LivecastCohost::LIVE;
        $row->update(['status' => LivecastCohost::LEFT]);
        if ($livecast->co_focus === $user->id) {
            $livecast->update(['co_focus' => null]);
        }
        if ($wasLive) {
            $this->event($livecast, $user, '👋 '.$user->name.' виходить зі спільного ефіру', 'costream');
        }
    }

    /** Як глядачі бачать стримерів: сітка або один у фокусі (решта — смужкою). */
    public function layout(Livecast $livecast, User $actor, string $layout, ?int $focus): Livecast
    {
        abort_unless(self::on(), 404);
        $this->hostOnly($livecast, $actor);
        $members = $this->memberIds($livecast);
        abort_if($focus !== null && ! in_array($focus, $members, true), 422, 'Цього стримера немає в ефірі.');
        $livecast->update(['co_layout' => $layout === 'focus' ? 'focus' : 'grid', 'co_focus' => $layout === 'focus' ? ($focus ?? $livecast->host_id) : null]);

        return $livecast;
    }

    /**
     * Хто зараз транслює: ведучий і співведучі в ефірі.
     *
     * @return list<int>
     */
    public function memberIds(Livecast $livecast): array
    {
        return [$livecast->host_id, ...LivecastCohost::query()->where('livecast_id', $livecast->id)->where('status', LivecastCohost::LIVE)->orderBy('updated_at')->pluck('user_id')->map(fn ($id) => (int) $id)->values()->all()];
    }

    public function isLive(Livecast $livecast, User $user): bool
    {
        return self::on() && LivecastCohost::query()->where('livecast_id', $livecast->id)->where('user_id', $user->id)->where('status', LivecastCohost::LIVE)->exists();
    }

    /**
     * Стан спільного ефіру для сторінки: учасники, розкладка, мій статус і кого ведучий може покликати.
     *
     * @return array<string, mixed>|null
     */
    public function card(Livecast $livecast, ?User $viewer): ?array
    {
        if (! self::on()) {
            return null;
        }
        $livecast->loadMissing('host');
        $rows = LivecastCohost::query()->with('user')->where('livecast_id', $livecast->id)
            ->whereIn('status', [LivecastCohost::INVITED, LivecastCohost::LIVE])->orderBy('updated_at')->get();
        $isHost = $viewer !== null && ($viewer->id === $livecast->host_id || $viewer->isStaff());
        $members = [['user' => $livecast->host?->toCard(), 'identity' => 'u'.$livecast->host_id, 'host' => true, 'status' => LivecastCohost::LIVE]];
        foreach ($rows as $r) {
            if ($r->status === LivecastCohost::LIVE || $isHost) {
                $members[] = ['user' => $r->user->toCard(), 'identity' => 'u'.$r->user_id, 'host' => false, 'status' => $r->status];
            }
        }

        return [
            'layout' => $livecast->co_layout,
            'focus' => $livecast->co_focus,
            'members' => $members,
            'live' => count(array_filter($members, fn ($m) => $m['status'] === LivecastCohost::LIVE)),
            'max' => LivecastCohost::MAX + 1,
            'mine' => $viewer ? $rows->firstWhere('user_id', $viewer->id)?->status : null,
        ];
    }

    /**
     * Друзі ведучого, яких можна покликати (зараз в ефірі LiveCast — першими).
     *
     * @return list<array<string, mixed>>
     */
    public function candidates(Livecast $livecast, User $host): array
    {
        $taken = LivecastCohost::query()->where('livecast_id', $livecast->id)->whereIn('status', [LivecastCohost::INVITED, LivecastCohost::LIVE])->pluck('user_id')->all();
        $ids = array_values(array_diff($this->friendships->friendIds($host), $taken));
        $streaming = Livecast::query()->where('status', Livecast::LIVE)->whereIn('host_id', $ids)->pluck('host_id')->flip();

        return array_values(User::query()->whereIn('id', $ids)->orderBy('name')->limit(60)->get()
            ->sortByDesc(fn (User $u) => $streaming->has($u->id) ? 1 : 0)
            ->map(fn (User $u) => [...$u->toCard(), 'streaming' => $streaming->has($u->id)])->values()->all());
    }

    /**
     * Мої запрошення в спільні ефіри, що ще йдуть (для ПК-студії й застосунку).
     *
     * @return list<array<string, mixed>>
     */
    public function invites(User $user): array
    {
        if (! self::on()) {
            return [];
        }

        return array_values(LivecastCohost::query()->with('livecast.host')->where('user_id', $user->id)
            ->whereIn('status', [LivecastCohost::INVITED, LivecastCohost::LIVE])
            ->whereHas('livecast', fn ($q) => $q->where('status', Livecast::LIVE))->latest('updated_at')->limit(10)->get()
            ->map(fn (LivecastCohost $c) => ['id' => $c->livecast_id, 'title' => $c->livecast->title, 'host' => $c->livecast->host->toCard(), 'status' => $c->status])->all());
    }

    /**
     * Ведучий повідомляє, куди ще йде рестрім з ПК-студії.
     *
     * @param  list<string>  $platforms
     */
    public function restream(Livecast $livecast, User $actor, array $platforms): Livecast
    {
        abort_unless(app(Plugins::class)->on('livecast_restream'), 404);
        abort_unless($livecast->host_id === $actor->id, 403, 'Це може лише ведучий ефіру.');
        $clean = array_values(array_unique(array_filter($platforms, fn ($p) => isset(self::PLATFORMS[$p]))));
        $max = Packs::limit('restream_platforms', Packs::studio($actor));
        abort_if(count($clean) > $max, 422, 'Без «Студія+» рестрім — на одну платформу.');
        $livecast->update(['restream' => $clean === [] ? null : $clean]);

        return $livecast;
    }

    /** @return list<array{key: string, name: string}> */
    public static function restreamCard(Livecast $livecast): array
    {
        if (! app(Plugins::class)->on('livecast_restream') || ! $livecast->isLive()) {
            return [];
        }

        return array_map(fn (string $p) => ['key' => $p, 'name' => self::PLATFORMS[$p] ?? $p], $livecast->restream ?? []);
    }
}
