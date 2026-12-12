<?php

namespace App\Services\Communities;

use App\Models\Community;
use App\Models\CommunityMember;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Сезони запрошень (група 15C): яка спільнота за місяць привела найбільше активних людей.
 * Активний новачок — вступив цього місяця, лишився і вже набрав бали активності в спільноті.
 * Топ-3 минулого місяця отримують бейдж і місце в огляді спільнот.
 */
class InviteSeasons
{
    public const BADGES = [1 => 'Сезон запрошень: 1 місце', 2 => 'Сезон запрошень: 2 місце', 3 => 'Сезон запрошень: 3 місце'];

    /**
     * @return list<array{community_id: int, count: int, rank: int}>
     */
    public function board(CarbonInterface $month, int $limit = 20): array
    {
        $from = $month->copy()->startOfMonth();
        $rows = DB::table('community_members')
            ->join('communities', 'communities.id', '=', 'community_members.community_id')
            ->where('communities.is_listed', true)
            ->where('community_members.status', CommunityMember::STATUS_ACTIVE)
            ->where('community_members.role', '!=', CommunityMember::ROLE_OWNER)
            ->where('community_members.points', '>', 0)
            ->whereBetween('community_members.created_at', [$from, $from->copy()->endOfMonth()])
            ->groupBy('community_members.community_id')
            ->selectRaw('community_members.community_id as community_id, count(*) as n')
            ->orderByDesc('n')->orderBy('community_members.community_id')
            ->limit($limit)->get();
        $out = [];
        foreach ($rows as $i => $row) {
            $out[] = ['community_id' => (int) $row->community_id, 'count' => (int) $row->n, 'rank' => $i + 1];
        }

        return $out;
    }

    /**
     * Призери минулого місяця: id спільноти → місце.
     *
     * @return array<int, int>
     */
    public function winners(): array
    {
        $month = now()->subMonthNoOverflow();

        /** @var array<int, int> */
        return Cache::remember('invite-season:'.$month->format('Y-m'), 3600, function () use ($month) {
            $out = [];
            foreach ($this->board($month, 3) as $row) {
                $out[$row['community_id']] = $row['rank'];
            }

            return $out;
        });
    }

    public function badge(Community $community): ?string
    {
        $rank = $this->winners()[$community->id] ?? null;

        return $rank !== null ? self::BADGES[$rank] : null;
    }

    /**
     * Таблиця для сторінки: поточний місяць наживо + призери минулого.
     *
     * @return array{month: string, board: list<array<string, mixed>>, winners: list<array<string, mixed>>}
     */
    public function page(): array
    {
        $cards = function (array $rows): array {
            $communities = Community::query()->whereIn('id', array_column($rows, 'community_id'))->get()->keyBy('id');
            $out = [];
            foreach ($rows as $row) {
                $community = $communities->get($row['community_id']);
                if ($community !== null) {
                    $out[] = ['community' => $community->toCard(), 'count' => $row['count'], 'rank' => $row['rank']];
                }
            }

            return $out;
        };

        return [
            'month' => now()->format('Y-m'),
            'board' => $cards($this->board(now())),
            'winners' => $cards($this->board(now()->subMonthNoOverflow(), 3)),
        ];
    }
}
