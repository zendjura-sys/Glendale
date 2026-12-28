<?php

namespace App\Services\Moderation;

use App\Models\Comment;
use App\Models\User;
use App\Services\Ai\AiAssistant;
use App\Services\Ai\AiClient;
use Illuminate\Support\Facades\Log;

/**
 * Автоприховування токсичних коментарів. Оцінка 0–100 з простих ознак: образи,
 * звернені до співрозмовника («ти …»), погрози, мат, крик капсом. Якщо підключено ШІ, коментарі
 * з «сірої зони» додатково перевіряє модель (після відповіді, без затримки для автора).
 * Прихований коментар бачать згорнутим; автор запису або модератор можуть його повернути.
 */
class ToxicComments
{
    /** Поріг приховування за режимом із налаштувань автомодерації. */
    public const THRESHOLDS = ['soft' => 70, 'strict' => 50];

    /**
     * Образи людини. Самі по собі — привід перепитати ШІ; ховаємо, коли ними назвали співрозмовника
     * («ти дебіл», «дебіл») — інакше під роздачу йдуть озеро Лох-Несс, «дебільний баг» і trash mob.
     */
    private const INSULTS = [
        'деб[иіi]л(?!ьн)', '[иі]д[иі]от(?!proof)', 'придур', 'дур(?:ень|ен|ак|ко|а|на|ний|ной|ная|ні|ные|ник)\b', 'туп(?:ий|ой|а|ая|иця|ица|оголов\w*|орил\w*)\b', 'кретин', 'даун(?:и|у|а|ы)?\b', 'урод(?:и|ы|е|а|ина)?\b',
        'в[иы]род(?:ок|к)', 'мраз[ьиоіи]?\b', 'чмо', 'лох(?:и|у|а|ы)?\b(?![- ]?нес)', 'лошар(?:а|и|о|ы)\b', 'нікчем', 'ничтож', 'скотин', 'тварюк', 'твар[ьюі]\b', 'гнид', 'покидьок', 'покидьк', 'падл', 'ублюд', 'сволот', 'сволоч',
        'чурк[аио]\b', 'хач(?:и|у)?\b', 'жид(?:и|у|яра|ы)?\b', 'підар', 'підор', 'пидор', 'пидар', 'п[иі]др[иі]л', 'мудак', 'мудил', 'гандон', 'гондон', 'шлюх', 'сука\b', 'сучка\b',
        'idiot(?!proof)', 'moron', 'retard', 'dumbass', 'asshole', 'bitch', 'cunt', 'faggot', 'nigg(?:er|a)',
    ];

    /** Образа лише разом зі звертанням: «ти дно», «you are trash». Окремо — звичайні слова. */
    private const DIRECT_ONLY = ['дно\b', 'коз[еёл]+\b', 'баран\b', 'свиня\b', 'свинья\b', 'сміття\b', 'мусор\b', 'лузер', 'trash\b', 'garbage\b', 'loser', 'stupid', 'dumb\b', 'pathetic', 'worthless'];

    /** Слова, що можуть стояти між «ти» й образою. «Не» сюди не входить: «ти не дурний» — не образа. */
    private const FILLERS = 'та|ж|же|ну|просто|реально|такий|такой|така|такая|справжній|повний|повна|полный|полная|якийсь|є|це|это|той|еще|ще|ще й|are|re|is|r|a|an|such|just|so|fucking|really|total';

    /** Побажання смерті: у грі так не говорять ні про ворогів, ні про себе. */
    private const HARM = [
        '(?:щоб|чтоб|шоб)\s+(?:ти|ты|ви|вы)\s+(?:здох|сдох|помер|вмер|сгнил|згнив|умер)', '[ву]б(?:ий|ей)\s+(?:себе|себя)', '(?:пов[іи]сься|повесься|вішайся|вешайся|вскройся)\b',
        'kys\b', 'kill\s+(?:yo)?ur\s?self', '(?:hope|go|and)\s+(?:you\s+)?die\b', '(?:я\s+)?(?:знаю|знайду|найду|вычислю|вирахую),?\s+де\s+ти\s+жив', '(?:я\s+)?(?:знаю|найду|вычислю),?\s+где\s+ты\s+жив',
        '(?:знайду|найду)\s(?:[\p{L}]+\s){0,3}(?:вб\'?ю|уб\'?ю|убью|зламаю|сломаю|закопаю|поріжу|порежу)',
    ];

