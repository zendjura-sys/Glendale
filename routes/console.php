<?php

use App\Jobs\RefreshCardCatalog;
use App\Models\AppLoginRequest;
use App\Models\SpamBlock;
use App\Services\Account\AccountDeletion;
use App\Services\Account\DataExporter;
use App\Services\Analytics\ActivityMetrics;
use App\Services\Analytics\FeatureUses;
use App\Services\Analytics\PageAnalytics;
use App\Services\Antispam\Lookalikes;
use App\Services\Auth\AccessRecoveries;
use App\Services\Billing\AuthorSubscriptions;
use App\Services\Billing\Subscriptions;
use App\Services\Broadcasts\LiveCastExtras;
use App\Services\Broadcasts\LiveCastService;
use App\Services\Chat\ChatExporter;
use App\Services\Cinema\MovieNights;
use App\Services\Cinema\PlayerHealth;
use App\Services\Cinema\Waiting;
use App\Services\Communities\EventTickets;
use App\Services\Edge\EdgeNode;
use App\Services\Events\LiveEvents;
use App\Services\Feed\PostArchive;
use App\Services\HallOfFame;
use App\Services\Leadership\Absences;
use App\Services\Leadership\Deputies;
use App\Services\Leadership\Leadership;
use App\Services\ParentalControl;
use App\Services\Party\Evening;
use App\Services\Profile\UserRoles;
use App\Services\Quality\AppErrors;
use App\Services\Quality\AppStarts;
use App\Services\Quality\PageVitals;
use App\Services\Support\SupportDesk;
use App\Services\System\AdminAlerts;
use App\Services\System\ErrorJournal;
use App\Services\System\SiteHealth;
use App\Services\System\SiteUpdate;
use App\Services\System\SiteWatch;
use App\Services\Uploads\ResumableUploads;
use App\Services\Voice\VoiceGuests;
use App\Support\Mail\ActivityMailer;
use App\Support\Plugins\Plugins;
use App\Support\RecentSearches;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::call(fn () => app(PlayerHealth::class)->run())->name('cinema:player-health')->hourlyAt(25)->withoutOverlapping(55)->onOneServer();
Schedule::command('cinema:sync')->everyFifteenMinutes()->withoutOverlapping(60)->runInBackground();

// Легкі копії картинок (AVIF): старі — порціями, зайві після видалень — геть.
Schedule::command('images:thumbs')->hourlyAt(35)->withoutOverlapping(60)->runInBackground();
// Колірні плями старих фото — поволі, після легких копій.
Schedule::command('images:tints')->hourlyAt(50)->withoutOverlapping(60)->runInBackground();
Schedule::command('servers:sync')->everyTenMinutes()->withoutOverlapping(30)->runInBackground();
Schedule::command('servers:sync --discover --icons')->dailyAt('05:30')->timezone('Europe/Kyiv')->withoutOverlapping(60)->runInBackground();
Schedule::command('site-events:calendar')->dailyAt('00:20')->timezone('Europe/Kyiv')->withoutOverlapping(30);

// Доступ через підтримку: минули 72 години — надсилаємо посилання на новий пароль.
Schedule::call(fn () => app(Lookalikes::class)->backfill())->name('avatars:hash')->everyTenMinutes()->withoutOverlapping(10)->onOneServer();
Schedule::call(fn () => app(AccessRecoveries::class)->release())->name('access-recoveries')->hourly()->withoutOverlapping(10);
// Вітання тим, у кого скінчилася відпустка, — зранку, а не опівночі.
Schedule::call(fn () => app(Absences::class)->sweep())->name('absences-return')->dailyAt('09:05')->timezone('Europe/Kyiv')->withoutOverlapping(30);
Schedule::call(fn () => app(Deputies::class)->sweep())->name('deputies-end')->everyFifteenMinutes()->withoutOverlapping(10);
Schedule::command('families:tick')->everyFifteenMinutes()->withoutOverlapping(30);
Schedule::command('bots:tick')->everyMinute()->withoutOverlapping(5);
Schedule::command('party:tick')->everyFiveMinutes()->withoutOverlapping(10);
// Донати Donatik / Donatello через API для живих LiveCast (на додачу до вебхуків).
Schedule::command('livecast:poll-donations')->everyMinute()->withoutOverlapping(5);
// Ведучий зник і не повернувся за 5 хвилин — ефір завершується сам.
Schedule::call(fn () => app(LiveCastService::class)->endAbandoned())->name('livecast:abandoned')->everyMinute()->withoutOverlapping(5);
// Розклад LiveCast: автоанонс у стрічці й друзям за годину до ефіру.
Schedule::call(fn () => app(LiveCastExtras::class)->announceDue())->name('livecast:announce')->everyFiveMinutes()->withoutOverlapping(5);
Schedule::command('families:tick --digest')->weeklyOn(0, '23:59')->timezone('Europe/Kyiv')->withoutOverlapping(30);
// Особиста зведення рахунку в банку сім’ї — у неділю ввечері, поки тиждень ще не закінчився.
Schedule::command('families:bank-digest')->weeklyOn(0, '20:00')->timezone('Europe/Kyiv')->withoutOverlapping(60);
Schedule::command('site:weekly')->weeklyOn(1, '09:00')->timezone('Europe/Kyiv')->withoutOverlapping(60);
// «Кліп тижня» — після опівночі понеділка, коли тиждень закрито.
Schedule::command('moments:guard')->hourlyAt(20)->withoutOverlapping(30);
Schedule::command('moments:clip-of-week')->weeklyOn(1, '10:10')->timezone('Europe/Kyiv')->withoutOverlapping(30);

