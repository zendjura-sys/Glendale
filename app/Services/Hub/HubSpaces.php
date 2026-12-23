<?php

namespace App\Services\Hub;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Community;
use App\Models\CommunityMember;
use App\Models\Conversation;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\User;
use App\Models\VoiceRoom;
use App\Services\Communities\CommunityChannels;
use App\Services\Messenger;
use App\Support\Modules\ModuleManager;
use Illuminate\Support\Facades\DB;

/**
 * «Хаб» — усе спілкування в одному місці (як рейка серверів у месенджерах для геймерів):
 * зліва сім’ї, клани, гільдії й спільноти людини; усередині — категорії з груповими чатами
 * й голосовими кімнатами; окремо — особисті й звичайні групові чати.
 */
class HubSpaces
{
    public const KINDS = ['family', 'clan', 'guild', 'community'];

    public function __construct(
        private readonly Messenger $messenger,
        private readonly ModuleManager $modules,
        private readonly CommunityChannels $channels,
    ) {}

    /**
     * Рейка: простори людини з кількістю непрочитаного.
     *
     * @return list<array{key: string, kind: string, id: int, slug: string, name: string, avatar_url: string|null, unread: int, href: string}>
     */
    public function rail(User $user): array
    {
        $out = [];
        if ($this->modules->enabled('families')) {
            $ids = FamilyMember::query()->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->pluck('family_id');
            foreach (Family::query()->whereIn('id', $ids)->orderBy('name')->get() as $family) {
                $out[] = $this->item('family', $family->id, $family->slug, $family->name, $family->logo_url, $user, "/f/{$family->slug}");
            }
        }
        if ($this->modules->enabled('clans')) {
            $ids = ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->pluck('clan_id');
            foreach (Clan::query()->whereIn('id', $ids)->orderBy('name')->get() as $clan) {
                $kind = $clan->type === 'guild' ? 'guild' : 'clan';
                $out[] = $this->item($kind, $clan->id, $clan->slug, $clan->name, $clan->logo_url, $user, "/clans/{$clan->slug}");
            }
        }
        if ($this->modules->enabled('communities')) {
            $ids = CommunityMember::query()->where('user_id', $user->id)->where('status', CommunityMember::STATUS_ACTIVE)->pluck('community_id');
            $communities = Community::query()->whereIn('id', $ids)->orderBy('name')->limit(60)->get();
            // Непрочитане всіх спільнот — двома запитами, скільки б їх у людини не було.
            $owners = DB::table('community_channels')->whereIn('community_id', $communities->modelKeys())->whereNotNull('conversation_id')->pluck('community_id', 'conversation_id');
            $unread = [];
            foreach ($this->unread($user, array_values(array_map('intval', $owners->keys()->all()))) as $conversationId => $n) {
                $unread[(int) $owners[$conversationId]] = ($unread[(int) $owners[$conversationId]] ?? 0) + $n;
            }
            foreach ($communities as $community) {
                $out[] = $this->space('community', $community->id, $community->slug, $community->name, $community->avatar_url, $unread[$community->id] ?? 0, "/c/{$community->slug}");
            }
        }

        return $out;
    }

    /**
     * Дерево простору: категорії з кімнатами. null — простору немає або людина не учасник.
     *
     * @return array{key: string, kind: string, id: int, slug: string, name: string, avatar_url: string|null, href: string, categories: list<array{name: string, rooms: list<array<string, mixed>>}>}|null
     */
    public function tree(User $user, string $kind, int $id): ?array
    {
        $item = collect($this->rail($user))->first(fn (array $s) => $s['kind'] === $kind && $s['id'] === $id);
        if ($item === null) {
            return null;
        }
        $categories = [];
        if ($kind === 'community') {
            $community = Community::query()->findOrFail($id);
            $tree = $this->channels->tree($community, $user);
            $room = fn (array $c) => $c['type'] === 'voice'
                ? ['type' => 'voice', 'id' => $c['voice_room_id'], 'name' => $c['name'], 'people' => $c['voice'], 'href' => "/c/{$community->slug}/channels/{$c['id']}"]
                : ($c['type'] === 'forum'
                ? ['type' => 'forum', 'id' => $c['id'], 'name' => $c['name'], 'topic' => $c['topic'], 'unread' => 0, 'private' => $c['is_private'], 'href' => "/c/{$community->slug}/channels/{$c['id']}"]
                : ['type' => $c['type'] === 'announcement' ? 'announcement' : 'text', 'id' => $c['conversation_id'], 'name' => $c['name'], 'topic' => $c['topic'], 'unread' => $c['unread'], 'private' => $c['is_private']]);
            if ($tree['uncategorized'] !== []) {
                $categories[] = ['name' => 'Канали', 'rooms' => array_values(array_map($room, $tree['uncategorized']))];
            }
            foreach ($tree['categories'] as $category) {
                $categories[] = ['name' => $category['name'], 'rooms' => array_values(array_map($room, $category['channels']))];
            }
        } else {
            $conversations = $this->conversations($user, $kind, $id);
            $unread = $this->unread($user, array_map(fn (Conversation $c) => $c->id, $conversations));
            $texts = [];
            foreach ($conversations as $conversation) {
                $texts[] = ['type' => 'text', 'id' => $conversation->id, 'name' => $conversation->title ?: $item['name'], 'topic' => null, 'unread' => $unread[$conversation->id] ?? 0, 'private' => false];
            }
            $categories[] = ['name' => 'Текстові чати', 'rooms' => $texts];
            $owner = $kind === 'family' ? VoiceRoom::OWNER_FAMILY : VoiceRoom::OWNER_CLAN;
            $voices = [];
            foreach (VoiceRoom::query()->where('owner_type', $owner)->where('owner_id', $id)->with('participants.user')->orderBy('position')->orderBy('id')->get() as $voice) {
                $people = [];
                foreach ($voice->participants as $p) {
                    if ($p->user !== null) {
                        $people[] = $p->user->toCard();
                    }
                }
                $voices[] = ['type' => 'voice', 'id' => $voice->id, 'name' => $voice->name, 'people' => $people, 'href' => $item['href']];
            }
            if ($voices !== []) {
                $categories[] = ['name' => 'Голосові кімнати', 'rooms' => $voices];
            }
        }

        return [...$item, 'categories' => $categories];
    }

