<?php

namespace App\Services\Events;

use App\Models\ClanLeagueMatch;
use App\Models\ClanMatch;
use App\Models\ClanMember;
use App\Models\ClanShift;
use App\Models\CommunityAma;
use App\Models\CommunityMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyShift;
use App\Models\FamilyShiftPartner;
use App\Models\GameNight;
use App\Models\GuildRaid;
use App\Models\MovieNight;
use App\Models\PartyPost;
use App\Models\PartyTraining;
use App\Models\Tournament;
use App\Models\User;
use App\Services\Party\Trainings;
use App\Support\Plugins\Plugins;
use Carbon\CarbonInterface;

/**
 * Плани людини з інших розділів для календаря: паті, ігрові вечори, тренування, кіновечори, турніри,
 * рейди, скріми, матчі ліги, зміни й AMA. Участь у них керується на своїх сторінках,
 * тому в календарі замість «Піду» — «Відкрити».
 */
class PersonalPlans
{
    /** Джерело → вкладка календаря. */
    public const KINDS = [
        'party' => 'party', 'night' => 'party', 'training' => 'party', 'movie' => 'cinema', 'tournament' => 'server',
        'raid' => 'clan', 'scrim' => 'clan', 'match' => 'clan', 'clanshift' => 'clan', 'shift' => 'family', 'ama' => 'community',
    ];

    public function __construct(private readonly Plugins $plugins, private readonly Trainings $trainings) {}

    /**
     * @param  list<string>  $kinds  вкладки, доступні людині
     * @return list<array<string, mixed>>
     */
    public function between(User $user, array $kinds, CarbonInterface $from, CarbonInterface $to): array
    {
        $items = [];
        foreach ([
            'party' => ['parties', 'nights', 'trainingDays'],
            'cinema' => ['movies'],
            'server' => ['tournaments'],
            'clan' => ['raids', 'scrims', 'matches', 'clanShifts'],
            'family' => ['shifts'],
            'community' => ['amas'],
        ] as $kind => $sources) {
            if (in_array($kind, $kinds, true)) {
                foreach ($sources as $source) {
                    array_push($items, ...match ($source) {
                        'parties' => $this->parties($user, $from, $to),
                        'nights' => $this->nights($user, $from, $to),
                        'trainingDays' => $this->trainingDays($user, $from, $to),
                        'movies' => $this->movies($user, $from, $to),
                        'tournaments' => $this->tournaments($user, $from, $to),
                        'raids' => $this->raids($user, $from, $to),
                        'scrims' => $this->scrims($user, $from, $to),
                        'matches' => $this->matches($user, $from, $to),
                        'clanShifts' => $this->clanShifts($user, $from, $to),
                        'shifts' => $this->shifts($user, $from, $to),
                        'amas' => $this->amas($user, $from, $to),
                    });
                }
            }
        }

        return $items;
    }

    /** @return list<array<string, mixed>> */
    private function parties(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        return $this->list(PartyPost::query()->with('game')->withCount(['members' => fn ($q) => $q->whereColumn('party_members.user_id', '!=', 'party_posts.user_id')])->whereNull('closed_at')->whereBetween('starts_at', [$from, $to])
            ->where(fn ($q) => $q->where('user_id', $user->id)->orWhereHas('members', fn ($m) => $m->where('user_id', $user->id)))->limit(50)->get()
            ->map(fn (PartyPost $p) => $this->item('party', $p->id, $p->title, 'Паті', $p->starts_at, $p->game->name ?? 'Паті', '/party/'.$p->id, 1 + (int) $p->getAttribute('members_count'))));
    }

    /** @return list<array<string, mixed>> */
    private function nights(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        if (! $this->plugins->on('game_nights')) {
            return [];
        }

        // Призначений вечір уже має своє паті — його й показуємо, а не двічі.
        return $this->list(GameNight::query()->with('game')->withCount(['members as going' => fn ($q) => $q->where('game_night_members.status', 'going')])
            ->where('status', 'set')->whereNull('party_post_id')->whereBetween('starts_at', [$from, $to])
            ->where(fn ($q) => $q->where('user_id', $user->id)->orWhereHas('members', fn ($m) => $m->whereKey($user->id)->where('game_night_members.status', '!=', 'declined')))->limit(50)->get()
            ->map(fn (GameNight $n) => $this->item('night', $n->id, $n->title, 'Ігровий вечір', $n->starts_at, $n->game->name ?? 'Ігровий вечір', '/game-nights/'.$n->id, 1 + (int) $n->getAttribute('going'))));
    }