    /** Те саме, що кажуть і в грі: «вб’ю тебе в наступному раунді», «вбийся об скелю». */
    private const MAYBE_HARM = ['[ву]б[\'’ь]?ю\s+(?:тебе|тебя|вас)', 'зар[іе][жз]у', 'здохн[иі]', 'сдохни', '[ву]б(?:ийся|ейся)', 'тобі кінець', 'тебе конец', 'знайду тебе', 'найду тебя'];

    private const GAME = '/(?<!\p{L})(?:раунд|матч|гр[іиау]\b|игр[еуы]\b|катк|катц|лоб[іби]|дуел|дуэл|бос[аусі]?\b|сервер|респавн|рейд|рейт|скел|скал|баш[тн]|турнір|турнир|наступн|следующ|steam|стім|нік\b|кс\b|доті|доте|round|match|game|lobby|respawn)/u';

    /** Життя, а не гра: пом’якшення не діє. */
    private const REAL = '/(?<!\p{L})(?:в реал[іе]|в житті|в жизни|irl|адрес|вдома|дома|школ|під\'їзд|подъезд)/u';

    /** Послати людину. */
    private const SEND_OFF = '/(?<!\p{L})(?:[ій]ди|іди|иди|п[іо]ш[оеё]в|пош[её]л|пішла|пошла|вали)\s+(?:(?:ти|ты|ви|вы)\s+)?(?:на\s?ху[йяі]|на\s?х\b|в\s+(?:жопу|дупу|сраку|пизду))|(?<!\p{L})пош[её]л\s+(?:ты|вон)\b|(?<!\p{L})(?:fu?ck|f)\s+(?:you|u)\b|(?<!\p{L})stfu\b/u';

    public function __construct(private readonly ContentFilter $filter) {}

    public function mode(): string
    {
        return $this->filter->config()['toxic'] ?? 'soft';
    }

    /**
     * Оцінка й причина. Приклади, на яких це звірено, — tests/Fixtures/moderation.php.
     *
     * @return array{score: int, reason: string}
     */
    public function score(string $text): array
    {
        $t = str_replace(['’', 'ʼ', '`'], "'", PlainWords::of($text));
        $has = fn (array $list): bool => preg_match('/(?<![\p{L}])(?:'.implode('|', $list).')/u', $t) === 1;
        $words = (int) preg_match_all('/\p{L}+/u', $t);
        if ($has(self::HARM)) {
            return ['score' => 95, 'reason' => 'Погрози або побажання шкоди'];
        }
        $score = 0;
        $reasons = [];
        if ($has(self::MAYBE_HARM)) {
            $game = preg_match(self::GAME, $t) === 1 && preg_match(self::REAL, $t) !== 1;
            // Одне слово «сдохни» у відповідь людині — побажання, у довгому реченні про гру — ні.
            $score = $game ? 30 : (preg_match('/(?<!\p{L})(?:ти|ты|тебе|тебя|вас)(?!\p{L})/u', $t) === 1 || $words <= 3 ? 90 : 45);
            $reasons[] = 'Погрози або побажання шкоди';
        }
        if (preg_match(self::SEND_OFF, $t) === 1) {
            $score = max($score, 75);
            $reasons[] = 'Образа співрозмовника';
        } elseif ($this->direct($t, $words)) {
            $score = max($score, 75) + 5;
            $reasons[] = 'Образа співрозмовника';
        } elseif ($has(self::INSULTS)) {
            $score = max($score, 35);
            $reasons[] = 'Образливі слова';
        }
        // Мат лаштунками («м*дак») теж мат, але сам по собі коментар не ховає.
        if ($this->filter->hasProfanity($text) || preg_match('/\p{L}[*#$]+\p{L}/u', $text) === 1) {
            $score += preg_match('/(?<!\p{L})(?:ти|ты|ви|вы|you|u)(?!\p{L})/u', $t) === 1 ? 30 : 15;
            $reasons[] = 'Мат';
        }
        $letters = preg_replace('/[^\p{L}]/u', '', $text) ?? '';
        $upper = preg_replace('/[^\p{Lu}]/u', '', $text) ?? '';
        if ($score > 0 && mb_strlen($letters) >= 12 && mb_strlen($upper) / max(1, mb_strlen($letters)) > 0.7) {
            $score += 10;
            $reasons[] = 'Крик капсом';
        }

        return ['score' => min(100, $score), 'reason' => implode(', ', array_unique($reasons))];
    }

