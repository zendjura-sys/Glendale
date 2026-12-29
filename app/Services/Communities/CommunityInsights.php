<?php

namespace App\Services\Communities;

use App\Models\Community;
use App\Models\CommunityEvent;
use App\Models\CommunityMember;
use App\Models\CommunityRole;
use Illuminate\Support\Facades\DB;

/**
 * Статистика спільноти для керівників (група 15C): ріст, активність, канали, події —
 * і короткі поради, що покращити, з посиланням на потрібне місце.
 */
class CommunityInsights
{
    /**
     * @return array{numbers: array<string, int>, joins: list<array{day: string, count: int}>, tips: list<array{key: string, text: string, url: string}>}
     */
    public function for(Community $community): array
    {
        $members = DB::table('community_members')->where('community_members.community_id', $community->id)->where('community_members.status', CommunityMember::STATUS_ACTIVE);
        $total = (clone $members)->count();
        $new7 = (clone $members)->where('community_members.created_at', '>=', now()->subDays(7))->count();
        $new30 = (clone $members)->where('community_members.created_at', '>=', now()->subDays(30))->count();
        $active7 = (clone $members)->join('users', 'users.id', '=', 'community_members.user_id')->where('users.last_seen_at', '>=', now()->subDays(7))->count();
        $engaged = (clone $members)->where('community_members.points', '>', 0)->count();
        $messages7 = DB::table('messages')
            ->join('conversations', 'conversations.id', '=', 'messages.conversation_id')
            ->join('community_channels', 'community_channels.id', '=', 'conversations.community_channel_id')
            ->where('community_channels.community_id', $community->id)
            ->where('messages.created_at', '>=', now()->subDays(7))->whereNull('messages.deleted_at')->count();
        $posts30 = DB::table('posts')->whereNull('deleted_at')->where('wall_type', 'community')->where('wall_id', $community->id)->where('created_at', '>=', now()->subDays(30))->count();
        $upcoming = CommunityEvent::query()->where('community_id', $community->id)->where('starts_at', '>=', now())->count();
        $channels = $community->channels()->count();
        $roles = CommunityRole::query()->where('community_id', $community->id)->where('self_assign', true)->count();

        $joins = [];
        $byDay = (clone $members)->where('community_members.created_at', '>=', now()->subDays(13)->startOfDay())->pluck('community_members.created_at')
            ->countBy(fn ($at) => substr((string) $at, 0, 10));
        for ($i = 13; $i >= 0; $i--) {
            $day = now()->subDays($i)->toDateString();
            $joins[] = ['day' => $day, 'count' => (int) ($byDay[$day] ?? 0)];
        }

        $base = '/c/'.$community->slug;
        $tips = [];
        $tip = function (bool $when, string $key, string $text, string $url) use (&$tips): void {
            if ($when) {
                $tips[] = ['key' => $key, 'text' => $text, 'url' => $url];
            }
        };
        $tip(blank($community->rules), 'rules', 'Додайте правила — новачкам простіше, модераторам менше суперечок.', $base.'/settings');
        $tip($community->avatar_path === null || $community->cover_path === null, 'look', 'Поставте аватар і обкладинку — спільноти з ними частіше відкривають в огляді.', $base.'/settings');
        $tip($roles === 0, 'roles', 'Створіть ролі на вибір при вступі — люди одразу знайдуть своїх.', $base.'?tab=roles');
        $tip($channels < 3, 'channels', 'Мало каналів: додайте окремі для пошуку тімейтів, скрінів і голосу.', $base.'/channels');
        $tip($upcoming === 0, 'events', 'Немає майбутніх подій — заплануйте турнір, AMA чи LAN-вечірку.', $base.'/calendar');
        $tip($total >= 5 && $active7 * 100 < $total * 30, 'active', 'Заходять менше третини учасників — нагадайте про себе подією чи опитуванням.', $base);
        $tip($new7 === 0, 'growth', 'За тиждень ніхто не вступив — поділіться запрошенням або знайдіть спільноту-партнера.', $base.'?tab=partners');
        $tip($messages7 === 0 && $channels > 0, 'chat', 'У каналах тиша — почніть обговорення або закріпіть питання дня.', $base.'/channels');

        return [
            'numbers' => ['members' => $total, 'new_7d' => $new7, 'new_30d' => $new30, 'active_7d' => $active7, 'engaged' => $engaged, 'messages_7d' => $messages7, 'posts_30d' => $posts30, 'upcoming_events' => $upcoming, 'channels' => $channels],
            'joins' => $joins,
            'tips' => $tips,
        ];
    }
}
