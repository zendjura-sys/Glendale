<?php

namespace App\Services\Antispam;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Community;
use App\Models\CommunityMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\Message;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Photos\PhotoInsights;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Collection;
use Normalizer;

/**
 * Двійники: незнайомець із майже таким самим ніком, іменем чи аватаром, як у друга або лідера людини.
 *
 * Нічого не блокуємо й не позначаємо сам акаунт: попередження бачить лише та людина, чийого друга
 * нагадує незнайомець, — тож ніхто не дізнається про чужих друзів (і сам «двійник» теж).
 */
class Lookalikes
{
    /** Скільки бітів відбитка (із 64) можуть відрізнятися в однакових картинок. */
    private const AVATAR_DISTANCE = 4;

    /** Картинка, яку поставили стільки людей, — популярна заставка, а не чиєсь обличчя. */
    private const COMMON_AVATAR = 6;

    /** Скільки знайомих порівнювати за раз. */
    private const KNOWN_LIMIT = 1500;

    /** Після стількох власних повідомлень людина вже знає, з ким говорить. */
    private const GOT_ACQUAINTED = 20;

    /** Літери, які на око не відрізнити: усе зводимо до латиниці. «1», «i» і «l» — одна риска. */
    private const TWINS = [
        'а' => 'a', 'в' => 'b', 'с' => 'c', 'ԁ' => 'd', 'е' => 'e', 'є' => 'e', 'ё' => 'e', 'һ' => 'h', 'н' => 'h',
        'і' => 'l', 'ї' => 'l', 'ı' => 'l', 'ӏ' => 'l', 'i' => 'l', '1' => 'l', '|' => 'l', '!' => 'l',
        'ј' => 'j', 'к' => 'k', 'м' => 'm', 'о' => 'o', '0' => 'o', 'р' => 'p', 'ԛ' => 'q', 'ѕ' => 's', '5' => 's', '$' => 's',
        'т' => 't', 'у' => 'y', 'ў' => 'y', 'х' => 'x', 'ѵ' => 'v', 'ԝ' => 'w', 'ґ' => 'г', '3' => 'e', '4' => 'a', '@' => 'a',
        'α' => 'a', 'ο' => 'o', 'ρ' => 'p', 'ν' => 'v', 'τ' => 't', 'κ' => 'k', 'ι' => 'l',
    ];

    /** @var array<int, Collection<int, User>> знайомі глядача — раз на запит */
    private array $known = [];

    /** @var array<int, array<int, true>> лідери серед них */
    private array $leaders = [];

    /** @var array<string, bool> */
    private array $common = [];

    public function __construct(private readonly FriendshipService $friends, private readonly PhotoInsights $images) {}

    /**
     * На кого схожий незнайомець — лише для глядача $viewer; null — ні на кого.
     *
     * @return array{username: string, name: string, avatar_url: string|null, who: 'friend'|'leader', by: 'name'|'avatar'|'both'}|null
     */
    public function warning(User $viewer, User $stranger): ?array
    {
        // Підтверджена сторінка — справжня: адміністрація вже звірила, чия вона.
        if ($viewer->id === $stranger->id || $stranger->is_verified || ! app(Plugins::class)->on('lookalike_guard')) {
            return null;
        }
        $known = $this->known($viewer);
        if ($known->has($stranger->id)) {
            return null;
        }
        $best = null;
        foreach ($known as $person) {
            $name = self::alike($stranger->username, $person->username) || self::sameName($stranger->name, $person->name)
                || self::sameName($stranger->name, $person->username) || self::sameName($stranger->username, $person->name);
            $avatar = $this->sameAvatar($stranger, $person);
            if (! $name && ! $avatar) {
                continue;
            }
            $found = [
                'username' => $person->username,
                'name' => $person->name,
                'avatar_url' => $person->avatar_url,
                'who' => isset($this->leaders[$viewer->id][$person->id]) ? 'leader' : 'friend',
                'by' => $name && $avatar ? 'both' : ($name ? 'name' : 'avatar'),
            ];
            if ($found['by'] === 'both') {
                return $found;
            }
            $best ??= $found;
        }

        return $best;
    }

    /**
     * Те саме для особистої бесіди: доки людина не обмінялася з незнайомцем кількома повідомленнями.
     *
     * @return array{username: string, name: string, avatar_url: string|null, who: 'friend'|'leader', by: 'name'|'avatar'|'both'}|null
     */
    public function inChat(int $conversationId, User $viewer, User $stranger): ?array
    {
        $found = $this->warning($viewer, $stranger);
        if ($found === null) {
            return null;
        }
        $written = Message::query()->where('conversation_id', $conversationId)->where('user_id', $viewer->id)->count();

        return $written < self::GOT_ACQUAINTED ? $found : null;
    }

    /** Нік майже такий самий: літери-двійники, зайва крапка чи одна літера різниці. */
    public static function alike(string $a, string $b): bool
    {
        $x = self::skeleton($a);
        $y = self::skeleton($b);
        if (mb_strlen($x) < 4 || mb_strlen($y) < 4) {
            return false;
        }
        // player12 і player13 — просто сусідні номери, а не підробка.
        [$digitsA, $digitsB] = [self::digits($a), self::digits($b)];
        $numbered = $digitsA !== '' && $digitsB !== '' && $digitsA !== $digitsB && strlen($digitsA) === strlen($digitsB)
            && self::withoutDigits($a) === self::withoutDigits($b);
        if ($numbered) {
            return false;
        }
        if ($x === $y) {
            return true;
        }

        return min(mb_strlen($x), mb_strlen($y)) >= 7 && self::distance($x, $y) === 1;
    }

