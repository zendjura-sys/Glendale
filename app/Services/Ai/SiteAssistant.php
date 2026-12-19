<?php

namespace App\Services\Ai;

use App\Models\PartyPost;
use App\Models\Post;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Search\QuickActions;
use App\Support\Help\HelpCatalog;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

/**
 * ШІ-помічник GameCon: «як зробити…» — за статтями довідки (HelpCatalog); «що нового в друзів?»,
 * «знайди паті в CS2 на вечір» — за живими даними (свіжі дописи друзів, відкриті паті).
 * Веде в потрібний розділ: дії (`actions`) — лише з розділів режиму людини (QuickActions).
 * Без ключа ШІ — повертає знайдені статті й дії.
 */
class SiteAssistant
{
    private const PER_HOUR = 30;

    public function __construct(
        private readonly AiClient $ai,
        private readonly HelpCatalog $help,
    ) {}

    /** Передаємо моделі лише запит, доступ до результатів перевіряє SiteSearch. */
    public function searchTerm(User $user, string $query): string
    {
        if (! app(Plugins::class)->on('ai_site_assistant')) {
            return $query;
        }
        $this->limit($user);
        try {
            $term = trim($this->ai->complete(
                'Виділи один короткий пошуковий запит для GameCon. Для навігації поверни назву розділу українською (наприклад, «де слухати пісні» → Музика). Для матеріалів поверни ключове слово чи назву з оригіналу. Лише текст, без лапок, посилань та пояснень.',
                [['role' => 'user', 'content' => $query]], 64, task: 'assistant',
            ));
        } catch (AiException) {
            return $query;
        }

        return preg_match('/^[\p{L}\p{N} .+&#’\'_-]{2,80}$/uD', $term) ? $term : $query;
    }

    /**
     * @param  list<array{role: 'user'|'assistant', content: string}>  $history
     * @return array{answer: string, sources: list<array{title: string, url: string}>, ai: bool, actions: list<array{label: string, href: string}>}
     *
     * @throws AiException
     */
    public function answer(?User $user, string $question, array $history = []): array
    {
        $question = Str::limit(trim($question), 500, '');
        $found = $this->search($question.' '.implode(' ', array_map(fn ($m) => $m['role'] === 'user' ? $m['content'] : '', array_slice($history, -2))));
        $sources = array_map(fn (array $a) => ['title' => $a['title'], 'url' => $a['url']], $found);
        // Гостям — лише пошук у довідці: ШІ коштує грошей, тож він для тих, хто увійшов.
        $ai = $user !== null && app(Plugins::class)->on('ai_site_assistant');

        // Дії режиму, що пасують до питання («паті», «сім’ю», «ефір»…) — кнопки під відповіддю.
        $actions = $user !== null ? $this->actionsFor($question) : [];

        if (! $ai) {
            return [
                'answer' => $found === [] && $actions === [] ? 'У довідці нічого не знайшлося — спробуйте інакше сформулювати питання або напишіть у підтримку.' : 'Ось що є на цю тему:',
                'sources' => $sources,
                'ai' => false,
                'actions' => $actions,
            ];
        }
        $this->limit($user);

        $context = implode("\n\n", array_map(
            fn (array $a) => "### {$a['title']} ({$a['url']})\n".Str::limit($a['text'], 2500),
            $found,
        ));
        $messages = [];
        foreach (array_slice($history, -6) as $turn) {
            $messages[] = ['role' => $turn['role'], 'content' => Str::limit($turn['content'], 1000, '')];
        }
        $live = $this->live($user);
        $allowed = implode("\n", array_map(fn (array $a) => "- [{$a['label']}]({$a['href']})", app(QuickActions::class)->for()));
        $messages[] = ['role' => 'user', 'content' => "Статті довідки:\n\n".($context !== '' ? $context : '(нічого не знайдено)')
            ."\n\nЗараз у GameCon (для цієї людини):\n".($live !== '' ? $live : '(нічого нового)')
            ."\n\nРозділи, куди можна вести:\n".$allowed
            ."\n\nПитання: ".$question];

        try {
            $answer = trim($this->ai->complete(
                'Ти — ШІ-помічник соцмережі для геймерів GameCon (сайт, застосунок і ПК). Відповідай українською, коротко. '
                .'«Як зробити…» — по кроках, лише за наданими статтями довідки. «Що нового в друзів», «знайди паті» — лише за блоком «Зараз у GameCon»; '
                .'якщо там нічого підхожого — так і скажи й запропонуй відповідний розділ. Якщо відповіді немає — чесно скажи й порадь «Підтримка» в меню. '
                .'Не вигадуй людей, паті, розділів і кнопок. Посилання — лише у вигляді [Назва](/шлях) з наданих статей і розділів. Без вступів і підсумків.',
                $messages,
                700,
                [],
                'assistant',
            ));
        } catch (AiException) {
            // ШІ недоступний — не лишаємо людину без відповіді: статті довідки на тему.
            return [
                'answer' => $found === [] ? 'Помічник зараз недоступний, і в довідці нічого не знайшлося — напишіть у підтримку.' : 'Помічник зараз недоступний. Ось що є в довідці на цю тему:',
                'sources' => $sources,
                'ai' => false,
                'actions' => $actions,
            ];
        }

        return ['answer' => $answer, 'sources' => $sources, 'ai' => true, 'actions' => $actions];
    }