    /** Чи належить бесіда до якогось простору (сім’я, клан, гільдія, спільнота). */
    public function spaceOf(Conversation $conversation): ?string
    {
        if ($conversation->community_channel_id !== null) {
            $communityId = DB::table('community_channels')->where('id', $conversation->community_channel_id)->value('community_id');

            return $communityId ? 'community-'.$communityId : null;
        }
        if ($conversation->family_id !== null) {
            return 'family-'.$conversation->family_id;
        }
        $familyId = Family::query()->where('conversation_id', $conversation->id)->value('id');
        if ($familyId) {
            return 'family-'.$familyId;
        }
        $clan = Clan::query()->where('conversation_id', $conversation->id)->first(['id', 'type']);

        return $clan ? ($clan->type === 'guild' ? 'guild-' : 'clan-').$clan->id : null;
    }

    /**
     * Id бесід, що належать просторам (у «Особистих» їх не показуємо).
     *
     * @return list<int>
     */
    public function spaceConversationIds(User $user): array
    {
        $families = Family::query()->whereNotNull('conversation_id')->pluck('conversation_id')->all();
        $clans = Clan::query()->whereNotNull('conversation_id')->pluck('conversation_id')->all();
        $linked = Conversation::query()->whereNotNull('family_id')
            ->whereHas('participants', fn ($q) => $q->where('user_id', $user->id))->pluck('id')->all();

        return array_values(array_unique(array_map('intval', [...$families, ...$clans, ...$linked])));
    }

    /**
     * @return list<Conversation>
     */
    private function conversations(User $user, string $kind, int $id): array
    {
        $ids = [];
        if ($kind === 'family') {
            $family = Family::query()->findOrFail($id);
            if ($family->conversation_id) {
                $ids[] = $family->conversation_id;
            }
            $ids = [...$ids, ...Conversation::query()->where('family_id', $id)->pluck('id')->all()];
        } else {
            $clanConversation = Clan::query()->whereKey($id)->value('conversation_id');
            if ($clanConversation) {
                $ids[] = $clanConversation;
            }
        }
        $mine = DB::table('conversation_participants')->whereIn('conversation_id', $ids)->where('user_id', $user->id)->whereNull('left_at')->pluck('conversation_id')->all();

        return array_values(Conversation::query()->whereIn('id', $mine)->orderByRaw('case when family_id is null then 0 else 1 end')->orderBy('id')->get()->all());
    }

    /**
     * @param  list<int>  $ids
     * @return array<int, int>
     */
    private function unread(User $user, array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        return DB::table('conversation_participants as me')
            ->where('me.user_id', $user->id)->whereIn('me.conversation_id', $ids)
            ->select('me.conversation_id')
            ->selectSub(fn ($q) => $this->messenger->unreadMessages($q->selectRaw('count(*)'), $user->id, 'me'), 'n')
            ->pluck('n', 'conversation_id')->map(fn ($n) => (int) $n)->all();
    }

    /**
     * @return array{key: string, kind: string, id: int, slug: string, name: string, avatar_url: string|null, unread: int, href: string}
     */
    private function item(string $kind, int $id, string $slug, string $name, ?string $avatar, User $user, string $href): array
    {
        $ids = array_map(fn (Conversation $c) => $c->id, $this->conversations($user, $kind, $id));

        return $this->space($kind, $id, $slug, $name, $avatar, array_sum($this->unread($user, $ids)), $href);
    }

    /**
     * @return array{key: string, kind: string, id: int, slug: string, name: string, avatar_url: string|null, unread: int, href: string}
     */
    private function space(string $kind, int $id, string $slug, string $name, ?string $avatar, int $unread, string $href): array
    {
        return ['key' => "{$kind}-{$id}", 'kind' => $kind, 'id' => $id, 'slug' => $slug, 'name' => $name, 'avatar_url' => $avatar, 'unread' => $unread, 'href' => $href];
    }
}
