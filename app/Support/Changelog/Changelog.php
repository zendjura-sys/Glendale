<?php

namespace App\Support\Changelog;

/**
 * Єдина історія оновлень для сайту, застосунку Android і програми для ПК.
 *
 * Нове оновлення — запис угорі releases(): кілька головних змін карткою (з картинкою з public/images/news),
 * решта — коротким списком. `on` — де це працює; без `on` — скрізь. Застосунок і ПК отримують лише своє,
 * тож пункт про оплату карткою чи банку на сайті ніколи не позначаємо `android` (правила Google Play).
 *
 * @phpstan-type Card array{title: string, text: string, image: string|null, href: string|null, on: list<string>}
 * @phpstan-type Release array{id: string, date: string, title: string, cards: list<Card>, more: list<array{text: string, on: list<string>}>}
 */
class Changelog
{
    public const PLATFORMS = ['site', 'android', 'pc'];

    /** Позначка найновішого оновлення: з неї сайт знає, чи показувати крапку «є нове». */
    public static function latest(): string
    {
        return self::releases()[0]['id'];
    }

    /**
     * Історія мовою людини, від нового до старого. Для застосунку чи ПК — лише те, що там є.
     *
     * @return list<Release>
     */
    public static function entries(?string $platform = null): array
    {
        $entries = [];
        foreach ([...self::releases(), ...self::history()] as $release) {
            $here = fn (array $row): bool => $platform === null || in_array($platform, $row['on'], true);
            $cards = array_values(array_filter($release['cards'], $here));
            $more = array_values(array_filter($release['more'], $here));
            if ($cards === [] && $more === []) {
                continue;
            }
            $entries[] = [
                'id' => $release['id'],
                'date' => $release['date'],
                'title' => $release['title'] === '' ? '' : self::t($release['title']),
                'cards' => array_map(fn (array $c): array => [
                    ...$c,
                    'title' => self::t($c['title']),
                    'text' => self::t($c['text']),
                    'image' => $c['image'] === null ? null : '/images/news/'.$c['image'].'.webp',
                ], $cards),
                'more' => array_map(fn (array $m): array => [...$m, 'text' => self::t($m['text'])], $more),
            ];
        }

        return $entries;
    }

    private static function t(string $text): string
    {
        $line = __($text);

        return is_string($line) ? $line : $text;
    }

    /**
     * @param  list<string>  $on
     * @return Card
     */
    private static function card(string $title, string $text, ?string $image = null, ?string $href = null, array $on = self::PLATFORMS): array
    {
        return ['title' => $title, 'text' => $text, 'image' => $image, 'href' => $href, 'on' => $on];
    }