    /**
     * Дії режиму, що збігаються зі словами питання.
     *
     * @return list<array{label: string, href: string}>
     */
    private function actionsFor(string $question): array
    {
        $terms = $this->stems($question);
        $out = [];
        foreach (app(QuickActions::class)->for() as $action) {
            $hay = mb_strtolower($action['label'].' '.$action['hint']);
            foreach ($terms as $term) {
                if (str_contains($hay, $term)) {
                    $out[] = ['label' => $action['label'], 'href' => $action['href']];
                    break;
                }
            }
        }

        return array_slice($out, 0, 3);
    }

    /** Живий контекст: свіжі дописи друзів і відкриті паті (лише розділи з режиму людини). */
    private function live(?User $user): string
    {
        if ($user === null) {
            return '';
        }
        $lines = [];
        $modules = app(ModuleManager::class);
        $friendIds = app(FriendshipService::class)->friendIds($user);
        if ($friendIds !== [] && $modules->enabled('feed')) {
            Post::query()->visibleTo($user, $friendIds)->with('author:id,name,username')->whereIn('author_id', $friendIds)
                ->where('wall_type', '!=', 'community')->where('created_at', '>=', now()->subDays(3))
                ->latest('id')->limit(8)->get()
                ->each(function (Post $post) use (&$lines): void {
                    $lines[] = '- Друг '.($post->author->name ?? '?').' ('.$post->created_at->diffForHumans().'): '.Str::limit((string) $post->body, 140).' — /posts/'.$post->id;
                });
        }
        if ($modules->enabled('party')) {
            PartyPost::query()->with('game:id,name')->whereNull('closed_at')->where('expires_at', '>', now())
                ->latest('id')->limit(8)->get()
                ->each(function (PartyPost $party) use (&$lines): void {
                    $when = $party->starts_at ? ' о '.$party->starts_at->timezone('Europe/Kyiv')->format('d.m H:i') : '';
                    $lines[] = '- Паті «'.$party->title.'»'.($party->game ? ' у '.$party->game->name : '').$when.', місць: '.$party->slots.' — /party/'.$party->id;
                });
        }

        return implode("\n", $lines);
    }

    /**
     * Найближчі статті за словами питання (основи слів, назва важить більше).
     *
     * @return list<array{title: string, url: string, text: string}>
     */
    public function search(string $query, int $limit = 4): array
    {
        $terms = $this->stems($query);
        if ($terms === []) {
            return [];
        }
        $scored = [];
        foreach ($this->help->categories() as $category) {
            foreach ($category['articles'] as $article) {
                $text = $this->text($article['blocks']);
                $title = mb_strtolower($article['title'].' '.$category['title']);
                $summary = mb_strtolower($article['summary']);
                $body = mb_strtolower($text);
                $score = 0;
                foreach ($terms as $term) {
                    $score += substr_count($title, $term) * 6 + substr_count($summary, $term) * 3 + min(5, substr_count($body, $term));
                }
                if ($score > 0) {
                    $scored[] = ['score' => $score, 'title' => $article['title'], 'url' => '/help/'.$category['slug'].'/'.$article['slug'], 'text' => $article['summary']."\n".$text];
                }
            }
        }
        usort($scored, fn ($a, $b) => $b['score'] <=> $a['score']);

        return array_map(fn (array $a) => ['title' => $a['title'], 'url' => $a['url'], 'text' => $a['text']], array_slice($scored, 0, $limit));
    }

    /**
     * Основи слів: нижній регістр, без коротких службових слів, перші 5 літер (грубий стемінг для укр./рос.).
     *
     * @return list<string>
     */
    private function stems(string $query): array
    {
        $words = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($query), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $stop = ['як', 'що', 'де', 'чи', 'або', 'для', 'мені', 'можна', 'треба', 'зробити', 'хочу', 'мене', 'мой', 'моя', 'как', 'где', 'это', 'сделать', 'how', 'the', 'what'];
        $out = [];
        foreach ($words as $word) {
            if (mb_strlen($word) < 3 || in_array($word, $stop, true)) {
                continue;
            }
            $out[] = mb_substr($word, 0, mb_strlen($word) > 6 ? 5 : max(3, mb_strlen($word) - 1));
        }

        return array_values(array_unique($out));
    }

    /** @param  list<array<string, mixed>>  $blocks */
    private function text(array $blocks): string
    {
        $lines = [];
        foreach ($blocks as $block) {
            if (isset($block['text'])) {
                $lines[] = (string) $block['text'];
            }
            foreach ($block['items'] ?? [] as $item) {
                $lines[] = '• '.$item;
            }
            foreach ($block['pins'] ?? [] as $pin) {
                $lines[] = '• '.$pin['text'];
            }
        }

        return implode("\n", $lines);
    }

    /** @throws AiException */
    private function limit(?User $user): void
    {
        $key = 'ai-help:'.($user->id ?? request()->ip());
        if (RateLimiter::tooManyAttempts($key, self::PER_HOUR)) {
            throw new AiException('Забагато питань помічнику. Спробуйте за '.ceil(RateLimiter::availableIn($key) / 60).' хв.');
        }
        RateLimiter::hit($key, 3600);
    }
}