    /** @return list<array<string, mixed>> */
    private function trainingDays(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        if (! $this->plugins->on('party_trainings')) {
            return [];
        }

        return $this->list(PartyTraining::query()->with('game')->withCount('members')->whereHas('members', fn ($q) => $q->whereKey($user->id))->limit(20)->get()
            ->map(fn (PartyTraining $t) => $this->item('training', $t->id, $t->title, 'Тренування', $this->trainings->nextStart($t), $t->game->name ?? 'Тренування', '/party/hub#trainings', (int) $t->getAttribute('members_count')))
            ->filter(fn (array $item) => $item['starts_at'] >= $from->toIso8601String() && $item['starts_at'] <= $to->toIso8601String()));
    }

    /** @return list<array<string, mixed>> */
    private function movies(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        if (! $this->plugins->on('movie_night')) {
            return [];
        }

        return $this->list(MovieNight::query()->withCount('guests')->where('status', MovieNight::VOTING)->whereBetween('starts_at', [$from, $to])
            ->whereHas('guests', fn ($q) => $q->whereKey($user->id))->limit(50)->get()
            ->map(fn (MovieNight $n) => $this->item('movie', $n->id, $n->title, 'Кіновечір', $n->starts_at, 'Кіно', '/cinema/nights?night='.$n->id, (int) $n->getAttribute('guests_count'))));
    }

    /** @return list<array<string, mixed>> */
    private function tournaments(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        if (! $this->plugins->on('server_tournaments')) {
            return [];
        }
        $families = FamilyMember::query()->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->pluck('family_id')->all();

        return $this->list(Tournament::query()->with('server')->withCount('entries')->whereIn('status', [Tournament::OPEN, Tournament::RUNNING])->whereBetween('starts_at', [$from, $to])
            ->where(fn ($q) => $q->where('user_id', $user->id)->orWhereHas('entries', fn ($e) => $e->where('user_id', $user->id)->orWhereIn('family_id', $families ?: [0])))->limit(50)->get()
            ->map(fn (Tournament $t) => $this->item('tournament', $t->id, $t->title, 'Турнір', $t->starts_at, $t->server->name, '/tournaments/'.$t->id, (int) $t->getAttribute('entries_count'), $t->ends_at)));
    }

    /** @return list<array<string, mixed>> */
    private function raids(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        if (! $this->plugins->on('guild_raids')) {
            return [];
        }

        return $this->list(GuildRaid::query()->with(['clan', 'signups'])->where('status', GuildRaid::OPEN)->whereBetween('starts_at', [$from, $to])
            ->whereIn('clan_id', $this->clans($user) ?: [0])->limit(50)->get()
            ->map(fn (GuildRaid $r) => [...$this->item('raid', $r->id, $r->title, 'Рейд', $r->starts_at, $r->clan->display_name, '/clans/'.$r->clan->slug.'?tab=raids', $r->signups->count()),
                'status' => $r->signups->contains('user_id', $user->id) ? 'going' : null]));
    }

    /** @return list<array<string, mixed>> */
    private function scrims(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        if (! $this->plugins->on('clan_scrims')) {
            return [];
        }
        $mine = $this->clans($user);

        return $this->list(ClanMatch::query()->with(['clan', 'opponent'])->where('status', ClanMatch::ACCEPTED)->whereBetween('starts_at', [$from, $to])
            ->where(fn ($q) => $q->whereIn('clan_id', $mine ?: [0])->orWhereIn('opponent_id', $mine ?: [0]))->limit(50)->get()
            ->map(function (ClanMatch $m) use ($mine) {
                $side = in_array($m->clan_id, $mine, true) ? $m->clan : $m->opponent;

                return $this->item('scrim', $m->id, "{$m->clan->tag} — {$m->opponent->tag}", 'Скрім', $m->starts_at, $side->display_name, '/clans/'.$side->slug.'?tab=scrims');
            }));
    }

    /** @return list<array<string, mixed>> */
    private function matches(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        if (! $this->plugins->on('clan_league')) {
            return [];
        }
        $mine = $this->clans($user);

        return $this->list(ClanLeagueMatch::query()->with(['home', 'away'])->where('status', ClanLeagueMatch::ACCEPTED)->whereBetween('scheduled_at', [$from, $to])
            ->where(fn ($q) => $q->whereIn('home_clan_id', $mine ?: [0])->orWhereIn('away_clan_id', $mine ?: [0]))->limit(50)->get()
            ->map(function (ClanLeagueMatch $m) use ($mine) {
                $side = in_array($m->home_clan_id, $mine, true) ? $m->home : $m->away;

                return $this->item('match', $m->id, "{$m->home->display_name} — {$m->away->display_name}", 'Матч ліги', $m->scheduled_at, $side->display_name, '/clans/'.$side->slug.'?tab=league');
            }));
    }

