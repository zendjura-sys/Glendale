<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\CommunityEvent;
use App\Models\CommunityLog;
use App\Models\CommunityPartner;
use App\Models\CommunityRole;
use App\Models\User;
use App\Notifications\AccountNotice;
use App\Services\Communities\CommunityInsights;
use App\Services\Communities\CommunityPermissions;
use App\Services\Communities\InviteSeasons;
use App\Services\Communities\ReactionRoles;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Ріст спільноти (група 15C): ролі й онбординг при вступі,
 * сезони запрошень, статистика з порадами для керівників і партнерства спільнот.
 */
class CommunityGrowthController extends Controller
{
    public function roles(Request $request, Community $community): JsonResponse
    {
        app(Plugins::class)->ensure('community_roles');
        $user = $request->user();
        $membership = $community->membershipFor($user);
        abort_unless($membership?->isActive() || $this->manages($user, $community), 403);
        $roles = CommunityRole::query()->where('community_id', $community->id)->withCount('users')->orderBy('position')->orderBy('id')->get();
        $mine = DB::table('community_role_user')->whereIn('community_role_id', $roles->pluck('id')->all())->where('user_id', $user->id)->pluck('community_role_id')->map(fn ($id) => (int) $id)->values()->all();
        $items = [];
        foreach ($roles as $role) {
            $items[] = $this->role($role, $mine);
        }
        $channels = [];
        $open = app(Plugins::class)->on('community_channels')
            ? $community->channels()->where('is_private', false)->orderBy('position')->limit(12)->get()
            : [];
        foreach ($open as $channel) {
            $channels[] = ['id' => $channel->id, 'name' => $channel->name, 'type' => $channel->type, 'topic' => $channel->topic];
        }

        $grantable = $this->manages($user, $community) ? app(CommunityPermissions::class)->mask($community, $user) : 0;

        return response()->json([
            'roles' => $items,
            'channels' => $channels,
            'can_manage' => $this->manages($user, $community),
            // Права, які роль може давати; керівник видає лише ті, що має сам.
            'permissions' => array_map(fn (array $p) => [...$p, 'grantable' => $user->isStaff() || in_array($p['key'], CommunityPermissions::keys($grantable), true)], CommunityPermissions::catalog()),
            // Картку вибору показуємо новачку один раз, доки він не обрав або не пропустив.
            'onboarding' => $membership !== null && $membership->getAttribute('onboarded_at') === null && $roles->contains('self_assign', true),
        ]);
    }

    public function saveMine(Request $request, Community $community): JsonResponse
    {
        app(Plugins::class)->ensure('community_roles');
        $user = $request->user();
        $membership = $community->membershipFor($user);
        abort_unless($membership?->isActive(), 403);
        $data = $request->validate(['role_ids' => ['present', 'array', 'max:'.CommunityRole::MAX], 'role_ids.*' => ['integer']]);
        // Сам обирає лише ролі без прав (ролі з правами видає керівник).
        $allowed = CommunityRole::query()->where('community_id', $community->id)->where('self_assign', true)->where('permissions', 0)->pluck('id')->all();
        $pick = array_values(array_intersect(array_map('intval', $data['role_ids']), array_map('intval', $allowed)));
        DB::transaction(function () use ($allowed, $pick, $user) {
            DB::table('community_role_user')->whereIn('community_role_id', $allowed)->where('user_id', $user->id)->delete();
            foreach ($pick as $id) {
                DB::table('community_role_user')->insertOrIgnore(['community_role_id' => $id, 'user_id' => $user->id, 'created_at' => now()]);
            }
        });
        $membership->forceFill(['onboarded_at' => now()])->save();

        return response()->json(['role_ids' => $pick, 'message' => $pick === [] ? 'Добре, ролі можна обрати пізніше.' : 'Ролі збережено.']);
    }

