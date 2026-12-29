<?php

namespace App\Http\Controllers\Families;

use App\Models\Conversation;
use App\Models\Family;
use App\Models\FamilyAuditLog;
use App\Models\FamilyEvent;
use App\Models\FamilyItem;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\FamilyTransaction;
use App\Models\GtaServer;
use App\Models\Message;
use App\Models\User;
use App\Services\Donations\MonobankJar;
use App\Services\Families\FamilyCharter;
use App\Services\Families\FamilyDaily;
use App\Services\Families\FamilyMonth;
use App\Services\Families\FamilyNewbies;
use App\Services\Families\FamilyPromotions;
use App\Services\Families\FamilyRating;
use App\Services\Families\FamilyService;
use App\Services\Families\FamilyTasks;
use App\Services\Families\FamilyTemplates;
use App\Services\Families\LeaveReasons;
use App\Services\Families\MemberStats;
use App\Services\Families\WeeklyGoals;
use App\Services\ImageStorage;
use App\Services\InviteLinks;
use App\Services\Leadership\Leadership;
use App\Services\Search\SmartSearch;
use App\Support\Declines;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class FamilyController extends FamilyBaseController
{
    public function index(Request $request): Response
    {
        $user = $request->user();
        $filters = $request->validate([
            'server' => ['nullable', 'string', 'max:80'],
            'q' => ['nullable', 'string', 'max:60'],
            'tab' => ['nullable', 'in:all,recruiting,top'],
        ]);
        $tab = $filters['tab'] ?? 'all';

        $mine = FamilyMember::query()
            ->with('family.server')
            ->where('user_id', $user->id)
            ->whereIn('status', [FamilyMember::STATUS_ACTIVE, FamilyMember::STATUS_PENDING])
            ->whereHas('family')
            ->latest('updated_at')
            ->get()
            ->map(fn (FamilyMember $m) => [
                ...$m->family->toCard(),
                'membership' => [
                    'status' => $m->status,
                    'display' => $m->displayName(),
                    'rank' => $m->rank,
                    'rank_title' => $m->family->rankTitle($m->rank),
                    'balance' => $m->isActive() ? $m->balance : null,
                ],
            ]);

        $server = isset($filters['server']) ? GtaServer::query()->where('slug', $filters['server'])->first() : null;
        $discover = Family::query()
            ->with('server')
            ->whereIn('status', Family::WORKING)
            ->when($server, fn (Builder $q, GtaServer $s) => $q->where('server_id', $s->id))
            ->when($filters['q'] ?? null, fn (Builder $q, string $t) => SmartSearch::apply($q, ['name', 'tag'], $t))
            // «Шукаємо»: лише сім’ї з відкритим набором — свіжіші вище.
            ->when($tab === 'recruiting', fn (Builder $q) => $q->where('is_recruiting', true)->orderByDesc('updated_at'))
            ->orderByDesc('members_count')
            ->orderByDesc('id')
            ->paginate(24)
            ->withQueryString()
            ->through(fn (Family $f) => [...$f->toCard(), 'description' => $f->description]);

        return Inertia::render('families/index', [
            'mine' => $mine,
            'families' => $discover,
            'filters' => ['server' => $server?->slug, 'q' => $filters['q'] ?? '', 'tab' => $tab],
            // Рейтинг сезону (місяця) серед усіх сімей — бали з підтверджених звітів.
            'top' => $tab === 'top' ? Inertia::defer(fn () => app(FamilyRating::class)->monthTop($server)) : null,
            'recruitingCount' => $recruiting = Family::query()->whereIn('status', Family::WORKING)->where('is_recruiting', true)->count(),
            // «Активні спільноти» замість hero: скільки сімей працює, де йде набір і скільки гравців у складах.
            'stats' => [
                'families' => Family::query()->whereIn('status', Family::WORKING)->count(),
                'recruiting' => $recruiting,
                'players' => (int) Family::query()->whereIn('status', Family::WORKING)->sum('members_count'),
            ],
            'servers' => $this->servers(),
        ]);
    }

    public function create(Request $request): Response
    {
        return Inertia::render('families/create', [
            'servers' => $this->servers(),
            'server' => $request->string('server')->toString() ?: null,
            // Вітальний шлях, крок 2: готові шаблони й шаблони сімей кожного сервера.
            'templates' => app(FamilyTemplates::class)->forCreate(),
        ]);
    }

    public function store(Request $request, FamilyService $families, ImageStorage $images): RedirectResponse
    {
        $request->merge(['tag' => Str::upper(trim($request->string('tag')->toString()))]);
        /** @var array{server_id: int, name: string, tag: string, description?: string|null, rp_nickname: string, static_id: string} $data */
        $data = $request->validate([
            'server_id' => ['required', 'integer', Rule::exists('gta_servers', 'id')->where('status', GtaServer::STATUS_PUBLISHED)->whereNull('deleted_at')],
            'name' => ['required', 'string', 'min:2', 'max:60'],
            'tag' => ['required', 'string', 'min:2', 'max:8', 'regex:/^[A-Za-z0-9А-Яа-яІіЇїЄєҐґ]+$/u', Rule::unique('families', 'tag')->where('server_id', $request->integer('server_id'))->whereNull('deleted_at')],
            'description' => ['nullable', 'string', 'max:2000'],
            'logo' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:8192'],
            'template' => ['nullable', 'string', 'max:40'],
            ...self::nicknameRules(),
        ], [
            ...self::nicknameMessages(),
            'tag.unique' => 'Сім’я з таким тегом уже є на цьому сервері.',
            'tag.regex' => 'Тег — лише літери та цифри без пробілів.',
        ]);

        abort_if(
            Family::query()->where('owner_id', $request->user()->id)->where('created_at', '>=', now()->subDay())->count() >= 2,
            429,
            'За добу можна створити не більше двох сімей.',
        );

        $family = $families->create($request->user(), $data);
        if ($request->hasFile('logo')) {
            $family->forceFill(['logo_path' => $images->store($request->file('logo'), 'families/logos', cover: [512, 512])['path']])->save();
        }

        // Вітальний шлях: шаблон (ранги, ставки, статут) — одразу при створенні.
        if (filled($data['template'] ?? null)) {
            app(FamilyTemplates::class)->apply($family, (string) $data['template'], $request->user());
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => "Сім’ю [{$family->tag}] {$family->name} створено! Запросіть склад — посилання вже готове."]);

        // Крок 3 — вітальна картка з посиланням-запрошенням і текстом оголошення.
        return to_route('families.show', ['family' => $family, 'welcome' => 1]);
    }

    public function show(Request $request, Family $family, FamilyRating $rating, MemberStats $stats): Response
    {
        $member = $this->gate->member($family, $request->user());
        if (! $member) {
            return $this->publicPage($request, $family);
        }

        $can = $this->gate->abilities($member, $family);

        return $this->page($family, $member, 'families/overview', 'overview', [
            'leadership' => app(Leadership::class)->state($family, $request->user()),
            'onboarding' => FamilyOnboardingController::card($family, $member),
            // Вітальний шлях лідера (одразу після створення): запрошення й текст оголошення.
            'welcome' => $request->boolean('welcome') && $can['members.manage']
                ? app(InviteLinks::class)->familyWelcome($request->user(), $family)
                : null,
            // Шлях новачка: XP, скільки до авторангу й наставник (лише поки людина новачок).
            'newbie' => app(FamilyNewbies::class)->progress($family, $member),
            'promotion' => app(FamilyPromotions::class)->mine($family, $member),
            'tasks' => app(FamilyTasks::class)->forMe($family, $member),
            // Цей місяць проти такого самого відрізка минулого; суми казни — лише тим, хто нею керує.
            'month' => fn () => app(FamilyMonth::class)->compare($family, $can['treasury.manage']),
            'donation' => Inertia::defer(fn () => app(MonobankJar::class)->card($family->donation_jar, $family->donation_note)),
            // Чат сім'ї на огляді: скільки написали сьогодні, останні повідомлення й ШІ-підсумок.
            'chat' => fn () => $this->chatCard($request->user(), $family),
            'stats' => $stats->overview($family, $member),
            // Картка-обкладинка огляду: головні цифри сім’ї за тиждень і місце в сезоні.
            'hero' => fn () => $this->hero($family, $rating),
            'leaders' => array_slice($rating->leaderboard($family, 'week'), 0, 5),
            // Тижневі завдання сім’ї з прогресом (задає лідер у налаштуваннях).
            'goals' => app(WeeklyGoals::class)->progress($family, $member),
            // Завдання дня: три спільні цілі й серія днів.
            'daily' => app(FamilyDaily::class)->board($family, $member),
            // Чому йдуть: варіанти питання під час виходу; підсумок — лише лідерові й від п’яти відповідей.
            'leave_options' => LeaveReasons::REASONS,
            'leave_reasons' => $can['owner'] ? app(LeaveReasons::class)->summary($family) : null,
            // Випробувальний термін глядача (лише поки триває).
            'probation' => app(FamilyNewbies::class)->probation($family, $member),
            'events' => FamilyEvent::query()->where('family_id', $family->id)
                ->where('status', FamilyEvent::STATUS_PLANNED)
                ->where('starts_at', '>=', now()->subHours(3))
                ->orderBy('starts_at')->limit(3)->get()
                ->map(fn (FamilyEvent $e) => ['id' => $e->id, 'title' => $e->title, 'type' => $e->type, 'type_label' => FamilyEvent::TYPES[$e->type], 'starts_at' => $e->starts_at->toIso8601String()]),
            'transactions' => FamilyTransaction::query()->where('member_id', $member->id)->latest('id')->limit(6)->get()
                ->map(fn (FamilyTransaction $t) => FamilyBankController::transaction($t)),
            'low_stock' => FamilyItem::query()->where('family_id', $family->id)->where('is_archived', false)
                ->whereNotNull('min_stock')->whereColumn('quantity', '<=', 'min_stock')->limit(6)->get()
                ->map(fn (FamilyItem $i) => $i->toCard()),
            'activity' => $can['audit.view']
                ? FamilyAuditLog::query()->with(['actor', 'target'])->where('family_id', $family->id)->latest('id')->limit(8)->get()
                    ->map(fn (FamilyAuditLog $l) => FamilyAuditController::entry($l))
                : [],
        ]);
    }

    /**
     * @return array{week_reports: int, week_reward: int, active: int, days: list<int>, score: int, place: int|null, age_days: int}
     */
    private function hero(Family $family, FamilyRating $rating): array
    {
        return Cache::remember("family:{$family->id}:hero", 120, function () use ($family, $rating) {
            $from = now('Europe/Kyiv')->subDays(6)->startOfDay();
            $week = FamilyReport::query()->where('family_id', $family->id)
                ->where('status', FamilyReport::STATUS_APPROVED)
                ->where('reviewed_at', '>=', $from->copy()->setTimezone(config('app.timezone')))
                ->get(['beneficiary_id', 'reward', 'reviewed_at']);
            $days = [];
            for ($i = 0; $i < 7; $i++) {
                $day = $from->copy()->addDays($i)->toDateString();
                $days[] = $week->filter(fn (FamilyReport $r) => $r->reviewed_at?->setTimezone('Europe/Kyiv')->toDateString() === $day)->count();
            }
            $place = null;
            if ($family->isActive()) {
                $row = collect($rating->monthTop($family->server))->firstWhere('id', $family->id);
                $place = is_array($row) ? (int) $row['place'] : null;
            }

            return [
                'week_reports' => $week->count(),
                'week_reward' => (int) $week->sum('reward'),
                'active' => $week->pluck('beneficiary_id')->unique()->count(),
                'days' => $days,
                'score' => (int) $rating->familyScore($family),
                'place' => $place,
                'age_days' => (int) $family->created_at->diffInDays(now()),
            ];
        });
    }

    /**
     * @return array<string, mixed>|null
     */
    private function chatCard(User $user, Family $family): ?array
    {
        if ($family->conversation_id === null || ! app(ModuleManager::class)->enabled('messages')) {
            return null;
        }
        $conversation = Conversation::query()->find($family->conversation_id);
        if (! $conversation instanceof Conversation || $conversation->participantFor($user) === null) {
            return null;
        }
        $texts = Message::query()->where('conversation_id', $conversation->id)
            ->where('type', Message::TYPE_TEXT)->whereNotNull('body')->whereNull('publish_at');
        $latest = (clone $texts)->with('user')->latest('id')->limit(3)->get()->reverse()->values();
        // Як у самому чаті: RP-нік [static], а не справжнє ім'я.
        $nicks = FamilyMember::query()->where('family_id', $family->id)
            ->whereIn('user_id', $latest->pluck('user_id')->filter()->all())->get()
            ->mapWithKeys(fn (FamilyMember $m) => [$m->user_id => $m->displayName()]);

        return [
            'id' => $conversation->id,
            'today' => (clone $texts)->where('created_at', '>=', now('Europe/Kyiv')->startOfDay()->setTimezone(config('app.timezone')))->count(),
            'latest' => $latest->map(fn (Message $m) => [
                'id' => $m->id,
                'name' => (string) ($nicks[$m->user_id] ?? $m->user->name ?? 'Учасник'),
                'body' => Str::limit(str_replace("\n", ' ', (string) $m->body), 160),
                'at' => $m->created_at->toIso8601String(),
            ])->all(),
            'ai' => app(Plugins::class)->on('ai_summary'),
        ];
    }

    public function apply(Request $request, Family $family, FamilyService $families): RedirectResponse
    {
        $rules = [...self::nicknameRules(), 'note' => ['nullable', 'string', 'max:1000'], 'answers' => ['nullable', 'array'], 'quiz' => ['nullable', 'array', 'max:'.FamilyCharter::MAX_QUESTIONS], 'quiz.*' => ['nullable', 'integer', 'min:0', 'max:9']];
        foreach ($family->applicationQuestions() as $q) {
            $rules['answers.'.$q['id']] = [$q['required'] ? 'required' : 'nullable', 'string', 'max:500'];
        }
        /** @var array{rp_nickname: string, static_id: string, note?: string|null} $data */
        $data = $request->validate($rules, [...self::nicknameMessages(), 'answers.*.required' => 'Дайте відповідь на обов’язкове питання анкети.']);

        $families->apply($family, $request->user(), $data);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Заявку надіслано! Офіцери сім’ї розглянуть її найближчим часом.']);

        return back();
    }

    public function block(Request $request, Family $family): RedirectResponse
    {
        app(Plugins::class)->ensure('family_blacklist');
        $this->ensureLeader($request, $family);
        $data = $request->validate(['username' => ['required', 'string', 'max:32']]);
        $person = User::query()->where('username', $data['username'])->first();
        abort_unless($person instanceof User && $person->id !== $request->user()->id, 422);
        DB::table('family_blocks')->insertOrIgnore([
            'family_id' => $family->id,
            'user_id' => $person->id,
            'created_at' => now(),
        ]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Людину додано до чорного списку.']);

        return back();
    }

    public function unblock(Request $request, Family $family, User $user): RedirectResponse
    {
        app(Plugins::class)->ensure('family_blacklist');
        $this->ensureLeader($request, $family);
        DB::table('family_blocks')->where('family_id', $family->id)->where('user_id', $user->id)->delete();
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Людину прибрано з чорного списку.']);

        return back();
    }

    public function withdraw(Request $request, Family $family): RedirectResponse
    {
        FamilyMember::query()->where('family_id', $family->id)->where('user_id', $request->user()->id)
            ->where('status', FamilyMember::STATUS_PENDING)
            ->update(['status' => FamilyMember::STATUS_LEFT, 'left_at' => now()]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Заявку відкликано.']);

        return back();
    }

    public function leave(Request $request, Family $family, FamilyService $families, LeaveReasons $reasons): RedirectResponse
    {
        $member = $this->member($request, $family);
        $reason = $request->validate(['reason' => ['nullable', 'string', Rule::in(array_keys(LeaveReasons::REASONS))]])['reason'] ?? null;
        $families->leave($family, $member);
        if ($reason !== null) {
            $reasons->add($family, $reason);
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Ви покинули сім’ю.']);

        return to_route('families.index');
    }

    public function chat(Request $request, Family $family): RedirectResponse
    {
        $this->member($request, $family);
        abort_unless($family->conversation_id !== null, 404, 'Чат з’явиться після верифікації сім’ї.');

        return redirect()->route('messages.show', $family->conversation_id);
    }

    private function publicPage(Request $request, Family $family): Response
    {
        $family->load('server');
        $application = FamilyMember::query()->where('family_id', $family->id)->where('user_id', $request->user()->id)->first();
        abort_if(! $family->isActive() && ! $request->user()->isAdmin() && $application === null, 404);

        $leaders = FamilyMember::query()->with('user')->where('family_id', $family->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)
            ->where('rank', '>=', 8)->orderByDesc('rank')->limit(6)->get()
            ->map(fn (FamilyMember $m) => $m->toCard($family));

        $viewer = $request->user();
        // Закрита сім’я (сторінку не відкрито й набору немає) показує лише назву, сервер і чи можна вступити.
        $minimal = ! $family->setting('public.page', false) && ! $family->is_recruiting && $application?->status !== FamilyMember::STATUS_PENDING && ! $viewer->isStaff();

        return Inertia::render('families/public', [
            'minimal' => $minimal,
            'family' => [...$family->toCard(), 'members_count' => $minimal ? null : $family->members_count, 'description' => $minimal ? null : $family->description, 'created_at' => $family->created_at->toIso8601String()],
            'leaders' => $minimal ? [] : $leaders,
            'donation' => ! $minimal && $family->isVerified() ? Inertia::defer(fn () => app(MonobankJar::class)->card($family->donation_jar, $family->donation_note)) : null,
            'questions' => $family->applicationQuestions(),
            'charter' => [
                'has_text' => app(FamilyCharter::class)->text($family) !== null,
                'quiz' => app(FamilyCharter::class)->publicQuiz($family),
                'pass' => app(FamilyCharter::class)->passPercent($family),
            ],
            'application' => $application ? [
                'status' => $application->status,
                'display' => $application->displayName(),
                'left_at' => $application->left_at?->toIso8601String(),
                'decline' => $application->status === FamilyMember::STATUS_DECLINED ? Declines::card($application) : null,
            ] : null,
        ]);
    }

    private function ensureLeader(Request $request, Family $family): void
    {
        $leader = FamilyMember::query()->where('family_id', $family->id)->where('user_id', $request->user()->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)->where('rank', '>=', Family::LEADER_RANK)->exists();
        abort_unless($leader, 403);
    }

    /**
     * @return list<array{id: int, slug: string, name: string, icon: string|null, platform: string}>
     */
    private function servers(): array
    {
        $servers = GtaServer::query()->published()->orderByDesc('is_featured')->orderBy('name')->get()
            ->map(fn (GtaServer $s) => ['id' => $s->id, 'slug' => $s->slug, 'name' => $s->name, 'icon' => $s->icon, 'platform' => $s->platform])
            ->all();

        return array_values($servers);
    }
}