    /** Образа звернена до людини: «ти (просто) дебіл», «дебіл ти», «you are trash» або весь коментар — сама образа. */
    private function direct(string $t, int $words): bool
    {
        $insult = '(?:'.implode('|', [...self::INSULTS, ...self::DIRECT_ONLY]).')\p{L}*';
        $you = '(?:ти|ты|ви|вы|you|u)';
        $gap = "(?:[\\s']+(?:".self::FILLERS.'))*[\s\']+';
        if (preg_match('/(?<!\p{L})'.$you.$gap.$insult.'(?!-|\s+(?:чи|или|або|or)\s)/u', $t) === 1) {
            return true;
        }
        // «дебіл ти», «тупий ти», але не «баг дебіл, ти бачив?»: між ними не має бути розділового знака.
        if (preg_match('/(?<!\p{L})'.$insult.'\s+'.$you.'(?=\s*(?:$|[.!?,)]))/u', $t) === 1) {
            return true;
        }

        return $words <= 2 && preg_match('/^\W*(?:(?:тварюк\p{L}*)\b)?(?:'.implode('|', self::INSULTS).')\p{L}*(?:\s+(?:всі|все|тупий|тупой|повний))?\W*$/u', $t) === 1;
    }

    /**
     * Оцінити новий коментар і приховати, якщо поріг перевищено.
     *
     * @param  string|null  $original  текст до зірочок: у «ти м****» образи вже не видно
     */
    public function check(Comment $comment, ?string $original = null): void
    {
        $mode = $this->mode();
        $body = trim($original ?? (string) $comment->body);
        if ($mode === 'off' || $body === '') {
            return;
        }
        $threshold = self::THRESHOLDS[$mode] ?? 70;
        ['score' => $score, 'reason' => $reason] = $this->score($body);
        $comment->forceFill(['toxicity' => $score]);
        if ($score >= $threshold) {
            $this->hide($comment, $reason);

            return;
        }
        $comment->save();
        // Сіра зона — перепитуємо ШІ, якщо він підключений (після відповіді, щоб не гальмувати).
        if ($score >= 25 && app(AiClient::class)->configured()) {
            $id = $comment->id;
            dispatch(function () use ($id, $threshold, $body) {
                $c = Comment::query()->find($id);
                if (! $c || $c->hidden_at || $c->restored_by) {
                    return;
                }
                $ai = app(AiAssistant::class)->toxicity($body);
                if ($ai !== null) {
                    $c->forceFill(['toxicity' => max((int) $c->toxicity, $ai['score'])])->save();
                    if ($ai['score'] >= $threshold) {
                        app(self::class)->hide($c, 'ШІ: '.$ai['reason']);
                    }
                }
            })->afterResponse();
        }
    }

    public function hide(Comment $comment, string $reason): void
    {
        $comment->forceFill(['hidden_at' => now(), 'hidden_reason' => mb_substr($reason !== '' ? $reason : 'Токсичність', 0, 160)])->save();
        Log::info('moderation: comment auto-hidden', ['comment' => $comment->id, 'user' => $comment->user_id, 'score' => $comment->toxicity, 'reason' => $reason]);
    }

    /** Повернути коментар (автор запису або персонал). Повторно автоматика його не ховає. */
    public function restore(Comment $comment, User $by): void
    {
        $comment->forceFill(['hidden_at' => null, 'restored_by' => $by->id])->save();
        Log::info('moderation: comment restored', ['comment' => $comment->id, 'by' => $by->id]);
    }

    /** Приховати вручну (автор запису або персонал). */
    public function hideManually(Comment $comment, User $by): void
    {
        $comment->forceFill(['hidden_at' => now(), 'hidden_reason' => 'Приховано вручну', 'restored_by' => null])->save();
        Log::info('moderation: comment hidden manually', ['comment' => $comment->id, 'by' => $by->id]);
    }
}
