<?php

namespace App\Services\Account;

use App\Models\BroadcastRecording;
use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Community;
use App\Models\CommunityMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\PlusRenewal;
use App\Models\User;
use App\Notifications\AccountDeletionNotice;
use App\Services\Auth\AccountSecurity;
use App\Services\Broadcasts\Recordings;
use App\Services\Media\ImageThumbs;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Повне видалення акаунта. Спершу 14 днів на роздуми: сторінка схована, усі виходи виконано, вхід скасовує.
 * Потім: спільноти, клани й сім’ї переходять наступній людині, файли стираються з диска, рядки — з бази.
 * Облік оплат лишається без імені й пошти (вимога закону). Доріжки й кіно в каталозі — не особисті дані, лишаються.
 */
class AccountDeletion
{
    public const DAYS = 14;

    private const CODE_MINUTES = 15;

    /** Файли людини: таблиця, стовпець людини, стовпці з файлами, диск. */
    private const FILES = [
        ['photos', 'user_id', ['path'], 'public'],
        ['stories', 'user_id', ['path'], 'public'],
        ['articles', 'user_id', ['cover_path', 'carousel_poster_path'], 'public'],
        ['posts', 'author_id', ['carousel_poster_path'], 'public'],
        ['moments', 'user_id', ['video_path', 'vertical_path', 'thumbnail'], 'public'],
        ['playlists', 'user_id', ['cover_path'], 'public'],
        ['podcasts', 'user_id', ['cover_path'], 'public'],
        ['rp_characters', 'user_id', ['portrait_path'], 'public'],
        ['livecasts', 'host_id', ['cover_path'], 'public'],
        ['developer_apps', 'user_id', ['bot_avatar_path'], 'public'],
        ['server_bug_reports', 'user_id', ['image_path'], 'public'],
        ['verification_requests', 'user_id', ['document_path'], 'local'],
        ['data_exports', 'user_id', ['path'], 'local'],
    ];

    public function __construct(private readonly AccountSecurity $security, private readonly ImageThumbs $thumbs) {}

    /** Код на пошту — для тих, хто входить через Google і не має пароля. */
    public function sendCode(User $user): void
    {
        $code = (string) random_int(100000, 999999);
        Cache::put($this->codeKey($user), ['hash' => Hash::make($code), 'tries' => 0], now()->addMinutes(self::CODE_MINUTES));
        $user->notify(new AccountDeletionNotice('code', $code));
    }

    /** Пароль або код із листа. */
    public function confirm(User $user, ?string $password, ?string $code): void
    {
        if ($code !== null && trim($code) !== '') {
            $saved = Cache::get($this->codeKey($user));
            if (! is_array($saved) || $saved['tries'] >= 5) {
                throw ValidationException::withMessages(['code' => 'Код застарів. Надішліть новий.']);
            }
            if (! Hash::check(trim($code), $saved['hash'])) {
                Cache::put($this->codeKey($user), [...$saved, 'tries' => $saved['tries'] + 1], now()->addMinutes(self::CODE_MINUTES));
                throw ValidationException::withMessages(['code' => 'Код не підходить.']);
            }
            Cache::forget($this->codeKey($user));

            return;
        }
        if ($password === null || ! Hash::check($password, $user->password)) {
            throw ValidationException::withMessages(['password' => 'Невірний пароль.']);
        }
    }

    public function request(User $user, bool $withMessages): void
    {
        if ($user->role === User::ROLE_ADMIN && User::query()->where('role', User::ROLE_ADMIN)->whereKeyNot($user->id)->doesntExist()) {
            throw ValidationException::withMessages(['password' => 'Ви єдиний адміністратор сайту. Спершу призначте іншого.']);
        }
        $user->forceFill(['delete_at' => now()->addDays(self::DAYS), 'delete_messages' => $withMessages])->saveQuietly();
        // Автоматичних списань більше не буде, навіть якщо людина передумає — їх можна ввімкнути знову.
        PlusRenewal::query()->where('user_id', $user->id)->update(['active' => false]);
        $this->security->freeze($user, null);
        rescue(fn () => $user->notify(new AccountDeletionNotice('scheduled', now()->addDays(self::DAYS)->timezone('Europe/Kyiv')->format('d.m.Y'))));
        Log::info('account: deletion scheduled', ['user' => $user->id, 'messages' => $withMessages]);
    }

    /** Кому час настав. Помилка на одній людині не зупиняє інших. */
    public function purgeDue(int $limit = 50): int
    {
        $done = 0;
        foreach (User::query()->whereNotNull('delete_at')->where('delete_at', '<=', now())->orderBy('delete_at')->limit($limit)->get() as $user) {
            try {
                $this->purge($user);
                $done++;
            } catch (Throwable $e) {
                report($e);
            }
        }

        return $done;
    }

