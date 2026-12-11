<?php

namespace App\Services\Chat;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use App\Services\Ai\AiClient;
use App\Services\Ai\AiException;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

/**
 * ШІ-підказки відповіді: 2–3 короткі варіанти на останнє повідомлення співрозмовника.
 * Вимикається в налаштуваннях (pref `smart_replies`). Кеш — на останнє повідомлення.
 */
class SmartReplies
{
    public function __construct(
        private readonly AiClient $ai,
        private readonly Plugins $plugins,
    ) {}

    public function enabled(User $user): bool
    {
        return $this->plugins->on('smart_replies') && (bool) $user->pref('smart_replies', true) && $this->ai->configured();
    }

    /** @return list<string> */
    public function suggest(Conversation $conversation, User $user): array
    {
        if (! $this->enabled($user)) {
            return [];
        }
        $recent = $conversation->messages()->with('user:id,name,first_name')->whereNull('publish_at')->latest('id')->limit(8)->get()->reverse()->values();
        $last = $recent->last();
        // Підказуємо лише на чуже текстове повідомлення.
        if (! $last instanceof Message || $last->user_id === $user->id || $last->type !== Message::TYPE_TEXT || trim((string) $last->body) === '') {
            return [];
        }

        return Cache::remember('smart-replies:'.$last->id.':'.$user->id, now()->addHour(), function () use ($recent, $user) {
            $lines = $recent->filter(fn (Message $m) => $m->type === Message::TYPE_TEXT && $m->body !== null)
                ->map(fn (Message $m) => ($m->user_id === $user->id ? 'Я' : ($m->user->name ?? 'Друг')).': '.Str::limit((string) $m->body, 300))->implode("\n");
            try {
                $answer = $this->ai->complete(
                    'Ти підказуєш відповіді в месенджері геймерської соцмережі. Дай 3 короткі природні варіанти відповіді від імені «Я» '
                    .'(до 6 слів кожен, різні за змістом: згода, питання, жарт чи відмова). Мова — та сама, що в розмові. '
                    .'Відповідай лише JSON-масивом рядків.',
                    [['role' => 'user', 'content' => $lines]],
                    150,
                    task: 'replies',
                );
            } catch (AiException) {
                return [];
            }
            $json = json_decode((string) Str::of($answer)->after('[')->beforeLast(']')->prepend('[')->append(']'), true);

            return is_array($json) ? array_values(array_slice(array_filter(array_map(fn ($s) => is_string($s) ? Str::limit(trim($s), 60, '') : '', $json)), 0, 3)) : [];
        });
    }
}
