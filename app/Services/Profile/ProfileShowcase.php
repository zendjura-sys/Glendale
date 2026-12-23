<?php

namespace App\Services\Profile;

use App\Models\User;
use App\Services\FriendshipService;

/**
 * Вітрина профілю: людина сама обирає 3–6 блоків і для кожного — хто бачить (усі, друзі, близькі).
 */
class ProfileShowcase
{
    public const BLOCKS = ['status', 'voice', 'cards', 'timeline', 'questions', 'setup', 'ids', 'collections'];

    public const DEFAULT = ['status', 'voice', 'timeline', 'cards'];

    public const PRIVACY = ['everyone', 'friends', 'close'];

    public const MIN = 3;

    public const MAX = 6;

    public function __construct(private readonly FriendshipService $friendships) {}

    /** @return array{blocks: list<string>, privacy: array<string, string>} */
    public function settings(User $user): array
    {
        $blocks = array_values(array_intersect((array) $user->pref('showcase', self::DEFAULT), self::BLOCKS));
        $privacy = [];
        foreach ((array) $user->pref('showcase_privacy', []) as $block => $who) {
            if (in_array($block, self::BLOCKS, true) && in_array($who, self::PRIVACY, true)) {
                $privacy[$block] = $who;
            }
        }

        return ['blocks' => $blocks !== [] ? $blocks : self::DEFAULT, 'privacy' => $privacy];
    }

    /**
     * @param  list<string>  $blocks
     * @param  array<string, string>  $privacy
     */
    public function save(User $user, array $blocks, array $privacy): void
    {
        $blocks = array_values(array_unique(array_intersect($blocks, self::BLOCKS)));
        abort_unless(count($blocks) >= self::MIN && count($blocks) <= self::MAX, 422, 'Оберіть від 3 до 6 блоків.');
        $privacy = array_filter($privacy, fn ($who, $block) => in_array($block, self::BLOCKS, true) && in_array($who, self::PRIVACY, true), ARRAY_FILTER_USE_BOTH);
        $user->mergePref(['showcase' => $blocks, 'showcase_privacy' => $privacy]);
    }

    /**
     * Блоки, які бачить глядач.
     *
     * @return list<string>
     */
    public function visible(User $user, ?User $viewer): array
    {
        $settings = $this->settings($user);
        if ($viewer?->id === $user->id) {
            return $settings['blocks'];
        }
        $friend = $viewer !== null && $this->friendships->status($viewer, $user) === FriendshipService::FRIENDS;
        $close = $viewer !== null && in_array($viewer->id, array_map('intval', (array) $user->pref('close_friends', [])), true);

        return array_values(array_filter($settings['blocks'], function (string $block) use ($settings, $friend, $close) {
            return match ($settings['privacy'][$block] ?? 'everyone') {
                'friends' => $friend || $close,
                'close' => $close,
                default => true,
            };
        }));
    }
}
