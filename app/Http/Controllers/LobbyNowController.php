<?php

namespace App\Http\Controllers;

use App\Models\CommunityMember;
use App\Models\CommunityQuiz;
use App\Models\FamilyAsset;
use App\Models\FamilyMember;
use App\Models\FamilyPoll;
use App\Models\FamilyShift;
use App\Models\MessageAttachment;
use App\Models\User;
use App\Services\Achievements;
use App\Services\Clans\ClanFollows;
use App\Services\Clans\ClanLeague;
use App\Services\Clans\ClanLeaguePredictions;
use App\Services\Clans\ClanScrims;
use App\Services\Clans\GuildRaids;
use App\Services\Communities\CommunityForum;
use App\Services\Families\FamilyDaily;
use App\Services\Families\FamilyMaps;
use App\Services\Families\FamilyNewbies;
use App\Services\Families\FamilyRallies;
use App\Services\FriendshipService;
use App\Services\Messenger;
use App\Services\MessengerPresenter;
use App\Services\Party\PartyExtras;
use App\Services\Pc\PcLibrary;
use App\Services\Servers\ServerCommunity;
use App\Services\Servers\TournamentSpectator;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * «Зараз» у лобі: що відбувається в розділах людини просто зараз — зміни сім’ї (йдуть і найближчі),
 * обговорення з непрочитаним (з відповіддю прямо з лобі), свіжі досягнення друзів. Лише читання; розділ вимкнено — його немає.
 */
class LobbyNowController extends Controller
{
    public function __invoke(Request $request, ModuleManager $modules, MessengerPresenter $presenter, Messenger $messenger, FriendshipService $friends, Achievements $achievements): JsonResponse
    {
        $user = $request->user();

        // Застосунок просить лише свої блоки (?only=party) — решта розділів не рахується.
        $only = array_filter(explode(',', (string) $request->query('only', '')));
        $sections = [
            'shifts' => fn () => $modules->enabled('families') ? $this->shifts($user) : [],
            // Відкриті голосування сім’ї, де людина ще не голосувала.
            'polls' => fn () => $modules->enabled('families') ? $this->polls($user) : [],
            // Терміновий збір сім’ї: куди їхати й хто вже їде.
            'rallies' => fn () => $modules->enabled('families') && FamilyRallies::on() ? app(FamilyRallies::class)->nowFor($user) : [],
            // Мітка, яку хтось із сім’ї поставив на мапі за останню добу.
            'map_marks' => fn () => $modules->enabled('families') && app(Plugins::class)->on('family_map') ? app(FamilyMaps::class)->freshFor($user) : [],
            // Майно сім’ї, яке людина взяла й ще не повернула (лише підключені сервери).
            'assets' => fn () => $modules->enabled('families') ? $this->assets($user) : [],
            // Шлях новачка в сім’ї: XP до авторангу й наставник.
            'newbie' => fn () => $modules->enabled('families') ? $this->newbie($user) : null,
            'chats' => fn () => $modules->enabled('messages') ? $this->chats($user, $presenter, $messenger) : [],
            // Досягнення друзів за тиждень (нове з’являється після перерахунку бейджів).
            'achievements' => fn () => $modules->enabled('friends') ? $achievements->friendsFeed($friends->friendIds($user)) : [],
            // Живі вікторини в моїх спільнотах (№225).
            'quizzes' => fn () => $modules->enabled('communities') && app(Plugins::class)->on('community_quiz') ? $this->quizzes($user) : [],
            // Свіжі теми форумів у моїх спільнотах за добу.
            'forum_topics' => fn () => $modules->enabled('communities') && app(Plugins::class)->on('community_channels') && app(Plugins::class)->on('community_forums') ? app(CommunityForum::class)->nowFor($user) : [],
            // Ліга кланів: незіграні матчі моїх кланів (виклик, звіт, спір).
            'league' => fn () => $modules->enabled('clans') && app(Plugins::class)->on('clan_league') ? app(ClanLeague::class)->nowFor($user) : [],
            // Кіберкоманди, за якими стежу: найближчий матч і свіжий результат.
            'clan_follow' => fn () => $modules->enabled('clans') && app(Plugins::class)->on('clan_follow') ? app(ClanFollows::class)->nowFor($user) : [],
            // Скріми моїх кланів: сьогодні або чекають на мою відповідь.
            'scrims' => fn () => $modules->enabled('clans') && app(Plugins::class)->on('clan_scrims') ? app(ClanScrims::class)->nowFor($user) : [],
            // Завдання дня сім’ї, поки не всі виконані.
            'family_daily' => fn () => $modules->enabled('families') ? $this->familyDaily($user) : null,
            // Рейди моїх гільдій найближчі дві доби: вільні слоти й мій запис.
            'guild_raids' => fn () => $modules->enabled('clans') ? app(GuildRaids::class)->nowFor($user) : [],
            // Мій сервер: нові баги, петиції, правки хроніки; свіжа відповідь на мою петицію.
            'server_hub' => fn () => $modules->enabled('servers') ? app(ServerCommunity::class)->nowFor($user) : [],
            // Турніри, де я граю: матчі наживо з поточним рахунком.
            'tournament_live' => fn () => $modules->enabled('servers') && app(Plugins::class)->on('server_tournaments') && app(Plugins::class)->on('tournament_spectator') ? app(TournamentSpectator::class)->nowFor($user) : [],
            // Мої ігри з ПК, у які друзі грають просто зараз.
            'pc_library' => fn () => $modules->enabled('games') && app(Plugins::class)->on('pc_library') ? app(PcLibrary::class)->nowFor($user) : [],
            // Паті й гра з друзями: підбір «Хочу грати зараз», тренування сьогодні, виклик, у що грають друзі.
            'party' => fn () => $modules->enabled('party') ? app(PartyExtras::class)->nowFor($user) : null,
            // Прогноз на матч ліги чужих кланів: «хто переможе?» за XP.
            'predict' => fn () => $modules->enabled('clans') && app(Plugins::class)->on('clan_league') && app(Plugins::class)->on('league_predictions') ? app(ClanLeaguePredictions::class)->nowFor($user) : null,
        ];
        if ($only !== []) {
            $sections = array_intersect_key($sections, array_flip($only));
        }

        return response()->json(array_map(fn (\Closure $section) => $section(), $sections));
    }

