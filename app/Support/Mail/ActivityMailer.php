<?php

namespace App\Support\Mail;

use App\Http\Controllers\Mail\UnsubscribeController;
use App\Mail\SocialActivityMail;
use App\Models\Community;
use App\Models\Family;
use App\Models\User;
use App\Support\I18n\Locales;
use App\Support\I18n\Translations;
use App\Support\NotifyPrefs;
use App\Support\Plural;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

/**
 * Один лист «Поки вас не було» замість листа на кожну оцінку: лише непрочитане, лише тим, хто відтоді не заходив,
 * і не частіше ніж раз на пів доби. Текст той самий, що в дзвіночку.
 */
class ActivityMailer
{
    /** Скільки хвилин сповіщення чекає, поки його прочитають на сайті чи в застосунку. */
    public const WAIT_MINUTES = 30;

    public const GAP_HOURS = 12;

    /** Скільки рядків у листі; решта — числом. */
    public const LINES = 6;

    /** Застаріває за годину або вже має свій лист. */
    private const SKIP = [
        'friend_playing', 'stream_live', 'server_up', 'server_wipe', 'server_slot', 'listen_room', 'level_up', 'card_earned', 'chat_streak', 'morning_digest', 'daily_digest',
        'new_login', 'broadcast', 'party_quick', 'join_game', 'site_watch',
    ];

    /** Про гроші й строк підписки пишемо, навіть якщо людина заходила, але не побачила. */
    private const ALWAYS = ['payment_failed', 'payment_refunded', 'plus_charge', 'plus_soon', 'plus_ended'];

    public function run(): int
    {
        $sent = 0;
        $ids = NotifyPrefs::visible(DatabaseNotification::query())
            ->where('notifiable_type', (new User)->getMorphClass())->whereNull('read_at')
            ->whereBetween('created_at', [now()->subDay(), now()->subMinutes(self::WAIT_MINUTES)])
            ->distinct()->pluck('notifiable_id');
        foreach ($ids->chunk(200) as $chunk) {
            User::query()->whereIn('id', $chunk)->whereNull('banned_at')->whereNull('frozen_at')
                ->where(fn ($q) => $q->whereNull('email_social')->orWhere('email_social', true))
                ->where(fn ($q) => $q->whereNull('activity_mailed_at')->orWhere('activity_mailed_at', '<=', now()->subHours(self::GAP_HOURS)))
                ->get()->each(function (User $user) use (&$sent) {
                    $sent += rescue(fn () => $this->send($user), false, report: true) ? 1 : 0;
                });
        }

        return $sent;
    }

    private function send(User $user): bool
    {
        $email = trim((string) $user->email);
        if (filter_var($email, FILTER_VALIDATE_EMAIL) === false || ! NotifyPrefs::enabled($user, 'email') || $user->inQuietHours() || $user->pausedUntil() !== null) {
            return false;
        }
        $since = max(now()->subDay()->getTimestamp(), $user->activity_mailed_at?->getTimestamp() ?? 0);
        $rows = NotifyPrefs::visible($user->unreadNotifications())
            ->where('created_at', '>', Carbon::createFromTimestamp($since))->where('created_at', '<=', now()->subMinutes(self::WAIT_MINUTES))
            ->latest()->limit(200)->get()
            ->filter(fn (DatabaseNotification $n) => $this->worthMailing($user, $n))->values();
        if ($rows->isEmpty()) {
            return false;
        }

        $locale = app(Locales::class)->forUser($user);
        $senders = $this->senders($rows->take(self::LINES));
        $lines = array_values($rows->take(self::LINES)->map(fn (DatabaseNotification $n) => $this->line($n->data, $senders, $locale))->all());
        $total = $rows->count();
        $subject = $total === 1
            ? trim($lines[0]['who'].' '.$lines[0]['text'])
            : app(Translations::class)->line(Plural::of($total, "{$total} нове сповіщення на GameCon", "{$total} нові сповіщення на GameCon", "{$total} нових сповіщень на GameCon"), $locale);

        // Спершу позначка, потім лист: збій пошти не має перетворитися на десять однакових листів.
        $user->forceFill(['activity_mailed_at' => now()])->saveQuietly();
        Mail::to($email)->locale($locale)->queue(new SocialActivityMail(
            subjectLine: Str::limit($subject, 120),
            intro: 'Поки вас не було',
            actionUrl: $total === 1 ? $lines[0]['url'] : url('/notifications'),
            fromName: (string) config('app.name'),
            unsubscribeUrl: UnsubscribeController::url($user),
            lines: $lines,
            more: $total - count($lines),
        ));

        return true;
    }

    private function worthMailing(User $user, DatabaseNotification $n): bool
    {
        $kind = (string) ($n->data['kind'] ?? '');
        if (in_array($kind, self::SKIP, true) || str_starts_with($kind, 'air_alert') || str_starts_with($kind, 'leadership')
            || trim((string) ($n->data['text'] ?? '')) === '' || ! NotifyPrefs::allowsKind($user, $kind)) {
            return false;
        }

        return in_array($kind, self::ALWAYS, true) || $user->last_seen_at === null || $user->last_seen_at->lt($n->created_at);
    }

    /**
     * Імена людей, сімей і спільнот — одним запитом на вид.
     *
     * @param  Collection<int, DatabaseNotification>  $rows
     * @return array{actor: array<int, string>, family: array<int, string>, community: array<int, string>}
     */
    private function senders(Collection $rows): array
    {
        $ids = fn (string $key) => $rows->pluck('data.'.$key)->filter()->unique()->values();

        return [
            'actor' => User::query()->whereIn('id', $ids('actor_id'))->get()->mapWithKeys(fn (User $u) => [$u->id => (string) $u->name])->all(),
            'family' => Family::query()->whereIn('id', $ids('family_id'))->get()->mapWithKeys(fn (Family $f) => [$f->id => '['.$f->tag.'] '.$f->name])->all(),
            'community' => Community::query()->whereIn('id', $ids('community_id'))->get()->mapWithKeys(fn (Community $c) => [$c->id => (string) $c->name])->all(),
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @param  array{actor: array<int, string>, family: array<int, string>, community: array<int, string>}  $senders
     * @return array{who: string, text: string, excerpt: string, url: string}
     */
    private function line(array $data, array $senders, string $locale): array
    {
        // Кілька людей разом («3 людини поділилися…») — уже без імені.
        $who = (int) ($data['count'] ?? 1) > 1 ? '' : ($senders['actor'][(int) ($data['actor_id'] ?? 0)]
            ?? $senders['family'][(int) ($data['family_id'] ?? 0)] ?? $senders['community'][(int) ($data['community_id'] ?? 0)] ?? '');
        $url = (string) ($data['url'] ?? '');

        return [
            'who' => Str::limit($this->plain($who), 80),
            'text' => Str::limit(app(Translations::class)->line($this->plain((string) $data['text']), $locale), 300),
            'excerpt' => Str::limit($this->plain((string) ($data['excerpt'] ?? '')), 160),
            'url' => url(str_starts_with($url, '/') ? $url : '/notifications'),
        ];
    }

    private function plain(string $value): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', str_replace("\0", ' ', $value)));
    }
}
