<?php

namespace App\Services\Chat;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\QuestClaim;
use App\Models\User;
use App\Services\Fun\DailyTrivia;
use App\Services\Messenger;
use App\Services\Quests\DailyQuests;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\DB;

/**
 * Міні-ігри в чатах: ігрова вікторина, «вгадай гру за картинкою», хрестики-нулики, бінго вечора.
 * Перемога дає XP сезону (до 5 перемог на день). Стан гри — у meta.game повідомлення.
 */
class ChatGames
{
    public const KINDS = ['trivia', 'guess', 'tictac', 'bingo'];

    public const WIN_XP = 10;

    public const DAILY_WINS = 5;

    private const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

    public function __construct(
        private readonly Messenger $messenger,
        private readonly Plugins $plugins,
        private readonly ChatBingo $bingo,
    ) {}

    /** @param  list<string>  $phrases  свої фрази для бінго */
    public function start(Conversation $conversation, User $user, string $kind, string $set = '', array $phrases = []): Message
    {
        $this->plugins->ensure('chat_games');
        $this->messenger->assertCanSend($conversation, $user);
        abort_unless(in_array($kind, self::KINDS, true), 422, 'Такої гри немає.');
        if ($kind === 'tictac') {
            return $this->messenger->sendGame($conversation, $user, 'Хрестики-нулики', [
                'kind' => 'tictac', 'board' => str_repeat('-', 9), 'x' => $user->id, 'x_name' => $user->name, 'o' => null, 'o_name' => null, 'turn' => 'x', 'winner' => null, 'by' => $user->id,
            ]);
        }
        if ($kind === 'bingo') {
            return $this->messenger->sendGame($conversation, $user, 'Бінго вечора', $this->bingo->start($user, $set, $phrases));
        }
        $q = app(DailyTrivia::class)->random($kind === 'guess' ? ['cover'] : ['year', 'genre', 'platform']);
        abort_if($q === null, 422, 'Поки що мало ігор у каталозі для вікторини.');

        return $this->messenger->sendGame($conversation, $user, $kind === 'guess' ? 'Вгадай гру' : 'Ігрова вікторина', [
            'kind' => $kind, 'question' => $q['question'], 'image' => $q['image'], 'options' => $q['options'], 'answer' => $q['answer'],
            'answers' => [], 'winner' => null, 'winner_name' => null, 'done' => false, 'by' => $user->id,
        ]);
    }

    /**
     * Хід: `option` — відповідь у вікторині, `cell` — клітинка 0–8 у хрестиках-нуликах чи номер фрази в бінго
     * (без неї — взяти картку).
     *
     * @return array{game: array<string, mixed>, won: bool, xp: int}
     */
    public function move(Message $message, User $user, ?int $option, ?int $cell): array
    {
        $this->plugins->ensure('chat_games');
        abort_unless($message->type === Message::TYPE_GAME && is_array($message->meta['game'] ?? null), 404);
        $this->messenger->assertCanSend($message->conversation, $user);

        return DB::transaction(function () use ($message, $user, $option, $cell) {
            $message = Message::query()->lockForUpdate()->findOrFail($message->id);
            /** @var array<string, mixed> $game */
            $game = $message->meta['game'];
            if ($game['kind'] === 'bingo') {
                return $this->bingoMove($message, $game, $user, $cell);
            }
            $won = $game['kind'] === 'tictac' ? $this->tictac($game, $user, $cell) : $this->answer($game, $user, $option);
            $this->messenger->updateGame($message, $game);
            $xp = $won ? $this->reward($user, $message) : 0;

            return ['game' => self::present($game), 'won' => $won, 'xp' => $xp];
        });
    }

