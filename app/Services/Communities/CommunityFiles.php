<?php

namespace App\Services\Communities;

use App\Models\Community;
use App\Models\CommunityFile;
use App\Models\User;
use App\Services\CommunityService;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Хто бачить, додає й завантажує файли спільноти. Усі перевірки доступу — тут. */
class CommunityFiles
{
    public function __construct(
        private readonly CommunityService $communities,
        private readonly CommunityPermissions $permissions,
        private readonly Plugins $plugins,
    ) {}

    /** Керує розділом: власник, адміністратори, редактори й ролі з правом «Файли». */
    public function manages(Community $community, ?User $user): bool
    {
        return $this->permissions->has($community, $user, CommunityPermissions::FILES);
    }

    public function sees(Community $community, ?User $user): bool
    {
        if (! $this->plugins->on('community_files') || $user === null || ! $this->communities->canView($community, $user)) {
            return false;
        }
        if ($this->manages($community, $user)) {
            return true;
        }

        return $community->files_on
            && ! $this->blocked($community, $user)
            && ($community->files_view === CommunityFile::EVERYONE || (bool) $community->membershipFor($user)?->isActive());
    }

    public function uploads(Community $community, ?User $user): bool
    {
        if ($user === null || ! $this->sees($community, $user)) {
            return false;
        }

        return $this->manages($community, $user)
            || ($community->files_upload === CommunityFile::MEMBERS && (bool) $community->membershipFor($user)?->isActive());
    }

    public function downloads(CommunityFile $file, ?User $user): bool
    {
        $community = $file->community;

        return $community !== null && $this->sees($community, $user)
            && (! $file->is_closed || $this->manages($community, $user));
    }

    /** Змінює чи прибирає: керівник — будь-який файл, автор — свій, доки йому дозволено додавати. */
    public function edits(CommunityFile $file, ?User $user): bool
    {
        $community = $file->community;

        return $community !== null && $user !== null
            && ($this->manages($community, $user) || ($file->user_id === $user->id && $this->uploads($community, $user)));
    }

    public function blocked(Community $community, User $user): bool
    {
        return DB::table('community_file_blocks')->where('community_id', $community->id)->where('user_id', $user->id)->exists();
    }

    /** @return Builder<CommunityFile> файли, які ця людина бачить у списку */
    public function listFor(Community $community, User $user): Builder
    {
        return CommunityFile::query()->where('community_id', $community->id)
            ->when(! $this->manages($community, $user), fn (Builder $q) => $q->where(
                fn (Builder $w) => $w->where('is_closed', false)->orWhere('user_id', $user->id),
            ));
    }

    /**
     * Перевіряє файл і кладе в закриту теку.
     *
     * @return array{path: string, name: string, size: int}
     */
    public function store(Community $community, UploadedFile $upload, ?CommunityFile $instead = null): array
    {
        $size = (int) $upload->getSize();
        $used = (int) CommunityFile::query()->where('community_id', $community->id)->sum('size') - ($instead->size ?? 0);
        if ($used + $size > CommunityFile::COMMUNITY_MB * 1024 * 1024) {
            throw ValidationException::withMessages(['file' => 'У спільноті скінчилося місце для файлів. Приберіть старі.']);
        }
        $name = trim((string) preg_replace('/[\x00-\x1f\x7f\/\\\\:*?"<>|]+/u', ' ', $upload->getClientOriginalName()));
        $extension = strtolower($upload->getClientOriginalExtension());
        $path = $upload->storeAs('community-files/'.$community->id, Str::uuid().'.'.$extension, CommunityFile::DISK);
        if ($path === false) {
            throw ValidationException::withMessages(['file' => 'Не вдалося зберегти файл. Спробуйте ще раз.']);
        }

        return ['path' => $path, 'name' => mb_substr($name, -180), 'size' => $size];
    }
}
