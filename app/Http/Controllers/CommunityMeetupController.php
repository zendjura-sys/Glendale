<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\CommunityEvent;
use App\Models\CommunityLog;
use App\Models\CommunityMember;
use App\Models\PhotoAlbum;
use App\Services\Billing\InsufficientFunds;
use App\Services\Communities\EventTickets;
use App\Services\Communities\Meetups;
use App\Services\PhotoService;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Офлайн-зустрічі (група 15): LAN-вечірки й зустрічі — адреса, безкоштовна реєстрація з QR-квитком,
 * відмітка на вході, список гостей, фотоальбом після зустрічі.
 */
class CommunityMeetupController extends Controller
{
    public function __construct(private readonly Meetups $meetups) {}

    public function show(Request $request, Community $community, CommunityEvent $event): JsonResponse
    {
        $this->guard($community, $event);
        $user = $request->user();
        $manage = $this->meetups->manages($user, $community);
        abort_unless($this->member($user, $community) || $manage, 403);
        $row = DB::table('community_event_rsvps')->where('event_id', $event->id)->where('user_id', $user->id)->first();
        $guests = $this->meetups->guests($event);
        $album = $event->photo_album_id ? PhotoAlbum::query()->find($event->photo_album_id) : null;

        return response()->json([
            'event' => [
                'id' => $event->id,
                'title' => $event->title,
                'description' => $event->description,
                'place' => $event->place,
                'address' => $event->address,
                'capacity' => $event->capacity,
                'starts_at' => $event->starts_at->toIso8601String(),
                'ends_at' => $event->ends_at?->toIso8601String(),
                'going' => count($guests),
                'ticket_price' => $event->ticket_price,
                // Скільки GC зібрано й чи вже нараховано — лише організаторам.
                'sold' => $manage && $event->ticket_price > 0 ? (int) DB::table('community_event_rsvps')->where('event_id', $event->id)->sum('paid') : null,
                'settled' => $event->tickets_settled_at !== null,
                'refundable' => $event->starts_at->gte(now()->addHours(EventTickets::REFUND_HOURS)),
                'sale_open' => $event->starts_at->isFuture() && $event->tickets_settled_at === null && app(Plugins::class)->on('community_tickets'),
                'checked_in' => count(array_filter($guests, fn (array $g) => $g['checked_in'])),
                'full' => $event->capacity !== null && count($guests) >= $event->capacity,
                'past' => ($event->ends_at ?? $event->starts_at->copy()->addHours(12))->isPast(),
            ],
            'ticket' => $row !== null && $row->ticket ? [
                'code' => $row->ticket,
                'qr' => Meetups::qr($event, (string) $row->ticket),
                'checked_in' => $row->checked_in_at !== null,
                'paid' => (int) $row->paid,
            ] : null,
            // Список гостей бачать організатори; учасники — лише кількість і аватари перших.
            'guests' => $manage ? $guests : array_slice(array_map(fn (array $g) => ['user' => $g['user'], 'checked_in' => false], $guests), 0, 12),
            'album' => $album ? ['id' => $album->id, 'title' => $album->title, 'photos' => $album->photos_count] : null,
            'can_manage' => $manage,
            'balance' => (int) $user->balance,
        ]);
    }

    public function register(Request $request, Community $community, CommunityEvent $event, EventTickets $tickets): JsonResponse
    {
        $this->guard($community, $event);
        abort_unless($this->member($request->user(), $community), 403, 'Зареєструватися можуть учасники спільноти.');
        if ($event->ticket_price > 0) {
            // У застосунку квитки за GC не продаються (правила Google Play) — лише показуються.
            abort_if($request->is('api/*'), 422, 'У застосунку платні квитки не продаються.');
            $data = $request->validate(['price' => ['required', 'integer']], ['price.required' => 'Підтвердьте ціну квитка.']);
            try {
                $result = $tickets->buy($event, $request->user(), (int) $data['price']);
            } catch (InsufficientFunds) {
                return response()->json(['message' => 'Недостатньо GC на балансі — поповніть його в розділі «Оплата».'], 422);
            }
        } else {
            $result = $this->meetups->register($event, $request->user());
        }

        return response()->json([
            'ticket' => ['code' => $result['ticket'], 'qr' => Meetups::qr($event, $result['ticket']), 'checked_in' => false],
            'message' => $result['new'] ? 'Ви зареєстровані! Покажіть QR-квиток на вході.' : 'Ваш квиток уже готовий.',
        ]);
    }

    public function cancel(Request $request, Community $community, CommunityEvent $event, EventTickets $tickets): JsonResponse
    {
        $this->guard($community, $event);
        $paid = DB::table('community_event_rsvps')->where('event_id', $event->id)->where('user_id', $request->user()->id)->where('paid', '>', 0)->exists();
        $paid ? $tickets->giveBack($event, $request->user()) : $this->meetups->cancel($event, $request->user());

        return response()->json(['ok' => true, 'message' => $paid ? 'Квиток повернено, GC — на балансі.' : 'Реєстрацію скасовано.']);
    }

    public function checkIn(Request $request, Community $community, CommunityEvent $event): JsonResponse
    {
        $this->guard($community, $event);
        abort_unless($this->meetups->manages($request->user(), $community), 403);
        $data = $request->validate(['code' => ['required', 'string', 'max:80']], [], ['code' => 'квиток']);
        $guest = $this->meetups->checkIn($event, $data['code']);
        CommunityLog::record($community, $request->user(), 'meetup.check_in', $guest, $event->title);

        return response()->json(['user' => $guest->toCard(), 'message' => $guest->name.' — на місці ✓']);
    }

    /** Фотоальбом зустрічі: створюється в альбомах спільноти, учасники додають фото після. */
    public function album(Request $request, Community $community, CommunityEvent $event, PhotoService $photos): JsonResponse
    {
        $this->guard($community, $event);
        abort_unless($this->meetups->manages($request->user(), $community), 403);
        if ($event->photo_album_id === null || PhotoAlbum::query()->find($event->photo_album_id) === null) {
            $album = $photos->createAlbum($community, [
                'title' => mb_substr('Фото: '.$event->title, 0, 100),
                'description' => 'Фото з офлайн-зустрічі '.$event->starts_at->timezone('Europe/Kyiv')->format('d.m.Y'),
                'privacy' => PhotoAlbum::PRIVACY_PUBLIC,
                'comments_enabled' => true,
            ]);
            $event->forceFill(['photo_album_id' => $album->id])->save();
            CommunityLog::record($community, $request->user(), 'meetup.album', null, $event->title);
        }

        return response()->json(['album' => ['id' => $event->photo_album_id], 'message' => 'Альбом зустрічі готовий — діліться фото.']);
    }

    private function guard(Community $community, CommunityEvent $event): void
    {
        app(Plugins::class)->ensure('community_meetups');
        abort_unless($event->community_id === $community->id && $event->kind === CommunityEvent::MEETUP, 404);
    }

    private function member(mixed $user, Community $community): bool
    {
        return $user !== null && ($community->membershipFor($user)?->status === CommunityMember::STATUS_ACTIVE || $user->isStaff());
    }
}