    /** Ім’я таке саме на око (тут без «однієї літери»: Марія й Марина — різні люди). */
    public static function sameName(string $a, string $b): bool
    {
        $x = self::skeleton($a);

        return mb_strlen($x) >= 5 && $x === self::skeleton($b);
    }

    /** «Кістяк» напису: що лишиться, якщо прибрати регістр, розділові знаки й підміну літер. */
    public static function skeleton(string $text): string
    {
        // Наголоси й інші позначки над літерами — теж маскування (é → e), як і «жирні» літери Юнікоду.
        $text = preg_replace('/\p{M}+/u', '', Normalizer::normalize($text, Normalizer::FORM_KD) ?: $text) ?? $text;
        $text = strtr(mb_strtolower($text), self::TWINS);

        // «rn» на око — «m», «vv» — «w».
        return strtr(preg_replace('/[^\p{L}\p{N}]+/u', '', $text) ?? '', ['rn' => 'm', 'vv' => 'w']);
    }

    /** Порахувати відбиток аватара людини (фонове завдання). */
    public function hash(int $userId): void
    {
        $path = User::query()->whereKey($userId)->value('avatar_path');
        if (! is_string($path) || $path === '') {
            return;
        }
        // Умова на шлях: поки рахували, людина могла поставити іншу картинку.
        User::query()->whereKey($userId)->where('avatar_path', $path)->toBase()->update(['avatar_hash' => $this->images->hash($path) ?? '-']);
    }

    /** Аватари, поставлені до появи відбитків: потроху, щоб не навантажувати сервер. */
    public function backfill(int $limit = 200): int
    {
        $ids = User::query()->whereNotNull('avatar_path')->whereNull('avatar_hash')->orderByDesc('last_seen_at')->limit($limit)->pluck('id');
        $ids->each(fn ($id) => $this->hash((int) $id));

        return $ids->count();
    }

    private function sameAvatar(User $a, User $b): bool
    {
        [$x, $y] = [(string) $a->avatar_hash, (string) $b->avatar_hash];
        if (! self::telling($x) || ! self::telling($y) || PhotoInsights::distance($x, $y) > self::AVATAR_DISTANCE) {
            return false;
        }

        return ! ($this->common[$x] ??= User::query()->where('avatar_hash', $x)->count() >= self::COMMON_AVATAR);
    }

    /** Чи є на картинці що порівнювати: однотонний фон дає майже порожній відбиток. */
    private static function telling(string $hash): bool
    {
        if (strlen($hash) !== 16 || ! ctype_xdigit($hash)) {
            return false;
        }
        $bits = PhotoInsights::distance($hash, str_repeat('0', 16));

        return $bits >= 8 && $bits <= 56;
    }

    /** @return Collection<int, User> */
    private function known(User $viewer): Collection
    {
        if (isset($this->known[$viewer->id])) {
            return $this->known[$viewer->id];
        }
        $leaders = collect()
            ->merge(Family::query()->whereIn('id', FamilyMember::query()->where('user_id', $viewer->id)->where('status', FamilyMember::STATUS_ACTIVE)->select('family_id'))->pluck('owner_id'))
            ->merge(Clan::query()->whereIn('id', ClanMember::query()->where('user_id', $viewer->id)->where('status', ClanMember::STATUS_ACTIVE)->select('clan_id'))->pluck('owner_id'))
            ->merge(Community::query()->whereIn('id', CommunityMember::query()->where('user_id', $viewer->id)->where('status', CommunityMember::STATUS_ACTIVE)->select('community_id'))->pluck('owner_id'))
            ->filter()->map(fn ($id) => (int) $id)->unique()->reject(fn (int $id) => $id === $viewer->id);
        $this->leaders[$viewer->id] = array_fill_keys($leaders->values()->all(), true);
        $ids = $leaders->merge($this->friends->friendIds($viewer))->unique()->take(self::KNOWN_LIMIT)->values()->all();

        return $this->known[$viewer->id] = User::query()->whereKey($ids)
            ->get(['id', 'username', 'name', 'avatar_path', 'avatar_hash'])->keyBy('id');
    }

    private static function digits(string $text): string
    {
        return preg_replace('/\D+/', '', $text) ?? '';
    }

    private static function withoutDigits(string $text): string
    {
        return preg_replace('/\d+/', '', mb_strtolower($text)) ?? '';
    }

    /** Відстань Левенштейна за літерами, а не байтами. */
    private static function distance(string $a, string $b): int
    {
        if (abs(mb_strlen($a) - mb_strlen($b)) > 1) {
            return 2;
        }
        $map = [];
        $pack = function (string $s) use (&$map): string {
            $out = '';
            foreach (mb_str_split($s) as $char) {
                $out .= chr($map[$char] ??= count($map) + 1);
            }

            return $out;
        };

        return levenshtein($pack($a), $pack($b));
    }
}
