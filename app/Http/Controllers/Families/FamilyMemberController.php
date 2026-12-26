<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyPunishment;
use App\Models\FamilyReport;
use App\Models\User;
use App\Notifications\ComeBackNudge;
use App\Services\Families\FamilyAudit;
use App\Services\Families\FamilyNewbies;
use App\Services\Families\FamilyService;
use App\Services\Families\LeaveReasons;
use App\Services\Leadership\Absences;
use App\Services\Leadership\Deputies;
use App\Services\Leadership\Leadership;
use App\Services\Voice\VoiceRooms;
use App\Support\Declines;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class FamilyMemberController extends FamilyBaseController
{
    public function index(Request $request, Family $family, VoiceRooms $voice, FamilyNewbies $newbies, Absences $absences): Response
    {
        $member = $this->member($request, $family);
        $can = $this->gate->abilities($member, $family);
        $tab = $request->string('tab')->toString() === 'applications' && $can['members.manage'] ? 'applications' : 'members';

        $warns = FamilyPunishment::query()->active()->where('family_id', $family->id)->where('type', FamilyPunishment::TYPE_WARN)
            ->selectRaw('member_id, count(*) as total')->groupBy('member_id')->pluck('total', 'member_id');

        $resting = $absences->awayIds($family);
        $graduates = $newbies->graduates($family);
        $approved = FamilyReport::query()->where('family_id', $family->id)->where('status', FamilyReport::STATUS_APPROVED)
            ->selectRaw('beneficiary_id, count(*) as total')->groupBy('beneficiary_id')->pluck('total', 'beneficiary_id');
        $members = FamilyMember::query()->with('user')
            ->where('family_id', $family->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)
            ->orderByDesc('rank')->orderBy('joined_at')
            ->get()
            ->map(fn (FamilyMember $m) => [
                ...$m->toCard($family),
                'joined_at' => $m->joined_at?->toIso8601String(),
                'is_owner' => $m->user_id === $family->owner_id,
                'balance' => $can['treasury.manage'] || $m->id === $member->id ? $m->balance : null,
                'warns' => (int) ($warns[$m->id] ?? 0),
                'manageable' => $can['members.manage'] && $member->outranks($m, $family),
                'gender' => $m->user->is_private ? null : $m->user->gender,
                // «Невидимий» ховає час входу й від керівників сім’ї.
                'last_seen_at' => $m->user->hiddenFrom($request->user()) ? null : $m->user->last_seen_at?->toIso8601String(),
                'away' => ! in_array($m->user_id, $resting, true) && ComeBackNudge::away($m->user, $request->user()),
                'absence' => $absences->state($family, (int) $m->user_id, $can['members.manage'] || $m->id === $member->id),
                // Новачки: XP і наставник; досвідченим — скільки новачків довели до рангу.
                'newbie' => $newbies->isNewbie($family, $m) ? ['xp' => $newbies->xp($m, (int) ($approved[$m->id] ?? 0)), 'need_xp' => (int) $family->setting('newbies.xp', 100)] : null,
                'probation' => $m->probation_until !== null ? FamilyNewbies::probationState($m) : null,
                'mentor_id' => $m->mentor_id,
                'mentees' => (int) ($graduates[$m->id] ?? 0),
            ]);

        $access = $can['ranks.manage'] ? $voice->familyAccess($family) : ['labels' => [], 'matrix' => []];

        return $this->page($family, $member, 'families/members', 'members', [
            'tab' => $tab,
            'absence' => $absences->panel($family, $request->user()),
            'deputy' => app(Deputies::class)->panel($family, $request->user()),
            'members' => $members,
            'applications' => $can['members.manage']
                ? FamilyMember::query()->with('user')->where('family_id', $family->id)->where('status', FamilyMember::STATUS_PENDING)->oldest('updated_at')->get()
                    ->map(fn (FamilyMember $m) => [...$m->toCard($family), 'note' => $m->application_note, 'applied_at' => $m->updated_at->toIso8601String(),
                        'answers' => collect($family->applicationQuestions())->map(fn (array $q) => ['question' => $q['text'], 'answer' => $m->answers[$q['id']] ?? null])
                            ->filter(fn (array $a) => $a['answer'] !== null)->values()])
                : [],
            'decline_replies' => $can['members.manage'] ? Declines::replies($family) : null,
            'leave_options' => LeaveReasons::REASONS,
            'permissions' => Family::PERMISSIONS,
            'voice_rooms' => $access['labels'],
            'matrix' => [...$family->permissionMatrix(), ...$access['matrix']],
            'warn_limit' => (int) $family->setting('discipline.warn_limit', 3),
        ]);
    }

    /** Призначити новачку наставника (чи зняти: mentor_id = null). */
    public function mentor(Request $request, Family $family, FamilyMember $member, FamilyNewbies $newbies): RedirectResponse
    {
        $actor = $this->member($request, $family, 'members.manage', write: true);
        abort_unless($member->family_id === $family->id, 404);
        $data = $request->validate(['mentor_id' => ['present', 'nullable', 'integer']]);
        $mentor = $data['mentor_id'] ? FamilyMember::query()->where('family_id', $family->id)->whereKey((int) $data['mentor_id'])->first() : null;
        abort_if($data['mentor_id'] && ! $mentor, 404);
        $newbies->assignMentor($family, $actor, $member, $mentor);
        Inertia::flash('toast', ['type' => 'success', 'message' => $mentor ? "Наставник — {$mentor->displayName()}." : 'Наставника знято.']);

        return back();
    }

    /** Випробувальний термін: призначити, продовжити, зарахувати або попрощатися. */
    public function probation(Request $request, Family $family, FamilyMember $member, FamilyNewbies $newbies): RedirectResponse
    {
        $actor = $this->member($request, $family, 'members.manage', write: true);
        abort_unless($member->family_id === $family->id, 404);
        $data = $request->validate([
            'action' => ['required', Rule::in(['start', 'extend', 'pass', 'fail'])],
            'days' => ['required_if:action,start,extend', 'nullable', 'integer', 'min:1', 'max:60'],
            'reason' => ['nullable', 'string', 'max:300'],
        ]);
        $newbies->decide($family, $actor, $member, $data['action'], (int) ($data['days'] ?? 0), trim((string) ($data['reason'] ?? '')) ?: null);
        Inertia::flash('toast', ['type' => 'success', 'message' => match ($data['action']) {
            'start' => 'Випробувальний термін призначено.',
            'extend' => 'Термін продовжено.',
            'pass' => 'Випробувальний термін зараховано.',
            default => 'Учасника виключено.',
        }]);

        return back();
    }

    public function accept(Request $request, Family $family, FamilyMember $member, FamilyService $families): RedirectResponse
    {
        $actor = $this->member($request, $family, 'members.manage', write: true);
        $families->accept($family, $actor, $member);
        Inertia::flash('toast', ['type' => 'success', 'message' => "{$member->displayName()} тепер у сім’ї!"]);

        return back();
    }

    public function decline(Request $request, Family $family, FamilyMember $member, FamilyService $families): RedirectResponse
    {
        $actor = $this->member($request, $family, 'members.manage', write: true);
        abort_unless($member->family_id === $family->id, 404);
        $data = $request->validate(Declines::rules());
        $families->decline($family, $actor, $member, $data['reason'] ?? null, (int) ($data['days'] ?? 0));
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Заявку відхилено.']);

        return back();
    }

    /** Готові відповіді на відмову: до 10 своїх. */
    public function declineReplies(Request $request, Family $family): RedirectResponse
    {
        $this->member($request, $family, 'members.manage', write: true);
        Declines::save($family, $request->validate(['replies' => ['present', 'array', 'max:'.Declines::MAX_OWN], 'replies.*' => ['required', 'string', 'max:300']])['replies']);

        return back();
    }

    public function update(Request $request, Family $family, FamilyMember $member, FamilyService $families): RedirectResponse
    {
        $actor = $this->member($request, $family, write: true);
        $self = $actor->id === $member->id;

        $data = $request->validate([
            'rank' => ['sometimes', 'integer', 'min:1', 'max:9'],
            'duties' => ['sometimes', 'nullable', 'string', 'max:160'],
            'rp_nickname' => ['sometimes', ...array_slice(self::nicknameRules()['rp_nickname'], 1)],
            'static_id' => ['sometimes', ...array_slice(self::nicknameRules()['static_id'], 1)],
        ], self::nicknameMessages());

        if (array_key_exists('rank', $data)) {
            $this->gate->authorize($actor, $family, 'members.manage');
            $families->setRank($family, $actor, $member, (int) $data['rank']);
        }
        if (array_key_exists('duties', $data)) {
            $this->gate->authorize($actor, $family, $self ? 'ranks.manage' : 'members.manage');
            $families->setDuties($family, $actor, $member->refresh(), $data['duties'] ?: null);
        }
        if (isset($data['rp_nickname'], $data['static_id'])) {
            abort_unless(
                $this->gate->can($actor, $family, 'members.manage') && ($self || $actor->outranks($member, $family)),
                403,
                'RP-дані змінює офіцер із правом керування складом.',
            );
            $families->updateIdentity($family, $actor, $member, $data['rp_nickname'], $data['static_id']);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Збережено.']);

        return back();
    }

    public function kick(Request $request, Family $family, FamilyMember $member, FamilyService $families): RedirectResponse
    {
        $actor = $this->member($request, $family, 'members.manage', write: true);
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:300']]);
        $families->kick($family, $actor, $member, $data['reason']);
        Inertia::flash('toast', ['type' => 'success', 'message' => "{$member->displayName()} виключено."]);

        return back();
    }

    public function transfer(Request $request, Family $family, FamilyMember $member, Leadership $leadership): RedirectResponse
    {
        $this->member($request, $family, write: true);
        abort_unless($member->family_id === $family->id && $member->user_id !== null, 404);
        $leadership->offer($family, $request->user(), User::query()->findOrFail($member->user_id));
        Inertia::flash('toast', ['type' => 'success', 'message' => "Пропозицію надіслано {$member->displayName()}. Лідер зміниться, щойно людина погодиться."]);

        return back();
    }

    public function ranks(Request $request, Family $family, FamilyAudit $audit, VoiceRooms $voice): RedirectResponse
    {
        $actor = $this->member($request, $family, 'ranks.manage', write: true);
        $data = $request->validate([
            'titles' => ['required', 'array', 'size:10'],
            'titles.*' => ['required', 'string', 'max:24'],
            'matrix' => ['required', 'array'],
            'matrix.*' => ['array'],
            'matrix.*.*' => ['integer', 'between:1,9'],
        ]);

        $titles = [];
        foreach (range(1, 10) as $rank) {
            $titles[$rank] = trim((string) (array_values($data['titles'])[$rank - 1] ?? Family::DEFAULT_RANKS[$rank]));
        }

        $matrix = [];
        foreach (array_keys(Family::PERMISSIONS) as $permission) {
            $ranks = array_values(array_unique(array_map('intval', $data['matrix'][$permission] ?? [])));
            sort($ranks);
            // Неможливо видати право рангу вище за власний — інакше заступник підняв би себе.
            if ($actor->user_id !== $family->owner_id) {
                $ranks = array_values(array_filter($ranks, fn (int $r) => $r < $actor->rank || in_array($r, $family->permissionMatrix()[$permission], true)));
            }
            $matrix[$permission] = $ranks;
        }

        // Доступ до голосових кімнат (voice.room.{id}) — у тій самій матриці, з тим самим обмеженням.
        $current = $voice->familyAccess($family)['matrix'];
        $rooms = [];
        foreach ($current as $key => $allowed) {
            if (! array_key_exists($key, $data['matrix'])) {
                continue;
            }
            $ranks = array_values(array_unique(array_map('intval', (array) $data['matrix'][$key])));
            if ($actor->user_id !== $family->owner_id) {
                $ranks = array_values(array_filter($ranks, fn (int $r) => $r < $actor->rank || in_array($r, $allowed, true)));
            }
            $rooms[$key] = $ranks;
        }
        [$roomsBefore, $roomsAfter] = $voice->saveFamilyAccess($family, $rooms);
        if ($roomsAfter !== []) {
            $audit->log($family, 'VOICE_ACCESS_UPDATE', $actor, null, ['from' => $roomsBefore, 'to' => $roomsAfter]);
        }

        $before = ['titles' => $family->rankTitles(), 'matrix' => $family->permissionMatrix()];
        $family->update(['rank_titles' => $titles, 'permissions' => $matrix]);

        if ($before['titles'] !== $titles) {
            $audit->log($family, 'RANK_TITLES_UPDATE', $actor, null, ['from' => $before['titles'], 'to' => $titles]);
        }
        if ($before['matrix'] !== $matrix) {
            $audit->log($family, 'PERMISSIONS_UPDATE', $actor, null, ['from' => $before['matrix'], 'to' => $matrix]);
        }
        $this->gate->forget();

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Ранги й права збережено.']);

        return back();
    }

    /** Нагадати учасникові, що давно не заходив: сповіщення від керівника. */
    public function nudge(Request $request, Family $family, FamilyMember $member): RedirectResponse
    {
        abort_unless($member->family_id === $family->id && $member->isActive(), 404);
        $actor = $this->member($request, $family, 'members.manage', write: true);
        $target = User::query()->findOrFail($member->user_id);
        app(Absences::class)->assertHere($family, $target);
        if (! ComeBackNudge::allowed($target, 'family.'.$family->id, $request->user())) {
            throw ValidationException::withMessages(['member' => 'Нагадати можна тому, хто не заходив 2 тижні, і не частіше разу на 3 дні.']);
        }
        $target->notify(new ComeBackNudge(User::query()->findOrFail($actor->user_id), "[{$family->tag}] {$family->name}", '/f/'.$family->slug));
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Нагадування надіслано.']);

        return back();
    }
}