Schedule::command('calls:expire')->everyMinute()->withoutOverlapping(5);
// «Слухати разом»: кімнати без слухачів 10 хвилин завершуються.
Schedule::command('listen:sweep')->everyMinute()->withoutOverlapping(5);
// Автопости ботів у групах і каналах (розклад за Києвом).
Schedule::command('chat:autopost')->everyMinute()->withoutOverlapping(5);
Schedule::command('tournaments:tick')->everyFiveMinutes()->withoutOverlapping(10);
Schedule::command('faceit:results')->everyFiveMinutes()->withoutOverlapping(10);
Schedule::command('clans:follow-reminders')->everyFiveMinutes()->withoutOverlapping(10);
// Скріми кланів: нагадування за годину й автопідтвердження рахунку.
Schedule::command('clans:scrims')->everyFiveMinutes()->withoutOverlapping(10);
// Зал слави: десятка сімей місяця — знімок в останній вечір, поки рейтинг ще рахується за цей місяць.
Schedule::call(fn () => app(HallOfFame::class)->snapshot())->name('hall-of-fame:snapshot')->timezone('Europe/Kyiv')->lastDayOfMonth('23:50')->withoutOverlapping(10);
Schedule::command('guilds:raid-reminders')->everyFiveMinutes()->withoutOverlapping(10);
// Роздачі ігор (GamerPower) — щогодини; знижки на бажане (CheapShark) — кожні 6 год.
Schedule::command('communities:weekly-digest')->weeklyOn(1, '10:05')->timezone('Europe/Kyiv')->withoutOverlapping(60);
Schedule::command('games:giveaways')->hourlyAt(17)->withoutOverlapping(30)->runInBackground();
Schedule::command('games:steam-news')->cron('25 * * * *')->withoutOverlapping(50)->runInBackground();
Schedule::command('appeals:sla')->cron('40 * * * *')->withoutOverlapping(10);
// Мапа тривог: зведення, цілі й сповіщення про тривогу та відбій.
Schedule::command('alerts:sync')->everyMinute()->withoutOverlapping(5)->runInBackground();
// Тривога й відбій — кожні 10 с, щоб пуш приходив одразу (а не через хвилину й більше).
Schedule::command('alerts:watch')->everyTenSeconds()->withoutOverlapping(1);
Schedule::command('games:release-alerts')->dailyAt('10:10')->timezone('Europe/Kyiv')->withoutOverlapping(30);
Schedule::call(fn () => app(Plugins::class)->on('game_nights') ? app(Evening::class)->remind() : 0)->name('games:nights-remind')->everyMinute()->withoutOverlapping(5);
Schedule::call(fn () => app(Plugins::class)->on('movie_night') ? app(MovieNights::class)->tick() : 0)->name('cinema:movie-nights')->everyMinute()->withoutOverlapping(5);
Schedule::call(fn () => app(Plugins::class)->on('waiting_list') ? app(Waiting::class)->releases() : 0)->name('cinema:waiting-releases')->dailyAt('10:15')->timezone('Europe/Kyiv')->withoutOverlapping(30);
Schedule::command('games:wishlist-alerts')->cron('40 */6 * * *')->withoutOverlapping(120)->runInBackground();
// Зведення дня для адміністраторів: сторінка /admin/digest і сповіщення.
Schedule::command('admin:digest')->dailyAt('08:41')->timezone('Europe/Kyiv')->withoutOverlapping(30)->runInBackground();
Schedule::command('digest:morning')->dailyAt('09:00')->timezone('Europe/Kyiv')->withoutOverlapping(60)->runInBackground();
// Щотижневий дайджест: найкраще в друзів, нові серії, роздачі.
Schedule::command('digest:weekly')->weeklyOn(0, '17:47')->timezone('Europe/Kyiv')->withoutOverlapping(60)->runInBackground();

