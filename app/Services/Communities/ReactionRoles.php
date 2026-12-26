<?php

namespace App\Services\Communities;

use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityRole;
use App\Models\Message;
use App\Models\User;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\DB;

/**
 * Роль за реакцією: керівник надсилає в канал повідомлення з кнопками «реакція — роль».
 * Реакція в людини на повідомлення одна, тож із одного повідомлення вона має щонайбільше одну роль:
 * інша реакція міняє роль, зняття — забирає. Роздаються лише ролі без прав.
 */
class ReactionRoles
{
    public function __construct(private readonly Plugins $plugins) {}

    /**
     * Перевірений список «реакція — роль» для meta повідомлення.
     *
     * @param  list<array{emoji: string, role_id: int}>  $items
     * @return list<array{emoji: string, role_id: int, name: string, color: string|null}>
     */
    public function items(Community $community, array $items): array
    {
        $roles = CommunityRole::query()->where('community_id', $community->id)->whereIn('id', array_column($items, 'role_id'))->get()->keyBy('id');
        $out = [];
        foreach ($items as $item) {
            $role = $roles->get($item['role_id']);
            abort_if($role === null, 422, 'Роль не знайдено.');
            abort_if($role->permissions > 0, 422, 'Роль «'.$role->name.'» має права — її видає лише керівник.');
            $out[] = ['emoji' => $item['emoji'], 'role_id' => $role->id, 'name' => $role->name, 'color' => $role->color];
        }

        return $out;
    }

    /** Людина поставила ($emoji) чи зняла (null) реакцію — оновити її роль із цього повідомлення. */
    public function apply(Message $message, User $user, ?string $emoji): void
    {
        $items = $message->meta['role_pick'] ?? null;
        if (! is_array($items) || $items === [] || ! $this->plugins->on('community_roles')) {
            return;
        }
        $communityId = CommunityChannel::query()->where('conversation_id', $message->conversation_id)->value('community_id');
        $community = $communityId === null ? null : Community::query()->whereKey((int) $communityId)->first();
        if ($community === null || ! $community->membershipFor($user)?->isActive()) {
            return;
        }
        // Роль могли видалити або дати їй права вже після публікації — таку реакція не чіпає.
        $allowed = CommunityRole::query()->where('community_id', $community->id)->where('permissions', 0)
            ->whereIn('id', array_column($items, 'role_id'))->pluck('id')->map(fn ($id) => (int) $id)->all();
        $pick = null;
        foreach ($items as $item) {
            if (($item['emoji'] ?? null) === $emoji && in_array((int) $item['role_id'], $allowed, true)) {
                $pick = (int) $item['role_id'];
            }
        }
        DB::transaction(function () use ($allowed, $pick, $user) {
            DB::table('community_role_user')->whereIn('community_role_id', $allowed)->where('user_id', $user->id)->delete();
            if ($pick !== null) {
                DB::table('community_role_user')->insertOrIgnore(['community_role_id' => $pick, 'user_id' => $user->id, 'created_at' => now()]);
            }
        });
    }

    /** Роль перейменували, перефарбували чи видалили — оновити вже надіслані повідомлення. */
    public function refresh(CommunityRole $role, bool $removed = false): void
    {
        Message::query()->whereNotNull('meta->role_pick')
            ->whereIn('conversation_id', CommunityChannel::query()->where('community_id', $role->community_id)->whereNotNull('conversation_id')->select('conversation_id'))
            ->get()->each(function (Message $message) use ($role, $removed) {
                $items = [];
                foreach ($message->meta['role_pick'] ?? [] as $item) {
                    if ((int) $item['role_id'] !== $role->id) {
                        $items[] = $item;
                    } elseif (! $removed && $role->permissions === 0) {
                        $items[] = [...$item, 'name' => $role->name, 'color' => $role->color];
                    }
                }
                if ($items !== ($message->meta['role_pick'] ?? [])) {
                    $message->forceFill(['meta' => [...$message->meta ?? [], 'role_pick' => $items]])->saveQuietly();
                }
            });
    }
}