    /** @return list<array<string, mixed>> */
    private function clanShifts(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        $clans = ClanMember::query()->with('clan')->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->get()->pluck('clan')->filter()->keyBy('id');

        return $this->list(ClanShift::query()->where('user_id', $user->id)->whereIn('clan_id', $clans->keys()->all() ?: [0])->whereBetween('starts_at', [$from, $to])->limit(50)->get()
            ->map(fn (ClanShift $s) => ($clan = $clans->get($s->clan_id)) !== null && $clan->hasFeature('shifts')
                ? $this->item('clanshift', $s->id, $s->title, 'Зміна', $s->starts_at, $clan->display_name, '/clans/'.$clan->slug.'?tab=shifts', 1, $s->ends_at) : null)->filter());
    }

    /** @return list<array<string, mixed>> */
    private function shifts(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        $members = FamilyMember::query()->with('family')->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->get()->keyBy('family_id');
        $ids = $members->pluck('id')->all() ?: [0];

        return $this->list(FamilyShift::query()->with('partners')->whereIn('family_id', $members->keys()->all() ?: [0])->whereBetween('starts_at', [$from, $to])
            ->where(fn ($q) => $q->whereIn('member_id', $ids)->orWhereHas('partners', fn ($p) => $p->whereIn('member_id', $ids)->where('status', FamilyShiftPartner::APPROVED)))->limit(50)->get()
            ->map(function (FamilyShift $s) use ($members) {
                $family = $members->get($s->family_id)?->family;

                return $family instanceof Family && $family->sectionEnabled('shifts')
                    ? $this->item('shift', $s->id, $s->title, 'Зміна', $s->starts_at, "[{$family->tag}] {$family->name}", '/f/'.$family->slug.'/shifts', 1 + $s->partners->where('status', FamilyShiftPartner::APPROVED)->count(), $s->ends_at) : null;
            })->filter());
    }

    /** @return list<array<string, mixed>> */
    private function amas(User $user, CarbonInterface $from, CarbonInterface $to): array
    {
        $communities = CommunityMember::query()->with('community')->where('user_id', $user->id)->where('status', CommunityMember::STATUS_ACTIVE)->get()->pluck('community')->filter()->keyBy('id');

        return $this->list(CommunityAma::query()->where('status', '!=', CommunityAma::DONE)->whereIn('community_id', $communities->keys()->all() ?: [0])->whereBetween('starts_at', [$from, $to])->limit(50)->get()
            ->map(fn (CommunityAma $a) => ($c = $communities->get($a->community_id)) !== null
                ? [...$this->item('ama', $a->id, $a->title, 'AMA', $a->starts_at, $c->name, '/c/'.$c->slug.'?ama='.$a->id), 'status' => null] : null)->filter());
    }

    /** @return list<int> */
    private function clans(User $user): array
    {
        return array_values(ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->pluck('clan_id')->map(fn ($id) => (int) $id)->all());
    }

    /**
     * @param  iterable<int, array<string, mixed>>  $items
     * @return list<array<string, mixed>>
     */
    private function list(iterable $items): array
    {
        return array_values([...$items]);
    }

    /** @return array<string, mixed> */
    private function item(string $source, int $id, string $title, string $label, ?CarbonInterface $at, string $where, string $url, int $going = 0, ?CarbonInterface $ends = null): array
    {
        return [
            'key' => $source.':'.$id,
            'kind' => self::KINDS[$source],
            'id' => $id,
            'title' => $title,
            'type_label' => $label,
            'description' => null,
            'starts_at' => $at?->toIso8601String(),
            'where' => ['name' => $where, 'url' => $url],
            'status' => 'going',
            'going_count' => $going,
            'can_decline' => false,
            // Участь — на сторінці самого заходу.
            'rsvp_url' => null,
            'ics_url' => '/events/'.$source.'/'.$id.'.ics',
            'all_day' => false,
            'ends_at' => $ends?->toIso8601String(),
            'url' => null,
            'image' => null,
            'source' => null,
        ];
    }
}