// Білінг: донати Donatello → поповнення; автопродовження GameCon+ з рахунку.
Schedule::command('billing:tick')->hourly()->withoutOverlapping(30);
// Нагадування про підписки: перед списанням, перед кінцем і коли строк минув (по одному на подію).
// Непрочитане — одним листом «Поки вас не було» замість листа на кожне сповіщення.
Schedule::call(fn () => app(ActivityMailer::class)->run())->name('mail:activity')->everyTenMinutes()->withoutOverlapping(20);
Schedule::call(fn () => app(Subscriptions::class)->remind())->name('billing:remind')->dailyAt('11:20')->timezone('Europe/Kyiv')->withoutOverlapping(60);
Schedule::command('posts:publish')->everyMinute()->withoutOverlapping(5);
Schedule::command('messages:tick')->everyMinute()->withoutOverlapping(5);
// Живе сповіщення в застосунку: відлік до події, на яку людина йде (на телефон — лише коли щось змінилося).
Schedule::call(fn () => app(LiveEvents::class)->tick())->name('events:live')->everyMinute()->withoutOverlapping(5);
Schedule::command('events:remind')->everyFiveMinutes()->withoutOverlapping(10);
Schedule::command('plus:deliver-gifts')->everyFifteenMinutes()->withoutOverlapping(10);
// Події й виходи ігор з IGDB — щогодини.
Schedule::command('events:sync --games')->hourlyAt(25)->withoutOverlapping(30);
// «Граю в…»: бот Discord слухає до 55 хв і перезапускається; Steam опитуємо що дві хвилини.
Schedule::command('discord:presence')->everyMinute()->withoutOverlapping(60)->runInBackground();
Schedule::command('steam:presence')->everyTwoMinutes()->withoutOverlapping(5);
// Нові рядки інтерфейсу після оновлень — докладаємо переклади щоночі.
Schedule::command('i18n:translate')->dailyAt('03:20')->timezone('Europe/Kyiv')->withoutOverlapping(120)->runInBackground();
// База «IP → країна» для блокування країн — щотижня.
Schedule::command('geoip:update')->weeklyOn(3, '04:10')->timezone('Europe/Kyiv')->withoutOverlapping(60)->runInBackground();
// Акаунти, у яких минуло 14 днів на роздуми.
Schedule::call(fn () => app(AccountDeletion::class)->purgeDue())->name('accounts:purge')->hourlyAt(35)->withoutOverlapping(60);
Schedule::call(fn () => app(ResumableUploads::class)->prune())->name('uploads:prune')->hourlyAt(50)->withoutOverlapping(30);
Schedule::command('trash:expire')->dailyAt('04:33')->timezone('Europe/Kyiv')->withoutOverlapping(60)->runInBackground();
Schedule::command('stories:prune')->hourly()->withoutOverlapping(30);
// Запити «Увійти через застосунок» старші за 30 днів (до того — для аудиту).
Schedule::command('model:prune', ['--model' => [AppLoginRequest::class, SpamBlock::class]])->dailyAt('04:20')->timezone('Europe/Kyiv')->withoutOverlapping(30);
// Рідкість бейджів («є у 2% людей»).
Schedule::job(new RefreshCardCatalog)->hourlyAt(43);
Schedule::command('cards:autopilot')->everyThirtyMinutes()->withoutOverlapping(30)->runInBackground();
Schedule::command('levels:sync')->hourlyAt(23)->withoutOverlapping(30)->runInBackground();
Schedule::command('achievements:rarity')->dailyAt('05:10')->timezone('Europe/Kyiv')->withoutOverlapping(60)->runInBackground();
// Описи, обкладинки й жанри зі Steam (по 100 ігор на годину), дублі — раз на добу після оновлення каталогу.
Schedule::command('games:tidy --fill-only')->hourlyAt(38)->withoutOverlapping(50)->runInBackground();
Schedule::command('games:tidy')->dailyAt('06:20')->timezone('Europe/Kyiv')->withoutOverlapping(60)->runInBackground();
Schedule::command('games:sync')->dailyAt('04:40')->timezone('Europe/Kyiv')->withoutOverlapping(120)->runInBackground();