    /**
     * Перемогти може й не той, хто ходив, тож XP — кожному переможцю, а в чат — окремий рядок:
     * картка гри за вечір могла піти далеко вгору.
     *
     * @param  array<string, mixed>  $game
     * @return array{game: array<string, mixed>, won: bool, xp: int}
     */
    private function bingoMove(Message $message, array $game, User $user, ?int $phrase): array
    {
        $ids = $this->bingo->move($game, $user, $phrase);
        $this->messenger->updateGame($message, $game);
        $xp = [];
        foreach (User::query()->whereIn('id', $ids)->get() as $winner) {
            $xp[$winner->id] = $this->reward($winner, $message);
        }
        if ($ids !== []) {
            $this->messenger->announce($message->conversation, 'Бінго! Переможці: '.implode(', ', array_column($game['winners'], 'name')).' 🏆');
        }

        return ['game' => self::present($game), 'won' => isset($xp[$user->id]), 'xp' => $xp[$user->id] ?? 0];
    }

    /** @param  array<string, mixed>  $game */
    private function answer(array &$game, User $user, ?int $option): bool
    {
        abort_if((bool) $game['done'], 422, 'Гру вже завершено.');
        abort_if($option === null || $option < 0 || $option >= count($game['options']), 422, 'Оберіть варіант.');
        foreach ($game['answers'] as $a) {
            abort_if($a['user_id'] === $user->id, 422, 'Ви вже відповіли.');
        }
        $right = $option === $game['answer'];
        $game['answers'][] = ['user_id' => $user->id, 'name' => $user->name, 'option' => $option, 'right' => $right];
        if ($right) {
            $game['winner'] = $user->id;
            $game['winner_name'] = $user->name;
        }
        // Перша правильна відповідь перемагає; три помилки — гру закрито й відповідь показано.
        $game['done'] = $right || count($game['answers']) >= 3;

        return $right;
    }

    /** @param  array<string, mixed>  $game */
    private function tictac(array &$game, User $user, ?int $cell): bool
    {
        abort_if($game['winner'] !== null, 422, 'Гру вже завершено.');
        abort_if($cell === null || $cell < 0 || $cell > 8 || $game['board'][$cell] !== '-', 422, 'Ця клітинка зайнята.');
        if ($game['o'] === null && $user->id !== $game['x']) {
            $game['o'] = $user->id;
            $game['o_name'] = $user->name;
        }
        $mark = $game['turn'];
        abort_unless($game[$mark] === $user->id, 422, 'Зараз хід суперника.');
        $board = $game['board'];
        $board[$cell] = $mark;
        $game['board'] = $board;
        foreach (self::LINES as [$a, $b, $c]) {
            if ($board[$a] === $mark && $board[$b] === $mark && $board[$c] === $mark) {
                $game['winner'] = $mark;
                $game['line'] = [$a, $b, $c];

                return $game['o'] !== null;
            }
        }
        if (! str_contains($board, '-')) {
            $game['winner'] = 'draw';

            return false;
        }
        $game['turn'] = $mark === 'x' ? 'o' : 'x';

        return false;
    }

    /** XP сезону за перемогу: одна на гру, до 5 на день. */
    private function reward(User $user, Message $message): int
    {
        $today = now()->toDateString();
        if (QuestClaim::query()->where('user_id', $user->id)->where('day', $today)->where('quest', 'like', 'chat_game:%')->count() >= self::DAILY_WINS) {
            return 0;
        }
        $claim = QuestClaim::query()->firstOrCreate(
            ['user_id' => $user->id, 'quest' => 'chat_game:'.$message->id, 'day' => $today],
            ['season' => app(DailyQuests::class)->season(), 'xp' => self::WIN_XP],
        );

        return $claim->wasRecentlyCreated ? self::WIN_XP : 0;
    }

    /**
     * Стан для клієнта: правильну відповідь вікторини видно лише після завершення.
     *
     * @param  array<string, mixed>  $game
     * @return array<string, mixed>
     */
    public static function present(array $game): array
    {
        if (($game['kind'] ?? '') === 'bingo') {
            return ChatBingo::present($game);
        }
        if (($game['kind'] ?? '') !== 'tictac' && ! ($game['done'] ?? false)) {
            unset($game['answer']);
        }

        return $game;
    }
}
