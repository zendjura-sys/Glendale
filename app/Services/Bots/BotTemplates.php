<?php

namespace App\Services\Bots;

use Illuminate\Support\Facades\File;
use RuntimeException;
use ZipArchive;

/**
 * Шаблони ботів.
 * - Конструктор: готові набори команд, автовідповідей, фільтра й привітання — у межах безкоштовних лімітів.
 * - Код: стартові проєкти (Node.js, Python, PHP) з resources/bot-templates — завантажуються як .zip.
 */
class BotTemplates
{
    public const CODE = [
        'node' => ['name' => 'Node.js', 'run' => 'npm run register && npm start', 'main' => 'src/commands.js',
            'description' => 'Бібліотека gamecon.js без залежностей, Node.js 22+. Шлюз реального часу без сервера або HTTP-режим. Підписи, команди /ping, /roll з кнопкою, /mute (тайм-аут), події з вебхука, Dockerfile і служба systemd.'],
        'python' => ['name' => 'Python', 'run' => 'pip install -r requirements.txt && python register.py && python app.py', 'main' => 'commands.py',
            'description' => 'Flask + PyNaCl. Ті самі команди й події, gunicorn для сервера, Dockerfile.'],
        'php' => ['name' => 'PHP', 'run' => 'php register.php && php -S 127.0.0.1:3000 -t public', 'main' => 'src/Commands.php',
            'description' => 'Без Composer: PHP 8.2+ з sodium і curl. Підходить для звичайного хостингу з nginx + php-fpm.'],
    ];

    /**
     * Стартові проєкти для сторінки документації: опис, файли й головний файл для перегляду.
     *
     * @return list<array{key: string, name: string, description: string, run: string, files: list<string>, main: string, code: string}>
     */
    public function code(): array
    {
        $out = [];
        foreach (self::CODE as $key => $meta) {
            $out[] = [
                'key' => $key,
                'name' => $meta['name'],
                'description' => $meta['description'],
                'run' => $meta['run'],
                'files' => $this->files($key),
                'main' => $meta['main'],
                'code' => (string) File::get($this->dir($key).'/'.$meta['main']),
            ];
        }

        return $out;
    }

    /** Архів стартового проєкту (тимчасовий файл; видаляється після відправки). */
    public function zip(string $key): string
    {
        abort_unless(array_key_exists($key, self::CODE), 404);
        $path = tempnam(sys_get_temp_dir(), 'gcbot');
        if ($path === false) {
            throw new RuntimeException('Не вдалося створити тимчасовий файл.');
        }
        $zip = new ZipArchive;
        $zip->open($path, ZipArchive::OVERWRITE);
        foreach ($this->files($key) as $file) {
            $zip->addFile($this->dir($key).'/'.$file, "gamecon-bot-{$key}/{$file}");
        }
        $zip->close();

        return $path;
    }

    /** @return list<string> */
    private function files(string $key): array
    {
        $dir = $this->dir($key);
        $files = array_map(fn ($f) => str_replace('\\', '/', $f->getRelativePathname()), File::allFiles($dir, hidden: true));
        $files = array_values(array_filter($files, fn (string $f) => ! str_contains($f, '__pycache__') && ! str_starts_with($f, 'node_modules/') && basename($f) !== '.env'));
        sort($files);

        return $files;
    }

    private function dir(string $key): string
    {
        return resource_path('bot-templates/'.$key);
    }