// «Зараз у стрімі»: Twitch пакетами, YouTube по черзі.
Schedule::command('streams:check')->everyThreeMinutes()->withoutOverlapping(10)->runInBackground();
// Платні підписки на авторів: продовження з рахунку за добу до кінця строку.
// Квитки на зустрічі: через добу після події GC отримує організатор.
Schedule::call(fn () => app(EventTickets::class)->settleDue())->name('community-tickets:settle')->hourlyAt(25)->withoutOverlapping();
Schedule::call(fn () => app(AuthorSubscriptions::class)->renewDue())->name('author-subscriptions:renew')->dailyAt('06:10')->withoutOverlapping();
// Підтримка: звернення без відповіді людини тиждень після нашої — закриваються.
// Зміна лідера: строки пропозицій і заміна зниклого лідера.
Schedule::call(fn () => app(Leadership::class)->tick())->name('leadership:tick')->hourlyAt(37)->withoutOverlapping();
Schedule::call(fn () => app(SupportDesk::class)->autoClose())->name('support:auto-close')->dailyAt('05:20')->withoutOverlapping();

// Щоденна резервна копія бази (зберігаються останні 14; стан — Адмінка → Система).
Schedule::command('gc:backup')->dailyAt('04:10')->timezone('Europe/Kyiv')->withoutOverlapping(120)->runInBackground();

// Ролі-плашки за рівнем, досягненнями й підтримкою — раз на ніч (GameCon+ і стаж перевіряються одразу).
Schedule::call(fn () => app(UserRoles::class)->sync())->name('user-roles:sync')->dailyAt('04:40')->timezone('Europe/Kyiv')->withoutOverlapping(60);

// Заміри швидкості старші за 30 днів не потрібні.
Schedule::call(fn () => app(FeatureUses::class)->prune())->name('feature-uses:prune')->dailyAt('05:40')->withoutOverlapping();
Schedule::call(fn () => app(PageVitals::class)->prune())->name('vitals:prune')->dailyAt('05:35')->withoutOverlapping();
Schedule::call(fn () => app(AppStarts::class)->prune())->name('app-starts:prune')->dailyAt('05:37')->withoutOverlapping();
Schedule::call(fn () => app(AppErrors::class)->prune())->name('app-errors:prune')->dailyAt('05:40')->withoutOverlapping();
// Помилки, які перестали траплятися, закриваються самі; повернуться — відкриються знову.
Schedule::call(function () {
    app(AppErrors::class)->closeStale();
    app(ErrorJournal::class)->closeStale();
})->name('errors:close-stale')->dailyAt('05:43')->withoutOverlapping();

// Нічна перевірка битих посилань і картинок — лише звіт, нічого не видаляє.
Schedule::command('gc:check-links')->dailyAt('03:25')->timezone('Europe/Kyiv')->withoutOverlapping(60)->runInBackground();

// Прострочені архіви «Мої дані» (копії) — геть з диска.
Schedule::call(fn () => app(ChatExporter::class)->prune())->name('chat-exports:prune')->hourlyAt(25)->withoutOverlapping();
Schedule::call(fn () => app(DataExporter::class)->prune())->name('data-exports:prune')->dailyAt('05:50')->withoutOverlapping();

// Відвідини розділів старші за 120 днів не потрібні (DAU-дні лишаються для утримання).
Schedule::call(fn () => app(ActivityMetrics::class)->prune())->name('metrics:prune')->dailyAt('05:05')->withoutOverlapping();

// Лічильники запитів пошуку старші за 30 днів не потрібні.
Schedule::call(fn () => RecentSearches::prune())->name('search-queries:prune')->dailyAt('05:12')->withoutOverlapping();

