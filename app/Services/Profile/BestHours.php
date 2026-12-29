<?php

namespace App\Services\Profile;

use App\Models\Comment;
use App\Models\Like;
use App\Models\Post;
use App\Models\User;
use App\Support\UserTime;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;

/**
 * «Коли краще публікувати» (T122): три години доби, коли на записи людини реагують найчастіше.
 * Лише суми за 30 днів — хто й коли був у мережі, звідси не видно.
 */
class BestHours
{
    public const DAYS = 30;

    public const MIN_REACTIONS = 50;

    /**
     * @return array{hours: list<array{hour: string, at: string}>, enough: bool} години — за поясом автора, at — найближчий такий час
     */
    public function for(User $user): array
    {
        $zone = UserTime::zone($user);
        /** @var list<int> $hours */
        $hours = Cache::remember("best-hours:{$user->id}:{$zone}", now()->addHour(), fn (): array => $this->top($user, $zone));
        $now = CarbonImmutable::now($zone);

        return [
            'hours' => array_map(function (int $hour) use ($now): array {
                $at = $now->setTime($hour, 0);
                if ($at->lte($now)) {
                    $at = $at->addDay()->setTime($hour, 0);
                }

                return ['hour' => sprintf('%02d:00', $hour), 'at' => $at->utc()->toIso8601String()];
            }, $hours),
            'enough' => $hours !== [],
        ];
    }

    /** @return list<int> */
    private function top(User $user, string $zone): array
    {
        $since = now()->subDays(self::DAYS);
        $posts = Post::query()->where('author_id', $user->id)->select('id');
        $counts = [];
        $total = 0;
        foreach ([
            Like::query()->where('likeable_type', (new Post)->getMorphClass())->whereIn('likeable_id', $posts),
            Comment::query()->whereIn('post_id', $posts),
        ] as $query) {
            foreach ($query->where('user_id', '!=', $user->id)->where('created_at', '>=', $since)->toBase()->select('created_at')->cursor() as $row) {
                $hour = CarbonImmutable::parse((string) $row->created_at, 'UTC')->setTimezone($zone)->hour;
                $counts[$hour] = ($counts[$hour] ?? 0) + 1;
                $total++;
            }
        }
        if ($total < self::MIN_REACTIONS) {
            return [];
        }
        // Однаково — раніша година перша, щоб порядок не стрибав.
        uksort($counts, fn (int $a, int $b): int => [$counts[$b], $a] <=> [$counts[$a], $b]);

        return array_slice(array_keys($counts), 0, 3);
    }
}
