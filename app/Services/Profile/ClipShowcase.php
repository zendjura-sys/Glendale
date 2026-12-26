<?php

namespace App\Services\Profile;

use App\Models\Moment;
use App\Models\User;
use App\Services\Moments\ClipLinks;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\DB;

/**
 * Вітрина улюблених кліпів: до 6 своїх «Моментів» (посилання, кліпи з ефірів, повтори з ПК) у власному порядку.
 * Чи відкрита сама сторінка, вирішує профіль; тут перевіряється приватність кожного кліпа.
 */
class ClipShowcase
{
    public const MAX = 6;

    /** Скільки останніх своїх кліпів пропонувати для вітрини. */
    private const CHOICES = 60;

    public function on(): bool
    {
        return app(ModuleManager::class)->enabled('moments') && app(Plugins::class)->on('clip_showcase');
    }

    /**
     * Закріплені кліпи, які може бачити глядач (гість бачить лише відкриті).
     *
     * @return list<array<string, mixed>>
     */
    public function visibleFor(User $owner, ?User $viewer, string $host): array
    {
        $ids = $this->ids($owner);
        if ($ids === []) {
            return [];
        }
        $moments = Moment::query()->with('game')->whereIn('id', $ids)->where('user_id', $owner->id)
            ->where('status', 'ready')->visibleTo($viewer)->get()->keyBy('id');

        return array_values(array_filter(array_map(
            fn (int $id) => ($m = $moments->get($id)) instanceof Moment ? $this->card($m, $host, $viewer?->id === $owner->id) : null,
            $ids,
        )));
    }

    /**
     * Дані для вибору: закріплене в порядку показу та останні готові кліпи людини.
     *
     * @return array{max: int, pinned: list<int>, clips: list<array<string, mixed>>}
     */
    public function editor(User $user, string $host): array
    {
        $pinned = $this->ids($user);
        $clips = Moment::query()->with('game')->where('user_id', $user->id)->where('status', 'ready')
            ->latest('id')->limit(self::CHOICES)->get();
        // Старий закріплений кліп лишається у виборі, навіть коли нових понад ліміт.
        $clips = $clips->merge(Moment::query()->with('game')->where('user_id', $user->id)->where('status', 'ready')
            ->whereIn('id', array_diff($pinned, $clips->pluck('id')->all()))->get());
        $ready = $clips->pluck('id')->all();

        return [
            'max' => self::MAX,
            'pinned' => array_values(array_filter($pinned, fn (int $id) => in_array($id, $ready, true))),
            'clips' => array_values($clips->map(fn (Moment $m) => $this->card($m, $host, true))->all()),
        ];
    }

    /**
     * Зберегти вітрину цілком: порядок у списку є порядком на сторінці.
     *
     * @param  list<int>  $ids
     */
    public function save(User $user, array $ids): void
    {
        $ids = array_values(array_unique(array_map('intval', $ids)));
        abort_if(count($ids) > self::MAX, 422, 'У вітрині поміщається до '.self::MAX.' кліпів.');
        $own = Moment::query()->where('user_id', $user->id)->where('status', 'ready')->whereIn('id', $ids)->count();
        abort_unless($own === count($ids), 422, 'Закріпити можна лише свої готові кліпи.');

        DB::transaction(function () use ($user, $ids) {
            DB::table('pinned_clips')->where('user_id', $user->id)->delete();
            DB::table('pinned_clips')->insertOrIgnore(array_map(fn (int $id, int $position) => [
                'user_id' => $user->id, 'moment_id' => $id, 'position' => $position, 'created_at' => now(), 'updated_at' => now(),
            ], $ids, array_keys($ids)));
        });
    }

    /** @return list<int> */
    private function ids(User $user): array
    {
        return array_values(array_map('intval', DB::table('pinned_clips')->where('user_id', $user->id)
            ->orderBy('position')->orderBy('id')->limit(self::MAX)->pluck('moment_id')->all()));
    }

    /** @return array<string, mixed> */
    private function card(Moment $m, string $host, bool $own): array
    {
        return [
            'id' => $m->id,
            'title' => $m->title,
            'provider' => $m->provider,
            'provider_label' => Moment::PROVIDERS[$m->provider] ?? $m->provider,
            'url' => $m->url,
            'player' => ClipLinks::player($m->embed_url, $host),
            'video' => $m->provider === 'upload' ? $m->url : null,
            'thumbnail' => $m->thumbnail,
            'duration' => $m->duration_ms ? (int) round($m->duration_ms / 1000) : null,
            'likes' => $m->likes_count,
            'game' => $m->game ? ['slug' => $m->game->slug, 'name' => $m->game->name] : null,
            // Хто бачить кліп, знає лише автор.
            'visibility' => $own ? $m->visibility : null,
        ];
    }
}
