<?php

namespace App\Services\Party;

use App\Models\PartyPost;
use App\Models\TeammateReview;
use App\Models\User;
use App\Models\UserBlock;

/**
 * Репутація тімейта: після паті учасники відмічають «допомагав», «на зв’язку», «токсичний».
 * На профілі — лише підсумок (рівень), без того, хто й що написав. Підбір спершу показує людей з доброю репутацією.
 */
class Reputation
{
    /** Скільки відгуків потрібно, щоб показати рівень (інакше — «новачок»). */
    public const MIN_REVIEWS = 3;

    /** @param  list<string>  $tags */
    public function review(PartyPost $party, User $from, User $to, array $tags): void
    {
        abort_if($from->id === $to->id, 422, 'Себе оцінювати не можна.');
        abort_unless($this->participant($party, $from) && $this->participant($party, $to), 403, 'Оцінювати можна лише тімейтів з однієї паті.');
        abort_if($party->starts_at !== null && $party->starts_at->isFuture() && $party->isOpen(), 422, 'Оцінити можна після гри.');
        $tags = array_values(array_intersect(array_keys(TeammateReview::TAGS), $tags));
        abort_if($tags === [], 422, 'Оберіть хоча б одну позначку.');
        TeammateReview::query()->updateOrCreate(
            ['party_post_id' => $party->id, 'from_user_id' => $from->id, 'to_user_id' => $to->id],
            ['tags' => $tags],
        );
    }

    public function participant(PartyPost $party, User $user): bool
    {
        return $party->user_id === $user->id || $party->hasMember($user);
    }

    /**
     * Підсумок для профілю: рівень і кількість добрих позначок; «токсичний» окремо не показуємо.
     *
     * @return array{level: string, label: string, reviews: int, helpful: int, connected: int}
     */
    public function summary(User $user): array
    {
        $rows = TeammateReview::query()->where('to_user_id', $user->id)->latest('id')->limit(200)->pluck('tags');
        $count = ['helpful' => 0, 'connected' => 0, 'toxic' => 0];
        foreach ($rows as $tags) {
            foreach ((array) $tags as $tag) {
                if (isset($count[$tag])) {
                    $count[$tag]++;
                }
            }
        }
        $reviews = $rows->count();
        $level = $reviews < self::MIN_REVIEWS ? 'new' : match (true) {
            $reviews <= $count['toxic'] * 3 => 'bad',
            $reviews <= $count['helpful'] + $count['connected'] => 'good',
            default => 'ok',
        };
        $labels = ['new' => 'Ще мало відгуків', 'good' => 'Надійний тімейт', 'ok' => 'Звичайна репутація', 'bad' => 'Скарги від тімейтів'];

        return ['level' => $level, 'label' => $labels[$level], 'reviews' => $reviews, 'helpful' => $count['helpful'], 'connected' => $count['connected']];
    }

    /**
     * Бал для сортування підбору: добрі позначки мінус потрійні скарги.
     *
     * @param  list<int>  $userIds
     * @return array<int, int>
     */
    public function scores(array $userIds): array
    {
        if ($userIds === []) {
            return [];
        }
        $scores = [];
        TeammateReview::query()->whereIn('to_user_id', $userIds)->get(['to_user_id', 'tags'])
            ->each(function (TeammateReview $r) use (&$scores) {
                foreach ($r->tags as $tag) {
                    $scores[$r->to_user_id] = ($scores[$r->to_user_id] ?? 0) + ($tag === 'toxic' ? -3 : 1);
                }
            });

        return $scores;
    }

    /**
     * Що глядач уже відмітив у цій паті: id тімейта → позначки.
     *
     * @return array<int, list<string>>
     */
    public function given(PartyPost $party, User $viewer): array
    {
        return TeammateReview::query()->where('party_post_id', $party->id)->where('from_user_id', $viewer->id)
            ->get(['to_user_id', 'tags'])->mapWithKeys(fn (TeammateReview $r) => [$r->to_user_id => $r->tags])->all();
    }

    /** @return list<int> обидва напрями блокування */
    public static function blockedIds(User $user): array
    {
        return array_values(UserBlock::query()->where('user_id', $user->id)->pluck('blocked_id')
            ->merge(UserBlock::query()->where('blocked_id', $user->id)->pluck('user_id'))->map(fn ($id) => (int) $id)->all());
    }
}
