<?php

namespace App\Services\Moderation;

use App\Models\Conversation;
use App\Models\FamilyMember;
use App\Models\FamilyPunishment;
use App\Models\Message;
use App\Models\SpamBlock;
use App\Models\User;
use App\Services\Antispam\IpBans;
use App\Services\Antispam\LinkFilter;
use App\Services\Antispam\PhishingGuard;
use App\Support\Settings\SiteSettings;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;

/**
 * Автомодерація: мат (маскуємо або не пропускаємо), спам і флуд у чатах, посилання від
 * щойно створених акаунтів, мут на сайті й мут у чаті сім’ї. Налаштування — Адмінка → Модерація.
 */
class ContentFilter
{
    public const DEFAULTS = [
        // mask — замінити зірочками, block — не пропускати, off — вимкнено.
        'profanity' => 'mask',
        'extra_words' => [],
        // Скільки повідомлень за хвилину можна надіслати в чати.
        'flood_limit' => 20,
        // Скільки однакових повідомлень поспіль за 2 хвилини.
        'repeat_limit' => 3,
        // Посилання від акаунтів, молодших за стільки годин, не пропускаємо (0 — вимкнено).
        'new_account_link_hours' => 24,
        // Токсичні коментарі: off — не чіпати, soft — ховати явні образи й погрози, strict — суворіше.
        'toxic' => 'soft',
    ];

    /**
     * Корені нецензурних слів (українська, російська, англійська). Шукаємо з початку слова,
     * щоб не чіпати звичайні слова на кшталт «сукня», «небо» чи «хлеб».
     */
    private const ROOTS = [
        'ху[йяеєюї]', 'хуё', '(?:на|по|ни|ні|от|до|за)ху[йяеєюїё]', '[оа]ху[еєї](?:[лнвтй]|\b)', 'пизд', 'пізд', 'бля(?:\b|д|ть|т\b)', '[еє]бл[ауоия]', '[еє]бан', '[еє]бат', '[еє]ба[лн]', 'ёб', 'їб', 'йоб',
        '(?:за|по|на|у|ви|вы|от|раз|роз|до|про|пере|при|под|під|об|съ|з)(?:ъ|\')?[еёї]б[аеиуолн]',
        'сука\b', 'суки\b', 'сучк(?!ор)', 'сучар', 'мудак', 'мудил', 'мудозвон', 'залуп', 'гандон', 'гондон',
        'пидор', 'пидар', 'підар', 'підор', 'педик(?!ю)', 'шлюх', 'шалав', 'курв(?!і)', 'дроч', 'манд[ауо]\b',
        'fuck', 'fck', 'motherfuck', 'shit', 'bitch', 'cunt', 'asshole', 'dickhead', 'whore', 'faggot', 'nigg(?:er|a)',
    ];

    public function __construct(private readonly SiteSettings $settings) {}

    /**
     * @return array{profanity: string, extra_words: list<string>, flood_limit: int, repeat_limit: int, new_account_link_hours: int, toxic: string}
     */
    public function config(): array
    {
        $stored = $this->settings->get('moderation');
        $stored = is_array($stored) ? $stored : [];
        $words = is_array($stored['extra_words'] ?? null) ? array_values(array_filter(array_map(fn ($w) => mb_strtolower(trim((string) $w)), $stored['extra_words']))) : [];

        return [
            'profanity' => in_array($stored['profanity'] ?? null, ['mask', 'block', 'off'], true) ? (string) $stored['profanity'] : self::DEFAULTS['profanity'],
            'extra_words' => $words,
            'flood_limit' => max(0, (int) ($stored['flood_limit'] ?? self::DEFAULTS['flood_limit'])),
            'repeat_limit' => max(0, (int) ($stored['repeat_limit'] ?? self::DEFAULTS['repeat_limit'])),
            'new_account_link_hours' => max(0, (int) ($stored['new_account_link_hours'] ?? self::DEFAULTS['new_account_link_hours'])),
            'toxic' => in_array($stored['toxic'] ?? null, ['off', 'soft', 'strict'], true) ? (string) $stored['toxic'] : self::DEFAULTS['toxic'],
        ];
    }

