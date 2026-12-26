<?php

namespace App\Services\Communities;

use App\Models\Community;
use App\Models\CommunityEvent;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Офлайн-зустрічі (група 15): безкоштовна реєстрація з QR-квитком у межах місткості,
 * відмітка на вході за кодом, список гостей.
 */
class Meetups
{
    /** QR-квиток: «gamecon-ticket:{подія}:{код}» — сканує організатор на вході. */
    public static function qr(CommunityEvent $event, string $code): string
    {
        return 'gamecon-ticket:'.$event->id.':'.$code;
    }

    /**
     * Зареєструвати (повторна реєстрація повертає той самий квиток).
     *
     * @return array{ticket: string, new: bool}
     */
    public function register(CommunityEvent $event, User $user, int $paid = 0): array
    {
        abort_if($event->ticket_price > 0 && $paid !== $event->ticket_price, 422, 'Квиток на цю зустріч платний — його купують на сторінці події.');
        abort_unless($event->kind === CommunityEvent::MEETUP, 422, 'Це не офлайн-зустріч.');
        abort_if(($event->ends_at ?? $event->starts_at->copy()->addHours(12))->isPast(), 422, 'Зустріч уже минула.');

        return DB::transaction(function () use ($event, $user, $paid) {
            $key = ['event_id' => $event->id, 'user_id' => $user->id];
            $row = DB::table('community_event_rsvps')->where($key)->lockForUpdate()->first();
            if ($row !== null && $row->status === 'going' && $row->ticket) {
                return ['ticket' => (string) $row->ticket, 'new' => false];
            }
            $going = DB::table('community_event_rsvps')->where('event_id', $event->id)->where('status', 'going')->count();
            if ($event->capacity !== null && $going >= $event->capacity) {
                throw new HttpException(422, 'Місць більше немає.');
            }
            $ticket = $this->code();
            DB::table('community_event_rsvps')->updateOrInsert($key, ['status' => 'going', 'ticket' => $ticket, 'paid' => $paid, 'updated_at' => now(), 'created_at' => $row->created_at ?? now()]);
            $event->forceFill(['going_count' => $going + 1])->save();
            if ($row === null) {
                app(CommunityPoints::class)->award($event->community_id, $user->id, CommunityPoints::EVENT);
            }

            return ['ticket' => $ticket, 'new' => true];
        });
    }

    public function cancel(CommunityEvent $event, User $user): void
    {
        DB::table('community_event_rsvps')->where(['event_id' => $event->id, 'user_id' => $user->id])->whereNull('checked_in_at')->delete();
        $event->forceFill(['going_count' => DB::table('community_event_rsvps')->where('event_id', $event->id)->where('status', 'going')->count()])->save();
    }

    /** Відмітка на вході: код із квитка або весь вміст QR. */
    public function checkIn(CommunityEvent $event, string $scanned): User
    {
        $code = strtoupper(trim($scanned));
        if (preg_match('/^GAMECON-TICKET:(\d+):([A-Z0-9]+)$/', $code, $m) === 1) {
            abort_unless((int) $m[1] === $event->id, 422, 'Квиток на іншу зустріч.');
            $code = $m[2];
        }
        $row = DB::table('community_event_rsvps')->where('event_id', $event->id)->where('ticket', $code)->first();
        abort_if($row === null, 422, 'Квиток не знайдено.');
        $user = User::query()->whereKey((int) $row->user_id)->first();
        abort_if($user === null, 422, 'Квиток не знайдено.');
        abort_if($row->checked_in_at !== null, 422, $user->name.$user->genderForm(' уже пройшов на вході.', ' уже пройшла на вході.', ' — вхід уже зареєстровано.'));
        DB::table('community_event_rsvps')->where('event_id', $event->id)->where('user_id', $user->id)->update(['checked_in_at' => now()]);

        return $user;
    }

    /**
     * Гості: зареєстровані, хто вже прийшов.
     *
     * @return list<array{user: array<string, mixed>, checked_in: bool}>
     */
    public function guests(CommunityEvent $event): array
    {
        $rows = DB::table('community_event_rsvps')->where('event_id', $event->id)->where('status', 'going')->orderBy('created_at')->limit(1000)->get();
        $users = User::query()->whereIn('id', $rows->pluck('user_id')->all())->get()->keyBy('id');
        $out = [];
        foreach ($rows as $row) {
            $user = $users->get($row->user_id);
            if ($user !== null) {
                $out[] = ['user' => $user->toCard(), 'checked_in' => $row->checked_in_at !== null];
            }
        }

        return $out;
    }

    public function manages(?User $user, Community $community): bool
    {
        return $user !== null && ((bool) $community->membershipFor($user)?->isManager() || $user->isStaff());
    }

    private function code(): string
    {
        do {
            $code = strtoupper(Str::random(8));
            $code = strtr($code, ['O' => 'P', '0' => '9', 'I' => 'J', '1' => '7', 'L' => 'M']);
        } while (DB::table('community_event_rsvps')->where('ticket', $code)->exists());

        return $code;
    }
}