    public function storeRole(Request $request, Community $community): JsonResponse
    {
        app(Plugins::class)->ensure('community_roles');
        $user = $request->user();
        abort_unless($this->manages($user, $community), 403);
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:40'],
            'color' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'self_assign' => ['boolean'],
            'mentionable' => ['boolean'],
            'permissions' => ['array', 'max:10'],
            'permissions.*' => ['string', 'max:40'],
        ], [], ['name' => 'назва', 'color' => 'колір']);
        $permissions = $this->grantable($community, $user, $data['permissions'] ?? []);
        abort_if(CommunityRole::query()->where('community_id', $community->id)->count() >= CommunityRole::MAX, 422, 'У спільноті може бути до '.CommunityRole::MAX.' ролей.');
        abort_if(CommunityRole::query()->where('community_id', $community->id)->where('name', trim($data['name']))->exists(), 422, 'Така роль уже є.');
        $role = CommunityRole::query()->create([
            'community_id' => $community->id, 'name' => trim($data['name']), 'color' => $data['color'] ?? null,
            'self_assign' => $permissions === 0 && (bool) ($data['self_assign'] ?? true),
            'permissions' => $permissions,
            'mentionable' => (bool) ($data['mentionable'] ?? false),
            'position' => (int) CommunityRole::query()->where('community_id', $community->id)->max('position') + 1,
        ]);
        CommunityLog::record($community, $user, 'role.create', null, $role->name.$this->rightsNote($permissions));

        return response()->json(['role' => $this->role($role->loadCount('users'), []), 'message' => 'Роль додано.']);
    }

    /** Змінити роль: назва, колір, «обирають самі», права (лише ті, що має сам керівник). */
    public function updateRole(Request $request, Community $community, CommunityRole $role): JsonResponse
    {
        app(Plugins::class)->ensure('community_roles');
        $user = $request->user();
        abort_unless($role->community_id === $community->id && $this->manages($user, $community), 403);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'min:2', 'max:40'],
            'color' => ['sometimes', 'nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'self_assign' => ['sometimes', 'boolean'],
            'mentionable' => ['sometimes', 'boolean'],
            'permissions' => ['sometimes', 'array', 'max:10'],
            'permissions.*' => ['string', 'max:40'],
        ], [], ['name' => 'назва', 'color' => 'колір']);
        // Не можна змінити роль, що має більше прав, ніж сам керівник.
        $this->ensureCovers($community, $user, (int) $role->permissions);
        if (isset($data['name'])) {
            $name = trim($data['name']);
            abort_if(CommunityRole::query()->where('community_id', $community->id)->where('name', $name)->whereKeyNot($role->id)->exists(), 422, 'Така роль уже є.');
            $role->name = $name;
        }
        if (array_key_exists('color', $data)) {
            $role->color = $data['color'];
        }
        if (array_key_exists('permissions', $data)) {
            $role->permissions = $this->grantable($community, $user, $data['permissions']);
        }
        if (array_key_exists('self_assign', $data)) {
            $role->self_assign = (bool) $data['self_assign'];
        }
        if (array_key_exists('mentionable', $data)) {
            $role->mentionable = (bool) $data['mentionable'];
        }
        if ($role->permissions > 0) {
            $role->self_assign = false;
        }
        $changed = $role->isDirty('permissions');
        $role->save();
        app(ReactionRoles::class)->refresh($role);
        app(CommunityPermissions::class)->forget();
        CommunityLog::record($community, $user, 'role.update', null, $role->name.($changed ? $this->rightsNote((int) $role->permissions) : ''));

        return response()->json(['role' => $this->role($role->loadCount('users'), []), 'message' => 'Роль збережено.']);
    }

    /** Видати чи забрати роль учаснику (керівник). */
    public function assign(Request $request, Community $community, CommunityRole $role): JsonResponse
    {
        app(Plugins::class)->ensure('community_roles');
        $user = $request->user();
        abort_unless($role->community_id === $community->id && $this->manages($user, $community), 403);
        $data = $request->validate(['user_id' => ['required', 'integer'], 'on' => ['required', 'boolean']]);
        $target = User::query()->whereKey((int) $data['user_id'])->first();
        abort_unless($target !== null && $community->membershipFor($target)?->isActive(), 422, 'Це не учасник спільноти.');
        $this->ensureCovers($community, $user, (int) $role->permissions);
        DB::table('community_role_user')->where('community_role_id', $role->id)->where('user_id', $target->id)->delete();
        if ($data['on']) {
            DB::table('community_role_user')->insertOrIgnore(['community_role_id' => $role->id, 'user_id' => $target->id, 'created_at' => now()]);
        }
        app(CommunityPermissions::class)->forget();
        CommunityLog::record($community, $user, 'member.role', $target, ($data['on'] ? '+ ' : '− ').$role->name);

        return response()->json(['ok' => true]);
    }

    public function destroyRole(Request $request, Community $community, CommunityRole $role): JsonResponse
    {
        app(Plugins::class)->ensure('community_roles');
        $user = $request->user();
        abort_unless($role->community_id === $community->id && $this->manages($user, $community), 403);
        $this->ensureCovers($community, $user, (int) $role->permissions);
        CommunityLog::record($community, $user, 'role.delete', null, $role->name);
        app(ReactionRoles::class)->refresh($role, removed: true);
        $role->delete();

        return response()->json(['message' => 'Роль видалено.']);
    }

    public function season(InviteSeasons $seasons): JsonResponse
    {
        app(Plugins::class)->ensure('community_invite_seasons');

        return response()->json($seasons->page());
    }

    public function insights(Request $request, Community $community, CommunityInsights $insights): JsonResponse
    {
        app(Plugins::class)->ensure('community_insights');
        abort_unless($this->manages($request->user(), $community), 403);

        return response()->json($insights->for($community));
    }

    public function partners(Request $request, Community $community): JsonResponse
    {
        app(Plugins::class)->ensure('community_partners');
        $user = $request->user();
        $rows = CommunityPartner::query()->with(['community', 'partner'])
            ->where(fn ($q) => $q->where('community_id', $community->id)->orWhere('partner_id', $community->id))->latest('id')->limit(40)->get();
        $manages = $this->manages($user, $community);
        $partners = [];
        $incoming = [];
        $outgoing = [];
        $ids = [];
        foreach ($rows as $row) {
            $other = $row->community_id === $community->id ? $row->partner : $row->community;
            $card = ['id' => $row->id, 'community' => $other->toCard(), 'since' => $row->updated_at?->toIso8601String()];
            if ($row->status === CommunityPartner::ACCEPTED) {
                $partners[] = $card;
                $ids[] = $other->id;
            } elseif ($manages) {
                $row->partner_id === $community->id ? $incoming[] = $card : $outgoing[] = $card;
            }
        }
        // Взаємні анонси: найближчі відкриті події партнерів.
        $events = [];
        foreach (CommunityEvent::query()->with('community')->whereIn('community_id', $ids)->where('starts_at', '>=', now())->orderBy('starts_at')->limit(6)->get() as $event) {
            $events[] = ['id' => $event->id, 'title' => $event->title, 'starts_at' => $event->starts_at->toIso8601String(), 'kind' => $event->kind ?? 'online', 'community' => ['slug' => $event->community->slug, 'name' => $event->community->name, 'avatar_url' => $event->community->avatar_url]];
        }

        return response()->json(['partners' => $partners, 'incoming' => $incoming, 'outgoing' => $outgoing, 'events' => $events, 'can_manage' => $manages]);
    }

    public function proposePartner(Request $request, Community $community): JsonResponse
    {
        app(Plugins::class)->ensure('community_partners');
        $user = $request->user();
        abort_unless($this->manages($user, $community), 403);
        $data = $request->validate(['slug' => ['required', 'string', 'max:80']], [], ['slug' => 'спільнота']);
        $slug = trim((string) preg_replace('~^.*/c/~', '', trim($data['slug'])), '/@ ');
        $partner = Community::query()->where('slug', $slug)->first();
        abort_if($partner === null, 422, 'Не знайшли таку спільноту.');
        abort_if($partner->id === $community->id, 422, 'Це ваша ж спільнота.');
        $exists = CommunityPartner::query()->where(fn ($q) => $q->where('community_id', $community->id)->where('partner_id', $partner->id))
            ->orWhere(fn ($q) => $q->where('community_id', $partner->id)->where('partner_id', $community->id))->first();
        abort_if($exists !== null, 422, $exists?->status === CommunityPartner::ACCEPTED ? 'Ви вже партнери.' : 'Запит уже надіслано.');
        abort_if(CommunityPartner::query()->where('community_id', $community->id)->count() >= 20, 422, 'Забагато партнерств — розірвіть неактуальні.');
        CommunityPartner::query()->create(['community_id' => $community->id, 'partner_id' => $partner->id, 'status' => CommunityPartner::PENDING, 'created_by' => $user->id]);
        CommunityLog::record($community, $user, 'partner.request', null, $partner->name);
        $owner = User::query()->whereKey($partner->owner_id)->first();
        $owner?->notify(new AccountNotice('community_partner', $user, 'пропонує партнерство спільноті «'.$partner->name.'» від «'.$community->name.'»', $community->name, '/c/'.$partner->slug.'?tab=partners'));

        return response()->json(['message' => 'Запит надіслано — чекаємо згоди керівників «'.$partner->name.'».']);
    }

    public function acceptPartner(Request $request, Community $community, CommunityPartner $partnership): JsonResponse
    {
        app(Plugins::class)->ensure('community_partners');
        $user = $request->user();
        abort_unless($partnership->partner_id === $community->id && $this->manages($user, $community), 403);
        $partnership->update(['status' => CommunityPartner::ACCEPTED]);
        CommunityLog::record($community, $user, 'partner.accept', null, $partnership->community->name);

        return response()->json(['message' => 'Тепер ви партнери: події обох спільнот анонсуються одна в одної.']);
    }

    public function destroyPartner(Request $request, Community $community, CommunityPartner $partnership): JsonResponse
    {
        app(Plugins::class)->ensure('community_partners');
        $user = $request->user();
        abort_unless(in_array($community->id, [$partnership->community_id, $partnership->partner_id], true) && $this->manages($user, $community), 403);
        $other = $partnership->community_id === $community->id ? $partnership->partner : $partnership->community;
        CommunityLog::record($community, $user, 'partner.remove', null, $other->name);
        $partnership->delete();

        return response()->json(['message' => 'Партнерство завершено.']);
    }

    /**
     * @param  array<int>  $mine
     * @return array<string, mixed>
     */
    private function role(CommunityRole $role, array $mine): array
    {
        return [
            'id' => $role->id, 'name' => $role->name, 'color' => $role->color, 'self_assign' => $role->self_assign, 'mentionable' => $role->mentionable,
            'permissions' => CommunityPermissions::keys((int) $role->permissions),
            'from_discord' => $role->discord_role_id !== null,
            'members' => (int) ($role->getAttribute('users_count') ?? 0), 'mine' => in_array($role->id, $mine, true),
        ];
    }

    /**
     * Маска з форми, але не більше прав, ніж має сам керівник.
     *
     * @param  array<mixed>  $keys
     */
    private function grantable(Community $community, User $user, array $keys): int
    {
        $mask = CommunityPermissions::fromKeys(array_values(array_filter($keys, 'is_string')));
        $this->ensureCovers($community, $user, $mask);

        return $mask;
    }

    private function ensureCovers(Community $community, User $user, int $mask): void
    {
        if ($user->isStaff() || $mask === 0) {
            return;
        }
        $own = app(CommunityPermissions::class)->mask($community, $user);
        abort_unless(($own & $mask) === $mask, 403, 'Можна видавати лише ті права, які маєте самі.');
    }

    private function rightsNote(int $mask): string
    {
        $labels = [];
        foreach (CommunityPermissions::LABELS as $bit => $meta) {
            if (($mask & $bit) === $bit) {
                $labels[] = $meta['label'];
            }
        }

        return $labels === [] ? '' : ' (права: '.implode('; ', $labels).')';
    }

    private function manages(?User $user, Community $community): bool
    {
        return $user !== null && ((bool) $community->membershipFor($user)?->isManager() || $user->isStaff());
    }
}