    /**
     * Текст запису, коментаря чи повідомлення: мат зірочками або помилка (режим «не пропускати»).
     */
    public function clean(?string $text): ?string
    {
        if ($text === null || $text === '') {
            return $text;
        }
        if (($phish = app(PhishingGuard::class)->suspicious($text)) !== null) {
            $this->deny('phishing', "Посилання {$phish['host']} схоже на підробку {$phish['brand']} (фішинг) — повідомлення не надіслано.", null, null, $phish['host']);
        }
        if (($host = app(LinkFilter::class)->forbidden($text)) !== null) {
            $this->deny('domain', "Посилання на {$host} заборонені на GameCon.", null, null, $host);
        }
        $mode = $this->config()['profanity'];
        if ($mode === 'off') {
            return $text;
        }
        $pattern = $this->pattern();
        if ($mode === 'block') {
            if ($this->hasProfanity($text)) {
                $this->deny('profanity', 'Без мату, будь ласка — повідомлення не надіслано.');
            }

            return $text;
        }

        // Шукаємо в тексті, де «cyка» латиницею вже звичайне слово; ховаємо те саме місце в справжньому.
        $plain = PlainWords::sameLength($text);
        if (! preg_match_all($pattern, $plain, $found, PREG_OFFSET_CAPTURE)) {
            return $text;
        }
        $out = '';
        $from = 0;
        foreach ($found[0] as [$word, $byte]) {
            $at = mb_strlen(substr($plain, 0, $byte));
            $out .= mb_substr($text, $from, $at - $from + 1).str_repeat('*', max(1, mb_strlen($word) - 1));
            $from = $at + mb_strlen($word);
        }

        return $out.mb_substr($text, $from);
    }

    public function hasProfanity(string $text): bool
    {
        return preg_match($this->pattern(), PlainWords::of($text)) === 1;
    }

    /**
     * Можна писати на сайті (записи, коментарі, повідомлення)?
     */
    public function ensureCanPost(User $user): void
    {
        if ($user->isMuted()) {
            $until = $user->muted_until?->setTimezone('Europe/Kyiv')->format('d.m H:i');
            throw ValidationException::withMessages(['body' => "Вас тимчасово заглушено до {$until}".($user->mute_reason ? ": {$user->mute_reason}" : '.')]);
        }
    }

    /**
     * Перевірки перед повідомленням у чаті: мут, мут у сім’ї, флуд, повтори, посилання від новачків.
     * Повертає текст після фільтра мату.
     */
    public function guardMessage(User $user, Conversation $conversation, ?string $body): ?string
    {
        $this->ensureCanPost($user);
        if ($conversation->family_id !== null) {
            $this->ensureNotFamilyMuted($user, $conversation->family_id);
        }
        $config = $this->config();

        if ($config['flood_limit'] > 0) {
            $key = "moderation.flood.{$user->id}.".intdiv(time(), 60);
            $count = (int) Cache::get($key, 0) + 1;
            Cache::put($key, $count, 120);
            if ($count > $config['flood_limit']) {
                $this->deny('flood', 'Забагато повідомлень за хвилину — зачекайте трохи.', $user, $conversation);
            }
        }

        if ($body !== null && $body !== '') {
            // «гг», «+», «ок» тричі поспіль — звичайна розмова.
            if ($config['repeat_limit'] > 0 && mb_strlen($body) > 3) {
                $same = Message::query()->where('user_id', $user->id)->where('created_at', '>=', now()->subMinutes(2))
                    ->where('body', $body)->count();
                if ($same >= $config['repeat_limit']) {
                    $this->deny('repeat', 'Однакові повідомлення поспіль схожі на спам.', $user, $conversation);
                }
            }
            if ($config['new_account_link_hours'] > 0 && $user->created_at !== null
                && $user->created_at->gt(now()->subHours($config['new_account_link_hours']))
                && preg_match('#(https?://|www\.|t\.me/|discord\.gg/)#iu', $this->withoutOwnLinks($body)) === 1) {
                $this->deny('new_link', "Посилання можна надсилати через {$config['new_account_link_hours']} год після реєстрації — це захист від спаму.", $user, $conversation);
            }
        }

        $this->guardGroupRules($user, $conversation, $body);

        return $this->clean($body);
    }

