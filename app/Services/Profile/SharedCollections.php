<?php

namespace App\Services\Profile;

use App\Models\ClanMember;
use App\Models\FamilyMember;
use App\Models\PartyMember;
use App\Models\PartyPost;
use App\Models\Post;
use App\Models\SharedCollection;
use App\Models\SharedCollectionItem;
use App\Models\User;

/**
 * Спільні добірки: дошка закладок паті, клану чи сім’ї — гайди, відео, посилання й пости за темами.
 * Бачать і доповнюють лише учасники.
 */
class SharedCollections
{
    public function member(User $user, string $scope, int $id): bool
    {
        return match ($scope) {
            'party' => PartyPost::query()->whereKey($id)->where('user_id', $user->id)->exists()
                || PartyMember::query()->where('party_post_id', $id)->where('user_id', $user->id)->exists(),
            'clan' => ClanMember::query()->where('clan_id', $id)->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->exists(),
            'family' => FamilyMember::query()->where('family_id', $id)->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->exists(),
            default => false,
        };
    }

    /** @return list<array<string, mixed>> */
    public function of(string $scope, int $id): array
    {
        return array_values(SharedCollection::query()->where('scope', $scope)->where('scope_id', $id)->with(['items' => fn ($q) => $q->latest('id')->limit(100), 'items.user'])
            ->latest('updated_at')->get()->map(fn (SharedCollection $c) => self::present($c))->all());
    }

    /** @return array<string, mixed> */
    public static function present(SharedCollection $c): array
    {
        $items = $c->items->map(fn (SharedCollectionItem $i) => [
            'id' => $i->id, 'kind' => $i->kind, 'topic' => $i->topic, 'title' => $i->title, 'url' => $i->url, 'post_id' => $i->post_id,
            'by' => $i->user?->toCard(),
        ])->values();

        return ['id' => $c->id, 'scope' => $c->scope, 'scope_id' => $c->scope_id, 'title' => $c->title,
            'topics' => $items->pluck('topic')->filter()->unique()->values()->all(), 'items' => $items->all()];
    }

    /** @param  array{kind: string, title: string, topic?: string|null, url?: string|null, post_id?: int|null}  $data */
    public function add(SharedCollection $collection, User $user, array $data): SharedCollectionItem
    {
        $postId = isset($data['post_id']) ? (int) $data['post_id'] : null;
        if ($postId !== null) {
            abort_unless(Post::query()->whereKey($postId)->where('visibility', Post::VISIBILITY_PUBLIC)->exists(), 422);
        }
        $item = $collection->items()->create([
            'user_id' => $user->id, 'kind' => $data['kind'], 'topic' => isset($data['topic']) ? trim((string) $data['topic']) ?: null : null,
            'title' => trim($data['title']), 'url' => $data['url'] ?? null, 'post_id' => $postId,
        ]);
        $collection->touch();

        return $item;
    }
}