    /**
     * Готові боти для конструктора: усе вміщується в безкоштовні ліміти.
     *
     * @return list<array{key: string, name: string, description: string, permissions: list<string>, config: array<string, mixed>}>
     */
    public function builder(): array
    {
        $rules = ['content' => '', 'embed' => ['title' => 'Правила', 'description' => "1. Повага до всіх.\n2. Без реклами й шахрайства.\n3. Суперечки — в особисті.\n\nПорушення — тайм-аут або виключення.", 'color' => 0x6366F1], 'buttons' => []];

        return [
            [
                'key' => 'moderator',
                'name' => 'Модератор',
                'description' => 'Прибирає спам і шахрайські повідомлення, показує правила й вітає новачків.',
                'permissions' => ['Видаляти чужі повідомлення'],
                'config' => [
                    'commands' => [
                        ['name' => 'правила', 'description' => 'Правила групи', 'options' => [], 'reply' => $rules],
                        ['name' => 'скарга', 'description' => 'Як поскаржитися', 'options' => [], 'reply' => ['content' => 'Натисніть на повідомлення → «Поскаржитися». Адміністратори побачать скаргу.', 'ephemeral' => true, 'buttons' => []]],
                    ],
                    'keywords' => [],
                    'welcome' => ['content' => 'Привіт! Я стежу за порядком. Правила — команда /правила.', 'buttons' => []],
                    'filter' => ['words' => ['казино', 'скам', 'фарм голди', 'продам акаунт', 'халява', 'free robux', 'розіграш скінів', 'заробіток без вкладень'], 'action' => 'delete', 'minutes' => 5, 'notice' => true],
                ],
            ],
            [
                'key' => 'family',
                'name' => 'Сім’я чи клан',
                'description' => 'Оголошує збори з кнопкою «Іду», нагадує правила й відповідає на часті питання складу.',
                'permissions' => [],
                'config' => [
                    'commands' => [
                        ['name' => 'збір', 'description' => 'Оголосити збір', 'options' => [
                            ['name' => 'час', 'description' => 'Коли (наприклад, 20:00)', 'type' => 3, 'required' => true],
                            ['name' => 'місце', 'description' => 'Де збираємось', 'type' => 3, 'required' => false],
                        ], 'reply' => [
                            'content' => '',
                            'embed' => ['title' => 'Збір о {option:час}', 'description' => 'Місце: {option:місце}. Оголосив {user}.', 'color' => 0x22C55E],
                            'buttons' => [
                                ['label' => 'Іду', 'style' => 3, 'reply' => ['content' => '{user}, записали — чекаємо!', 'ephemeral' => true, 'buttons' => []]],
                                ['label' => 'Не можу', 'style' => 2, 'reply' => ['content' => 'Добре, {user}. Наступного разу!', 'ephemeral' => true, 'buttons' => []]],
                            ],
                        ]],
                        ['name' => 'правила', 'description' => 'Правила', 'options' => [], 'reply' => $rules],
                    ],
                    'keywords' => [
                        ['text' => 'коли збір', 'match' => 'contains', 'reply' => ['content' => 'Збори оголошують командою /збір — стежте за повідомленнями з кнопкою «Іду».', 'buttons' => []]],
                        ['text' => 'як вступити', 'match' => 'contains', 'reply' => ['content' => 'Подайте заявку на сторінці {server} — лідер розгляне її.', 'buttons' => []]],
                    ],
                    'welcome' => ['content' => 'Я бот {server}: оголошую збори (/збір) і нагадую правила (/правила).', 'buttons' => []],
                ],
            ],
            [
                'key' => 'games',
                'name' => 'Міні-ігри',
                'description' => 'Кубик, монетка й «магічна куля» — щоб розважити чат між катками.',
                'permissions' => [],
                'config' => [
                    'commands' => [
                        ['name' => 'кубик', 'description' => 'Кинути кубик', 'options' => [], 'reply' => ['content' => '🎲 {user} викидає {random:1-6}', 'buttons' => [
                            ['label' => 'Ще раз', 'style' => 1, 'update' => true, 'reply' => ['content' => '🎲 {user} викидає {random:1-6}', 'buttons' => []]],
                        ]]],
                        ['name' => 'монетка', 'description' => 'Підкинути монетку', 'options' => [], 'reply' => ['content' => '🪙 {pick:Орел|Решка}!', 'buttons' => []]],
                        ['name' => 'куля', 'description' => 'Спитати магічну кулю', 'options' => [
                            ['name' => 'питання', 'description' => 'Ваше питання', 'type' => 3, 'required' => true],
                        ], 'reply' => ['content' => '🔮 «{option:питання}» — {pick:Так|Ні|Скоріше так|Скоріше ні|Спитай пізніше|Без сумніву}', 'buttons' => []]],
                        ['name' => 'рандом', 'description' => 'Число від 1 до 100', 'options' => [], 'reply' => ['content' => '{user}: {random:1-100}', 'buttons' => []]],
                    ],
                    'keywords' => [],
                    'welcome' => ['content' => 'Пограємо? /кубик, /монетка, /куля, /рандом', 'buttons' => []],
                ],
            ],
            [
                'key' => 'faq',
                'name' => 'Довідка (FAQ)',
                'description' => 'Відповіді на часті питання кнопками — кожен бачить лише свою відповідь.',
                'permissions' => [],
                'config' => [
                    'commands' => [
                        ['name' => 'faq', 'description' => 'Часті питання', 'options' => [], 'reply' => [
                            'content' => '',
                            'embed' => ['title' => 'Часті питання', 'description' => 'Оберіть питання — відповідь побачите лише ви.', 'color' => 0x0EA5E9],
                            'buttons' => [
                                ['label' => 'Як вступити?', 'style' => 1, 'reply' => ['content' => 'Подайте заявку на сторінці групи й дочекайтеся рішення адміністраторів.', 'ephemeral' => true, 'buttons' => []]],
                                ['label' => 'Де правила?', 'style' => 2, 'reply' => ['content' => 'Правила закріплені в описі групи.', 'ephemeral' => true, 'buttons' => []]],
                                ['label' => 'Як зв’язатися з адміном?', 'style' => 2, 'reply' => ['content' => 'Напишіть адміністратору в особисті — список у складі групи.', 'ephemeral' => true, 'buttons' => []]],
                            ],
                        ]],
                    ],
                    'keywords' => [
                        ['text' => 'питання', 'match' => 'starts', 'reply' => ['content' => 'Спробуйте /faq — там відповіді на часті питання.', 'buttons' => []]],
                    ],
                    'welcome' => ['content' => 'Маєте питання? Команда /faq.', 'buttons' => []],
                ],
            ],
            [
                'key' => 'streamer',
                'name' => 'Стрімер',
                'description' => 'Посилання на трансляції й соцмережі, відповідь на «коли стрім».',
                'permissions' => [],
                'config' => [
                    'commands' => [
                        ['name' => 'стрім', 'description' => 'Де дивитися', 'options' => [], 'reply' => [
                            'content' => 'Заходьте на трансляцію! Замініть посилання на свої в конструкторі.',
                            'buttons' => [
                                ['label' => 'Twitch', 'url' => 'https://twitch.tv/'],
                                ['label' => 'YouTube', 'url' => 'https://youtube.com/'],
                            ],
                        ]],
                        ['name' => 'розклад', 'description' => 'Розклад стрімів', 'options' => [], 'reply' => [
                            'content' => '',
                            'embed' => ['title' => 'Розклад', 'description' => "Пн, Ср, Пт — 19:00\nСб — 15:00", 'color' => 0xA855F7],
                            'buttons' => [],
                        ]],
                    ],
                    'keywords' => [
                        ['text' => 'коли стрім', 'match' => 'contains', 'reply' => ['content' => 'Розклад — команда /розклад, посилання — /стрім.', 'buttons' => []]],
                    ],
                    'welcome' => ['content' => 'Привіт! Тут анонси стрімів: /стрім і /розклад.', 'buttons' => []],
                ],
            ],
        ];
    }
}