    public function purge(User $user): void
    {
        $id = $user->id;
        $files = ['public' => [], 'local' => []];
        foreach (self::FILES as [$table, $column, $paths, $disk]) {
            foreach ($paths as $path) {
                $files[$disk] = [...$files[$disk], ...$this->pluck(DB::table($table)->where($column, $id), $path)];
            }
        }
        $albums = DB::table('photo_albums')->where('owner_type', 'user')->where('owner_id', $id);
        $packs = DB::table('sticker_packs')->where('owner_type', 'user')->where('owner_id', $id);
        $files['public'] = [
            ...$files['public'],
            ...$this->pluck(DB::table('post_attachments')->whereIn('post_id', DB::table('posts')->where('author_id', $id)->select('id')), 'path'),
            ...$this->pluck(DB::table('podcast_episodes')->whereIn('podcast_id', DB::table('podcasts')->where('user_id', $id)->select('id')), 'audio_path'),
            ...$this->pluck(DB::table('photos')->whereIn('album_id', (clone $albums)->select('id')), 'path'),
            ...$this->pluck(DB::table('stickers')->whereIn('sticker_pack_id', (clone $packs)->select('id')), 'path'),
            ...array_filter([$user->avatar_path, $user->cover_path, $user->cover_video_path, $user->voice_status_path]),
        ];
        $messages = DB::table('messages')->where('user_id', $id);
        if ($user->delete_messages) {
            $files['public'] = [...$files['public'], ...$this->pluck(DB::table('message_attachments')->whereIn('message_id', (clone $messages)->select('id')), 'path')];
        }
        foreach (BroadcastRecording::query()->where('user_id', $id)->get() as $recording) {
            app(Recordings::class)->delete($recording, $user);
        }

        DB::transaction(function () use ($user, $id, $albums, $packs, $messages) {
            $this->handOver($user);
            $this->archivePayments($id);
            if ($user->delete_messages) {
                $messages->delete();
            }
            DB::table('photos')->where('user_id', $id)->delete();
            $albums->delete();
            $packs->delete();
            DB::table('notifications')->where('notifiable_type', $user->getMorphClass())->where('notifiable_id', $id)->delete();
            DB::table('sessions')->where('user_id', $id)->delete();
            $user->delete();
        });

        // Файли — після бази: якщо база не далась, нічого не втрачено.
        foreach ($files as $disk => $paths) {
            foreach (array_unique($paths) as $path) {
                rescue(function () use ($disk, $path) {
                    Storage::disk($disk)->delete($path);
                    if ($disk === 'public') {
                        $this->thumbs->delete($path);
                    }
                });
            }
        }
        Log::info('account: deleted', ['user' => $id, 'files' => count($files['public']) + count($files['local'])]);
    }

    /** Спільнота, клан і сім’я живуть далі: власником стає найстарший за посадою, потім за часом. */
    private function handOver(User $user): void
    {
        foreach (Community::query()->where('owner_id', $user->id)->get() as $community) {
            $next = CommunityMember::query()->where('community_id', $community->id)->where('user_id', '!=', $user->id)
                ->where('status', CommunityMember::STATUS_ACTIVE)
                ->orderByRaw("case role when 'admin' then 0 when 'editor' then 1 else 2 end")->orderBy('id')->first();
            if ($next === null) {
                $community->delete();

                continue;
            }
            $next->update(['role' => CommunityMember::ROLE_OWNER]);
            $community->update(['owner_id' => $next->user_id]);
        }
        foreach (Clan::query()->where('owner_id', $user->id)->get() as $clan) {
            $next = ClanMember::query()->where('clan_id', $clan->id)->where('user_id', '!=', $user->id)
                ->where('status', ClanMember::STATUS_ACTIVE)->orderByDesc('rank')->orderBy('id')->first();
            // Без учасників клан зникає разом із власником (каскад у базі).
            if ($next !== null) {
                $next->update(['rank' => Clan::LEADER_RANK]);
                $clan->update(['owner_id' => $next->user_id]);
            }
        }
        foreach (Family::query()->where('owner_id', $user->id)->get() as $family) {
            $next = FamilyMember::query()->where('family_id', $family->id)->whereNotNull('user_id')->where('user_id', '!=', $user->id)
                ->where('status', FamilyMember::STATUS_ACTIVE)->orderByDesc('rank')->orderBy('id')->first();
            if ($next !== null) {
                $next->update(['rank' => Family::LEADER_RANK, 'duties' => null]);
                $family->update(['owner_id' => $next->user_id]);
            }
        }
    }

    private function archivePayments(int $userId): void
    {
        $rows = DB::table('payment_orders')->where('user_id', $userId)->whereNotNull('paid_at')->get()->map(fn (object $o) => [
            'source' => 'order', 'source_id' => $o->id, 'product' => $o->product, 'amount' => (int) $o->amount,
            'method' => $o->method, 'reference' => $o->invoice_id, 'paid_at' => $o->paid_at,
        ])->concat(DB::table('wallet_topups')->where('user_id', $userId)->whereNotNull('paid_at')->get()->map(fn (object $t) => [
            'source' => 'topup', 'source_id' => $t->id, 'product' => null, 'amount' => (int) ($t->credited ?? $t->amount),
            'method' => $t->method, 'reference' => $t->code, 'paid_at' => $t->paid_at,
        ]));
        foreach ($rows->chunk(200) as $chunk) {
            DB::table('payment_archive')->insertOrIgnore($chunk->map(fn (array $row) => [...$row, 'former_user_id' => $userId, 'created_at' => now()])->values()->all());
        }
    }

    /** @return list<string> лише наші файли, не посилання на чужі сайти */
    private function pluck(Builder $query, string $column): array
    {
        return array_values(array_filter(
            array_map(strval(...), $query->whereNotNull($column)->pluck($column)->all()),
            fn (string $path) => $path !== '' && ! str_contains($path, '://') && ! str_starts_with($path, '/'),
        ));
    }

    private function codeKey(User $user): string
    {
        return 'account-delete-code:'.$user->id;
    }
}