    /**
     * Зміни сім’ї: ті, що йдуть, і ті, що почнуться за 12 годин.
     *
     * @return list<array<string, mixed>>
     */
    private function shifts(User $user): array
    {
        $membership = FamilyMember::query()->with('family')->where('user_id', $user->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)->first();
        if ($membership?->family === null) {
            return [];
        }
        $family = $membership->family;

        return array_values(FamilyShift::query()->with('member.user')
            ->where('family_id', $family->id)
            ->whereNull('completed_at')
            ->where('ends_at', '>', now())
            ->where('starts_at', '<', now()->addHours(12))
            ->orderBy('starts_at')->limit(3)->get()
            ->map(fn (FamilyShift $shift) => [
                'id' => $shift->id,
                'title' => $shift->title,
                'family' => $family->name,
                'live' => $shift->starts_at->isPast(),
                'starts_at' => $shift->starts_at->toIso8601String(),
                'ends_at' => $shift->ends_at->toIso8601String(),
                'foreman' => $shift->member?->user?->first_name,
                'mine' => $shift->member_id === $membership->id,
                // Бригадир шукає заміну, а підмінити ще ніхто не зголосився.
                'swap' => $shift->swap_requested_at !== null && $shift->swap_member_id === null
                    && $shift->member_id !== $membership->id && ! $shift->starts_at->isPast(),
                'progress' => $shift->progress,
                'goal' => $shift->goal['count'] ?? null,
                'href' => '/f/'.$family->slug.'/shifts',
            ])->all());
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function assets(User $user): array
    {
        $membership = FamilyMember::query()->with('family')->where('user_id', $user->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)->first();
        if ($membership?->family === null || ! $membership->family->assetsEnabled()) {
            return [];
        }
        $family = $membership->family;

        return array_values(FamilyAsset::query()->where('family_id', $family->id)->where('holder_member_id', $membership->id)
            ->latest('taken_at')->limit(3)->get()
            ->map(fn (FamilyAsset $asset) => [
                'id' => $asset->id,
                'name' => $asset->name,
                'kind' => $asset->kind,
                'family' => $family->name,
                'taken_at' => $asset->taken_at?->toIso8601String(),
                'href' => '/f/'.$family->slug.'/assets',
            ])->all());
    }

    /**
     * @return list<array{id: int, question: string, family: string, ends_at: string, voted: int, eligible: int, href: string}>
     */
    private function polls(User $user): array
    {
        $membership = FamilyMember::query()->with('family')->where('user_id', $user->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)->first();
        if ($membership?->family === null) {
            return [];
        }
        $family = $membership->family;

        return array_values(FamilyPoll::query()->where('family_id', $family->id)->whereNull('closed_at')
            ->where('ends_at', '>', now())->where('min_rank', '<=', $membership->rank)
            ->whereDoesntHave('votes', fn ($q) => $q->where('member_id', $membership->id))
            ->withCount('votes')->latest('id')->limit(2)->get()
            ->map(fn (FamilyPoll $poll) => [
                'id' => $poll->id,
                'question' => $poll->question,
                'family' => $family->name,
                'ends_at' => $poll->ends_at->toIso8601String(),
                'voted' => (int) $poll->votes_count,
                'eligible' => $family->activeMembers()->where('rank', '>=', $poll->min_rank)->count(),
                'href' => '/f/'.$family->slug.'/polls',
            ])->all());
    }

    /**
     * @return array<string, mixed>|null
     */
    private function newbie(User $user): ?array
    {
        $membership = FamilyMember::query()->with('family')->where('user_id', $user->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)->first();
        $progress = $membership?->family ? app(FamilyNewbies::class)->progress($membership->family, $membership) : null;

        return $progress === null ? null : [
            ...$progress,
            'family' => $membership->family->name,
            'href' => '/f/'.$membership->family->slug,
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function familyDaily(User $user): ?array
    {
        $membership = FamilyMember::query()->with('family')->where('user_id', $user->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)->first();
        $board = $membership?->family ? app(FamilyDaily::class)->board($membership->family, $membership) : null;

        return $board === null ? null : [...$board, 'family' => $membership->family->name, 'href' => '/f/'.$membership->family->slug];
    }

    /**
     * Вікторини, що йдуть зараз у спільнотах людини.
     *
     * @return list<array{id: int, title: string, community: string, index: int, total: int, href: string}>
     */
    private function quizzes(User $user): array
    {
        return array_values(CommunityQuiz::query()->with('community')
            ->whereIn('phase', CommunityQuiz::LIVE)
            ->whereIn('community_id', CommunityMember::query()->where('user_id', $user->id)->where('status', CommunityMember::STATUS_ACTIVE)->select('community_id'))
            ->whereHas('community')
            ->latest('phase_at')->limit(2)->get()
            ->map(fn (CommunityQuiz $quiz) => [
                'id' => $quiz->id,
                'title' => $quiz->title,
                'community' => $quiz->community->name,
                'index' => $quiz->current + 1,
                'total' => count($quiz->questions),
                'href' => '/c/'.$quiz->community->slug.'?quiz=1',
            ])->all());
    }

    /**
     * @return array{kind: string, url: string, duration: int|null, width: int|null, height: int|null}|null
     */
    private function media(?int $messageId): ?array
    {
        if ($messageId === null) {
            return null;
        }
        $attachment = MessageAttachment::query()->where('message_id', $messageId)
            ->whereIn('type', [MessageAttachment::TYPE_VOICE, MessageAttachment::TYPE_IMAGE])
            ->orderBy('position')->first();
        if ($attachment === null) {
            return null;
        }

        return [
            'kind' => $attachment->type,
            'url' => (string) $attachment->url,
            'duration' => $attachment->duration,
            'width' => $attachment->width,
            'height' => $attachment->height,
        ];
    }

    /**
     * Обговорення з непрочитаним — до трьох, з останнім повідомленням.
     *
     * @return list<array<string, mixed>>
     */
    private function chats(User $user, MessengerPresenter $presenter, Messenger $messenger): array
    {
        $out = [];
        foreach ($presenter->inbox($user, $messenger) as $chat) {
            if ((int) ($chat['unread'] ?? 0) < 1) {
                continue;
            }
            $out[] = [
                'id' => $chat['id'],
                'title' => $chat['title'],
                'avatar_url' => $chat['avatar_url'] ?? null,
                'unread' => (int) $chat['unread'],
                'preview' => $chat['last_message']['preview'] ?? null,
                'author' => $chat['last_message']['author'] ?? null,
                'href' => '/messages/'.$chat['id'],
                // Голосове — слухати з лобі; картинка — заливка блоку (з розмірами для пропорцій).
                'media' => $this->media(isset($chat['last_message']['id']) ? (int) $chat['last_message']['id'] : null),
            ];
            if (count($out) === 3) {
                break;
            }
        }

        return $out;
    }
}