// Алерти адміністраторам у Telegram: черга, пуші, тривоги, скарги.
Schedule::call(fn () => app(SiteHealth::class)->collect())->name('site-health:collect')->everyFiveMinutes()->withoutOverlapping();
// Попередження власнику до біди (диск, копія бази, черга, сертифікат) і звістка, що сайт оновлено.
Schedule::call(fn () => app(SiteWatch::class)->run())->name('site-watch')->hourlyAt(17)->withoutOverlapping();
// Без return: false («ще не час») Laravel вважає збоєм завдання й щохвилини пише помилку в журнал.
Schedule::call(function (): void {
    app(SiteUpdate::class)->runPlanned();
})->name('site-update:planned')->everyMinute()->withoutOverlapping(5);
Schedule::call(fn () => app(SiteUpdate::class)->announce())->name('site-update:announce')->everyMinute()->withoutOverlapping(5);
Schedule::call(fn () => app(AdminAlerts::class)->health())->name('admin-alerts:health')->everyTenMinutes()->withoutOverlapping();

// Фавікони рушіїв для каталогу плагінів: бракує — щодня, усі — щотижня.
Schedule::command('developers:cms-icons')->name('developers:cms-icons')->dailyAt('04:47')->withoutOverlapping();
Schedule::command('developers:cms-icons --force')->name('developers:cms-icons:refresh')->weeklyOn(0, '04:53')->withoutOverlapping();

// Edge-вузол: щохвилини перевіряємо, чи живий; два збої поспіль — сайт тимчасово віддає голос і файли сам.
Schedule::call(fn () => app(EdgeNode::class)->probe())->name('edge:probe')->everyMinute()->withoutOverlapping(5);

// Після деплою (optimize:clear стирає позначку «вузол лежить»): перевірити вузол одразу, без двох хвилин
// на збірці з мертвого вузла. Дві спроби — як у щохвилинній перевірці.
Artisan::command('edge:check', function (EdgeNode $edge) {
    $state = $edge->probe();
    if ($state === 'fail') {
        sleep(2);
        $state = $edge->probe();
    }
    $this->line($state === 'fail' ? '⚠ Edge-вузол не відповідає — збірка й фото йдуть з основного сервера' : "Edge-вузол: {$state}");
})->purpose('Перевірити edge-вузол зараз');

// Автоархів старих записів (за налаштуванням автора): нічого не видаляє, лише ховає в архів.
Schedule::call(fn () => app(PostArchive::class)->run())->name('posts:auto-archive')->dailyAt('04:10')->timezone('Europe/Kyiv')->withoutOverlapping(30);

// Аналітика сторінок (№288): хеші відвідувачів живуть 3 дні, денні підсумки — рік.
Schedule::call(fn () => app(PageAnalytics::class)->prune())->name('pages:prune-analytics')->dailyAt('04:27')->timezone('Europe/Kyiv')->withoutOverlapping(30);

// Група «Повернення»: зведення ввечері, «Що пропустили», «Цього дня», «Мій тиждень» щонеділі, капсули часу.
Schedule::command('notify:recaps digest')->dailyAt('19:07')->timezone('Europe/Kyiv')->withoutOverlapping(30)->runInBackground();
Schedule::command('notify:recaps missed')->dailyAt('12:13')->timezone('Europe/Kyiv')->withoutOverlapping(30)->runInBackground();
Schedule::command('notify:recaps memories')->dailyAt('10:23')->timezone('Europe/Kyiv')->withoutOverlapping(30)->runInBackground();
Schedule::command('notify:recaps week')->weeklyOn(0, '18:11')->timezone('Europe/Kyiv')->withoutOverlapping(60)->runInBackground();
Schedule::call(fn () => app(ParentalControl::class)->sendWeeklyReports())->name('parental-weekly')->weeklyOn(0, '19:07')->timezone('Europe/Kyiv')->withoutOverlapping(60);
Schedule::command('notify:recaps capsules')->everyFiveMinutes()->withoutOverlapping(10);
Schedule::command('voice:tick streaks')->dailyAt('20:17')->timezone('Europe/Kyiv')->withoutOverlapping(30)->runInBackground();
Schedule::call(fn () => app(VoiceGuests::class)->sweep())->name('voice:guests')->everyMinute()->withoutOverlapping(5);
Schedule::command('voice:tick purge')->hourlyAt(23)->withoutOverlapping(10);