    /**
     * Правила конкретної групи (Messenger::setAutomod). Власника й адмінів не обмежують.
     */
    private function guardGroupRules(User $user, Conversation $conversation, ?string $body): void
    {
        $rules = $conversation->automod;
        if (! is_array($rules) || ! $conversation->isGroup() || $conversation->participantFor($user)?->canManage()) {
            return;
        }
        if (($rules['flood'] ?? false) === true) {
            $key = "moderation.group-flood.{$conversation->id}.{$user->id}";
            $count = (int) Cache::get($key, 0) + 1;
            Cache::put($key, $count, 10);
            if ($count > 5) {
                $this->deny('group_rule', 'У цій групі не можна більше 5 повідомлень за 10 секунд.', $user, $conversation);
            }
        }
        if ($body === null || $body === '') {
            return;
        }
        if (($rules['links'] ?? false) === true && preg_match('#(https?://|www\.|t\.me/|discord\.gg/)#iu', $this->withoutOwnLinks($body)) === 1) {
            $this->deny('group_rule', 'У цій групі посилання надсилають лише адміни.', $user, $conversation);
        }
        if (($rules['caps'] ?? false) === true) {
            $letters = (string) preg_replace('/[^\p{L}]/u', '', $body);
            $upper = (string) preg_replace('/[^\p{Lu}]/u', '', $letters);
            if (mb_strlen($letters) >= 10 && mb_strlen($upper) / mb_strlen($letters) >= 0.7) {
                $this->deny('group_rule', 'Будь ласка, без капсу — у цій групі так не можна.', $user, $conversation);
            }
        }
        $lower = PlainWords::of($body);
        foreach ((array) ($rules['words'] ?? []) as $word) {
            if (is_string($word) && $word !== '' && preg_match('/(?<![\p{L}\p{N}])'.preg_quote(PlainWords::of($word), '/').'/u', $lower) === 1) {
                $this->deny('group_rule', 'У повідомленні є слово, заборонене правилами групи.', $user, $conversation);
            }
        }
    }

    public function ensureNotFamilyMuted(User $user, int $familyId): void
    {
        $member = FamilyMember::query()->where('family_id', $familyId)->where('user_id', $user->id)->value('id');
        if ($member === null) {
            return;
        }
        $until = FamilyPunishment::query()->where('member_id', $member)->where('type', FamilyPunishment::TYPE_MUTE)
            ->whereNull('revoked_at')->where('expires_at', '>', now())->max('expires_at');
        if ($until !== null) {
            $at = CarbonImmutable::parse((string) $until)->setTimezone('Europe/Kyiv')->format('d.m H:i');
            throw ValidationException::withMessages(['body' => "Вас заглушено в чаті сім’ї до {$at}."]);
        }
    }

    /**
     * Зупинити повідомлення й записати спробу в журнал антиспаму (для статистики в адмінці).
     */
    public function deny(string $kind, string $message, ?User $user = null, ?Conversation $conversation = null, ?string $detail = null): never
    {
        $user ??= auth()->user();
        rescue(fn () => SpamBlock::query()->create([
            'kind' => $kind,
            'user_id' => $user instanceof User ? $user->id : null,
            'conversation_id' => $conversation?->id,
            'ip_hash' => app()->runningInConsole() ? null : IpBans::hash((string) request()->ip()),
            'detail' => $detail !== null ? mb_substr($detail, 0, 160) : null,
            'created_at' => now(),
        ]), report: false);

        throw ValidationException::withMessages(['body' => $message]);
    }

    /** Посилання на сам GameCon (запрошення, профілі) — не спам. */
    private function withoutOwnLinks(string $body): string
    {
        $host = (string) parse_url((string) config('app.url'), PHP_URL_HOST);

        return $host === '' ? $body : (string) preg_replace('#https?://(www\.)?'.preg_quote($host, '#').'\S*#iu', '', $body);
    }

    /**
     * Той самий шаблон для браузера (RegExp з прапорцями giu): \b у JS не бачить кирилицю.
     */
    public function clientPattern(): string
    {
        $pattern = $this->pattern();
        $body = substr($pattern, 1, (int) strrpos($pattern, '/') - 1);

        return str_replace(['\\b', '\\/'], ['(?![\\p{L}\\p{N}])', '/'], $body);
    }

    private function pattern(): string
    {
        $extra = array_map(fn (string $w) => preg_quote($w, '/'), $this->config()['extra_words']);
        $roots = [...self::ROOTS, ...$extra];

        // Слово, що починається з кореня: (?<!\p{L}) — початок слова, далі решта літер.
        return '/(?<![\p{L}\p{N}])(?:'.implode('|', $roots).')[\p{L}\p{N}\']*/iu';
    }
}