    /** @return list<Release> */
    private static function releases(): array
    {
        return [
            [
                'id' => '2026-12-25',
                'date' => '2026-12-25',
                'title' => 'Менше зайвого, більше свого',
                'cards' => [
                    self::card('Лобі знає, що вам цікаво', 'Угорі — ваша гра, друзі в мережі й те, що відкриваєте найчастіше. Порожні блоки не займають місця.', 'lobby', '/feed', ['site']),
                    self::card('Меню за темами', 'Розділи зібрано в групи з однаковими назвами на сайті, в Android і на ПК. Зручний порядок можна скласти самому.', 'menu'),
                    self::card('Налаштування з пошуком', 'Напишіть «сповіщення» чи «пароль» — і одразу потрапите на потрібний рядок.', 'settings', '/settings/profile', ['site']),
                    self::card('Панель лідера', 'Заявки, звіти, виплати й ті, хто давно не заходив, — для сім’ї, клану й спільноти на одному екрані.', 'leader', '/leader', ['site']),
                    self::card('Швидкий пошук команди', 'Оголошення паті тепер зі спільним часом і рангом, а покинуті зникають самі.', 'party', '/party', ['site', 'android']),
                    self::card('Чати поверх гри', 'Повідомлення видно, не згортаючи гру, а відповісти можна гарячою клавішею.', null, null, ['pc']),
                    self::card('Програма для ПК стала легшою', 'Вікна відкриваються швидше й займають менше пам’яті. З’явилися сторінки «Збережене», «Завдання» й «Запис».', 'pc', null, ['pc']),
                    self::card('Музика без пауз', 'Треки переходять один в одного без тиші, перемішування не повторюється, а почате на комп’ютері продовжується на телефоні.', null, '/music', ['site', 'android']),
                ],
                'more' => [
                    ['text' => 'Захист від двійників: якщо незнайомець схожий на вашого друга чи лідера, ви побачите попередження.', 'on' => ['site', 'android']],
                    ['text' => 'GameCon у меню «Поділитися» телефона: фото, відео чи посилання — у чат, допис або історію.', 'on' => ['android']],
                    ['text' => 'Віджети музики на головному екрані телефона: працюють і з закритим застосунком.', 'on' => ['android']],
                    ['text' => 'Відлік до події просто в шторці телефона, а сповіщення складаються в групи.', 'on' => ['android']],
                    ['text' => 'Жест «назад» веде сторінку за пальцем, а про нову версію застосунку підкаже головна.', 'on' => ['android']],
                    ['text' => 'Застосунок більше не падає, якщо вийти з екрана, поки він ще завантажується.', 'on' => ['android']],
                    ['text' => 'Панель лідера в застосунку заново: одразу видно, що чекає рішення, а капсула показує вибрану групу.', 'on' => ['android']],
                    ['text' => 'Меню треку в застосунку коротке: часті дії — плитками, решта — за «Ще».', 'on' => ['android']],
                    ['text' => 'Вибране в застосунку добре видно і в темній, і у світлій темі.', 'on' => ['android']],
                    ['text' => 'GameCon на годиннику намальовано заново під круглий екран: дзвінок і плеєр на весь циферблат, великі кнопки, нічого не ховається за краєм.', 'on' => ['android']],
                    ['text' => 'Меню на телефоні цілком на екрані: дії з піснею — шторкою знизу, усі розділи — без прокрутки.', 'on' => ['site', 'android']],
                    ['text' => 'Довідка заново: понад 60 нових статей, усі знімки в новому вигляді, а картинки є й у застосунку.', 'on' => ['site', 'android']],
                    ['text' => 'Скло в застосунку стало справжнім: крізь блоки видно кольори фону.', 'on' => ['android']],
                    ['text' => 'Святкові прикраси тепер за блоками й не закривають вміст.', 'on' => ['site', 'android']],
                    ['text' => '«Мій центр» у застосунку: що чекає на вас, події, завдання дня й нагорода — на одному екрані.', 'on' => ['android']],
                    ['text' => 'Команда сайту розбирає скарги й відповідає на звернення просто з телефона.', 'on' => ['android']],
                    ['text' => 'Каталог ботів, картка гравця та сторінки для розробників відкриваються й без входу.', 'on' => ['site']],
                    ['text' => 'Обговорення не «вантажаться» без кінця: якщо зник інтернет, є кнопка «Спробувати ще раз».', 'on' => ['site', 'pc']],
                    ['text' => 'Форми в застосунку не гублять набране: ні через помилку, ні від випадкового дотику.', 'on' => ['android']],
                    ['text' => 'Один лист замість десяти: сповіщення зібрано разом, однакові не повторюються.', 'on' => ['site', 'android']],
                    ['text' => 'Стріми не обриваються: якість підлаштовується під інтернет глядача, а в ефір можна повернутися.', 'on' => ['site', 'pc']],
                    ['text' => 'Захист від нальоту: спільнота може на час увімкнути заявки й тишу для новачків.', 'on' => ['site']],
                    ['text' => 'Незнайомі дорослі не бачать підлітків у пошуку й не можуть їм написати.', 'on' => ['site', 'android']],
                    ['text' => 'В Android — стікери й запрошення групи, союзники клану, нотатки про друзів, спільні альбоми й випуски подкастів.', 'on' => ['android']],
                    ['text' => '«Мої скарги» показують, що вирішили модератори.', 'on' => ['site']],
                    ['text' => 'Видалений акаунт можна повернути протягом 14 днів.', 'on' => ['site', 'android']],
                    ['text' => 'Вхід не зривається через збій пошти, а «Не можу увійти» веде до відновлення.', 'on' => ['site', 'android']],
                    ['text' => 'Великі файли завантажуються частинами й продовжуються після обриву зв’язку.', 'on' => ['site', 'android']],
                ],
            ],
        ];
    }

    /** @return list<Release> */
    private static function history(): array
    {
        /** @var array<string, array<string, list<string>>> $history */
        $history = require __DIR__.'/history.php';
        $out = [];
        foreach ($history as $date => $lists) {
            $more = [];
            foreach ($lists as $platform => $texts) {
                foreach ($texts as $text) {
                    $more[] = ['text' => $text, 'on' => [$platform]];
                }
            }
            $out[] = ['id' => $date, 'date' => $date, 'title' => '', 'cards' => [], 'more' => $more];
        }

        return $out;
    }
}
