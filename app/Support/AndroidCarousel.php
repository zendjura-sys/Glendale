<?php

namespace App\Support;

use App\Models\Article;
use App\Models\User;
use App\Support\Settings\SiteSettings;
use Illuminate\Support\Facades\Storage;

final class AndroidCarousel
{
    public const STORES = ['apk', 'google_play', 'app_gallery', 'galaxy_store', 'amazon', 'xiaomi'];

    public const CARDS = [
        'ready' => 'Пограємо?',
        'games' => 'Ігри',
        'families' => 'Сім’ї',
        'music' => 'Музика',
        'communities' => 'Спільноти',
        'tournaments' => 'Турніри',
        'events' => 'Події',
        'party' => 'Пошук паті',
        'servers' => 'Сервери',
        'clans' => 'Клани',
        'discussions' => 'Обговорення',
        'feed' => 'Головна',
        'messages' => 'Чати',
        'phone' => 'Телефон',
        'friends' => 'Друзі',
        'people' => 'Пошук людей',
        'photos' => 'Фото',
        'moments' => 'Моменти',
        'quests' => 'Завдання',
        'cards' => 'Картки',
        'saved' => 'Збережене',
        'articles' => 'Статті',
        'news' => 'Новини адміністрації',
        'posts' => 'Записи з постером',
        'today' => 'Зведення дня',
        'later' => 'Прочитати пізніше',
        'archive' => 'Архів записів',
        'drafts' => 'Чернетки',
        'starred' => 'Обрані повідомлення',
        'keyword-alerts' => 'Сповіщення за словами',
        'games/backlog' => 'Мій беклог',
        'games/news' => 'Новини моїх ігор',
        'pc' => 'Мої ігри на ПК',
        'memories' => 'Цього дня',
        'games/deals' => 'Знижки й роздачі',
        'tierlists' => 'Тір-листи',
        'duels' => 'Дуелі',
        'configs' => 'Конфіги й приціли',
        'game-nights' => 'Ігровий вечір',
        'games/awards' => 'Гра року',
        'games/trailers' => 'Трейлери',
        'games/trivia' => 'Вікторина дня',
        'journal' => 'Ігровий щоденник',
        'music/quiz' => 'Вгадай пісню',
        'map' => 'Карта гравців',
        'tools/nicknames' => 'Генератор ніків',
        'podcasts' => 'Подкасти',
        'ideas' => 'Дошка ідей',
        'invite' => 'Запросити друзів',
        'shows' => 'GameCast',
        'livecast' => 'LiveCast',
    ];

    /** @return list<string> */
    public static function selected(): array
    {
        $saved = app(SiteSettings::class)->get('android_carousel', ['ready', 'party', 'servers', 'clans']);

        return array_values(array_unique(array_intersect($saved, array_keys(self::CARDS))));
    }

    /**
     * @param  list<string>  $modules
     * @param  array<string, bool>  $plugins
     * @return list<string>
     */
    public static function visible(array $modules, array $plugins): array
    {
        return array_values(array_filter(self::selected(), static fn (string $key) => match ($key) {
            'ready' => in_array('games', $modules, true) && ($plugins['ready_to_play'] ?? false),
            'tournaments' => in_array('servers', $modules, true) && ($plugins['server_tournaments'] ?? false),
            'news' => in_array('articles', $modules, true),
            'posts' => in_array('feed', $modules, true),
            'cards' => in_array('quests', $modules, true),
            'starred' => in_array('messages', $modules, true),
            'saved', 'today', 'later', 'archive', 'drafts', 'keyword-alerts', 'invite', 'podcasts' => true,
            'games/deals' => ($plugins['game_deals'] ?? false) || ($plugins['game_giveaways'] ?? false),
            'games/backlog' => $plugins['game_backlog'] ?? false,
            'games/news' => $plugins['steam_patch_news'] ?? false,
            'pc' => $plugins['pc_library'] ?? false,
            'memories' => $plugins['memories'] ?? false,
            'tierlists' => $plugins['tier_lists'] ?? false,
            'duels' => $plugins['duels'] ?? false,
            'configs' => $plugins['game_configs'] ?? false,
            'game-nights' => $plugins['game_nights'] ?? false,
            'games/awards' => $plugins['game_awards'] ?? false,
            'games/trailers' => $plugins['game_trailers'] ?? false,
            'games/trivia' => $plugins['game_trivia'] ?? false,
            'journal' => $plugins['game_journal'] ?? false,
            'music/quiz' => $plugins['music_quiz'] ?? false,
            'map' => $plugins['players_map'] ?? false,
            'tools/nicknames' => $plugins['nick_generator'] ?? false,
            'ideas' => $plugins['ideas_board'] ?? false,
            'shows' => $plugins['live_shows'] ?? false,
            'livecast' => $plugins['livecast'] ?? false,
            default => in_array($key, $modules, true),
        }));
    }

    /**
     * @param  list<string>  $cards
     * @return array<string, array{title:string, slug:string, poster:?string}>
     */
    public static function articles(array $cards): array
    {
        $result = [];
        foreach (['news', 'articles'] as $key) {
            if (! in_array($key, $cards, true)) {
                continue;
            }
            $article = Article::query()->published()
                ->when($key === 'articles', fn ($q) => $q->whereNotNull('carousel_poster_path'))
                ->whereHas('user', fn ($q) => $q->whereNull('banned_at')->whereNull('frozen_at')
                    ->where('role', $key === 'news' ? '=' : '!=', User::ROLE_ADMIN))
                ->latest('published_at')->latest('id')->first();
            if ($article) {
                $result[$key] = [
                    'title' => $article->title,
                    'slug' => $article->slug,
                    'poster' => $article->carousel_poster_path ? Storage::disk('public')->url($article->carousel_poster_path) : null,
                ];
            }
        }

        return $result;
    }
}
