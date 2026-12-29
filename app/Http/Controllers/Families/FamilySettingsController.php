<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\GtaServer;
use App\Services\Alerts\UkraineAlarm;
use App\Services\Donations\MonobankJar;
use App\Services\Families\FamilyAudit;
use App\Services\Families\FamilyChat;
use App\Services\Families\FamilyNotifier;
use App\Services\Families\FamilyTemplates;
use App\Services\Families\WeeklyDigest;
use App\Services\Families\WeeklyGoals;
use App\Services\ImageStorage;
use Carbon\CarbonInterface;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class FamilySettingsController extends FamilyBaseController
{
    public function index(Request $request, Family $family, WeeklyDigest $digest): Response
    {
        $member = $this->member($request, $family, 'settings.manage');
        $preview = $digest->build($family);

        return $this->page($family, $member, 'families/settings', 'settings', [
            'settings' => $family->resolvedSettings(),
            'onboarding' => ['questions' => $family->applicationQuestions(), 'steps' => $family->onboardingSteps()],
            'goals' => ['list' => app(WeeklyGoals::class)->goals($family), 'types' => WeeklyGoals::TYPES, 'max' => WeeklyGoals::MAX],
            'templates' => ['list' => app(FamilyTemplates::class)->list($family), 'shared' => app(FamilyTemplates::class)->shares($family)],
            'profile' => [
                'name' => $family->name,
                'tag' => $family->tag,
                'description' => $family->description,
                'is_recruiting' => $family->is_recruiting,
            ],
            'webhooks' => [
                // Тривоги в чаті сім’ї: обране місце з довідника UkraineAlarm.
                'alerts' => $this->alertPlace($family->webhook('alerts')),
            ],
            'jar' => ['url' => $family->donation_jar, 'note' => $family->donation_note],
            'can_delete' => $family->owner_id === $request->user()->id || $request->user()->isStaff(),
            'server' => [
                'current' => $family->server_id,
                'servers' => array_values(GtaServer::query()->published()->orderBy('name')->limit(500)->get(['id', 'name'])
                    ->map(fn (GtaServer $s) => ['id' => $s->id, 'name' => $s->name])->all()),
                'can_change' => $family->owner_id === $request->user()->id || $request->user()->isStaff(),
                'next_at' => $this->serverChangeAt($family)?->toIso8601String(),
            ],
            'digest' => [
                'text' => $digest->format($family, $preview),
                'members' => count($preview['lines']),
                'total' => $preview['total'],
                'last' => $family->settings['digest_last'] ?? null,
            ],
        ]);
    }

    /** Сервер сім’ї можна змінювати раз на тиждень (персонал — будь-коли). */
    private const SERVER_COOLDOWN_DAYS = 7;

    private function serverChangeAt(Family $family): ?CarbonInterface
    {
        $last = $family->settings['server_changed_at'] ?? null;
        $next = $last ? Carbon::parse($last)->addDays(self::SERVER_COOLDOWN_DAYS) : null;

        return $next !== null && $next->isFuture() ? $next : null;
    }

    /** Змінити сервер сім’ї: засновник або персонал; тег має бути вільним на новому сервері. */
    public function server(Request $request, Family $family, FamilyAudit $audit): RedirectResponse
    {
        $member = $this->member($request, $family, 'settings.manage', write: true);
        $user = $request->user();
        abort_unless($family->owner_id === $user->id || $user->isStaff(), 403, 'Змінити сервер може засновник сім’ї.');
        $data = $request->validate([
            'server_id' => ['required', 'integer', Rule::exists('gta_servers', 'id')->where('status', GtaServer::STATUS_PUBLISHED)],
        ]);
        $to = (int) $data['server_id'];
        if ($to === $family->server_id) {
            return back();
        }
        if (! $user->isStaff() && ($next = $this->serverChangeAt($family)) !== null) {
            throw ValidationException::withMessages(['server_id' => 'Сервер можна змінювати раз на тиждень. Наступна зміна — '.$next->timezone('Europe/Kyiv')->format('d.m H:i').'.']);
        }
        if (Family::query()->where('server_id', $to)->where('tag', $family->tag)->whereKeyNot($family->id)->exists()) {
            throw ValidationException::withMessages(['server_id' => 'На цьому сервері вже є сім’я з тегом ['.$family->tag.'] — спершу змініть тег.']);
        }

        $from = $family->server_id;
        $family->forceFill([
            'server_id' => $to,
            'settings' => [...($family->settings ?? []), 'server_changed_at' => now()->toIso8601String()],
        ])->save();
        $audit->log($family, 'FAMILY_UPDATE', $member, null, ['server' => ['from' => $from, 'to' => $to]]);
        Log::info('family: server changed', ['family' => $family->id, 'from' => $from, 'to' => $to, 'by' => $user->id]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Сервер сім’ї змінено.']);

        return back();
    }

    /** Видалити сім’ю: лідер-засновник або персонал сайту, з підтвердженням адресою (м’яке видалення). */
    public function destroy(Request $request, Family $family): RedirectResponse
    {
        $user = $request->user();
        abort_unless($family->owner_id === $user->id || $user->isStaff(), 403);
        $request->validate(['confirm' => ['required', 'string']]);
        if ($request->input('confirm') !== $family->slug) {
            throw ValidationException::withMessages(['confirm' => 'Введіть адресу сім’ї, щоб підтвердити видалення.']);
        }

        $name = $family->name;
        $id = $family->id;
        $slug = $family->slug;
        $staff = $family->owner_id !== $user->id;
        $family->delete();
        Log::info('family: deleted', ['family' => $id, 'slug' => $slug, 'by' => $user->id, 'staff' => $staff]);
        Inertia::flash('toast', ['type' => 'success', 'message' => "Сім’ю «{$name}» видалено."]);

        return to_route('families.index');
    }

    /** Банка Monobank для донатів сім’ї (картка «Підтримати» на сторінці; лише сайт). */
    public function jar(Request $request, Family $family, FamilyAudit $audit, MonobankJar $jars): RedirectResponse
    {
        $member = $this->member($request, $family, 'settings.manage', write: true);
        $data = $request->validate([
            'url' => ['nullable', 'string', 'max:200'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);
        $id = MonobankJar::clientId($data['url'] ?? null);
        abort_if(filled($data['url'] ?? null) && $id === null, 422, 'Вставте посилання на банку Monobank: https://send.monobank.ua/jar/…');

        $jars->forget($family->donation_jar);
        $family->forceFill([
            'donation_jar' => $id !== null ? MonobankJar::url($id) : null,
            'donation_note' => filled($data['note'] ?? null) ? trim((string) $data['note']) : null,
        ])->save();
        $audit->log($family, 'FAMILY_UPDATE', $member, null, ['jar' => $family->donation_jar !== null]);

        Inertia::flash('toast', ['type' => 'success', 'message' => $family->donation_jar ? 'Банку збережено — картка «Підтримати» з’явилася на сторінці сім’ї.' : 'Банку прибрано.']);

        return back();
    }

    public function profile(Request $request, Family $family, FamilyAudit $audit, ImageStorage $images, FamilyChat $chat): RedirectResponse
    {
        $member = $this->member($request, $family, 'settings.manage', write: true);
        $request->merge(['tag' => Str::upper(trim($request->string('tag')->toString()))]);
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:60'],
            'tag' => ['required', 'string', 'min:2', 'max:8', 'regex:/^[A-Za-z0-9А-Яа-яІіЇїЄєҐґ]+$/u', Rule::unique('families', 'tag')->where('server_id', $family->server_id)->whereNull('deleted_at')->ignore($family->id)],
            'description' => ['nullable', 'string', 'max:2000'],
            'is_recruiting' => ['required', 'boolean'],
            'logo' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:8192'],
            'cover' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:15360'],
        ], ['tag.unique' => 'Сім’я з таким тегом уже є на цьому сервері.']);

        $before = $family->only(['name', 'tag', 'description', 'is_recruiting']);
        $family->fill([...Arr::except($data, ['logo', 'cover']), 'tag' => Str::upper($data['tag'])]);

        foreach (['logo' => [512, 512], 'cover' => [1920, 480]] as $field => $size) {
            if ($request->hasFile($field)) {
                $images->delete($family->{$field.'_path'});
                $family->{$field.'_path'} = $images->store($request->file($field), 'families/'.$field.'s', cover: $size)['path'];
            }
        }
        $family->save();

        $audit->log($family, 'FAMILY_UPDATE', $member, null, ['from' => $before, 'to' => $family->only(array_keys($before)), 'images' => $request->hasFile('logo') || $request->hasFile('cover')]);
        if ($family->isVerified()) {
            $chat->ensure($family);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Профіль сім’ї оновлено.']);

        return back();
    }

    public function update(Request $request, Family $family, FamilyAudit $audit, FamilyNotifier $notifier): RedirectResponse
    {
        $member = $this->member($request, $family, 'settings.manage', write: true);
        $money = ['required', 'numeric', 'min:0', 'max:10000000'];
        $points = ['required', 'integer', 'min:0', 'max:1000'];

        $data = $request->validate([
            'rates.bizwar_win' => $money,
            'rates.bizwar_loss' => $money,
            'rates.contract_light' => $money,
            'rates.contract_medium' => $money,
            'rates.contract_heavy' => $money,
            'rates.investment_cashback' => ['required', 'numeric', 'min:0', 'max:100'],
            'deposits.enabled' => ['required', 'boolean'],
            'deposits.daily_rate' => ['required', 'numeric', 'min:0', 'max:10'],
            'deposits.weekly_rate' => ['required', 'numeric', 'min:0', 'max:50'],
            'deposits.min_amount' => $money,
            'deposits.max_days' => ['required', 'integer', 'min:1', 'max:60'],
            'deposits.max_weeks' => ['required', 'integer', 'min:1', 'max:26'],
            'reports.deadline_hours' => ['required', 'integer', 'min:1', 'max:168'],
            'reports.contract_daily_limit' => ['required', 'integer', 'min:1', 'max:50'],
            'reports.require_proof' => ['required', 'boolean'],
            'reports.max_proofs' => ['required', 'integer', 'min:1', 'max:10'],
            'rating.bizwar' => ['required', 'boolean'],
            'rating.contracts' => ['required', 'boolean'],
            'rating.investments' => ['required', 'boolean'],
            'rating.events' => ['required', 'boolean'],
            'rating.points_bizwar_win' => $points,
            'rating.points_bizwar_loss' => $points,
            'rating.points_contract_light' => $points,
            'rating.points_contract_medium' => $points,
            'rating.points_contract_heavy' => $points,
            'rating.points_per_1000' => $points,
            'rating.points_event' => $points,
            'discipline.warn_days' => ['required', 'integer', 'min:1', 'max:365'],
            'discipline.warn_limit' => ['required', 'integer', 'min:1', 'max:10'],
            'discipline.escalation' => ['required', Rule::in(['demote', 'kick'])],
            'cashout.min_amount' => $money,
            'digest.enabled' => ['required', 'boolean'],
            'digest.chat' => ['required', 'boolean'],
            'sections.events' => ['required', 'boolean'],
            'sections.warehouse' => ['required', 'boolean'],
            'sections.rating' => ['required', 'boolean'],
            'shifts.enabled' => ['required', 'boolean'],
            'shifts.self_claim' => ['required', 'boolean'],
            'shifts.week_limit' => ['required', 'integer', 'min:0', 'max:21'],
            'shifts.remind' => ['required', 'boolean'],
            // Новачки — необов’язково: старі клієнти (застосунок до оновлення) їх не надсилають.
            'newbies.enabled' => ['sometimes', 'boolean'],
            'newbies.xp' => ['sometimes', 'integer', 'min:10', 'max:10000'],
            'newbies.days' => ['sometimes', 'integer', 'min:0', 'max:90'],
            'newbies.probation_days' => ['sometimes', 'integer', 'min:0', 'max:60'],
            'sections.daily' => ['sometimes', 'boolean'],
            'public.page' => ['sometimes', 'boolean'],
            'newbies.to_rank' => ['sometimes', 'integer', 'min:2', 'max:'.(Family::DEPUTY_RANK - 1)],
        ]);

        $before = $family->resolvedSettings();
        $next = $family->settings ?? [];
        foreach (Family::DEFAULT_SETTINGS as $group => $defaults) {
            foreach ($defaults as $key => $default) {
                $value = $data[$group][$key] ?? $before[$group][$key] ?? $default;
                $next[$group][$key] = match (true) {
                    is_bool($default) => (bool) $value,
                    is_string($default) => (string) $value,
                    is_int($default) && ! str_contains($key, 'rate') && $group !== 'rates' => (int) $value,
                    default => round((float) $value, 2),
                };
            }
        }
        $family->update(['settings' => $next]);

        $changes = [];
        foreach ($family->resolvedSettings() as $group => $values) {
            foreach ($values as $key => $value) {
                if (($before[$group][$key] ?? null) != $value) {
                    $changes["{$group}.{$key}"] = ['from' => $before[$group][$key] ?? null, 'to' => $value];
                }
            }
        }
        if ($changes !== []) {
            $audit->log($family, 'RATE_CHANGE', $member, null, $changes);
        }
        $notifier->refresh($family, 'settings');

        Inertia::flash('toast', ['type' => 'success', 'message' => $changes ? 'Налаштування збережено ('.count($changes).' змін).' : 'Змін немає.']);

        return back();
    }

    /** Тривоги в чаті сім’ї: місце з довідника (решта старих полів вебхуків більше не використовується). */
    public function webhooks(Request $request, Family $family, FamilyAudit $audit): RedirectResponse
    {
        $member = $this->member($request, $family, 'settings.manage', write: true);
        $data = $request->validate([
            'alerts' => ['nullable', 'string', 'max:20'],
            'clear' => ['nullable', Rule::in(['alerts'])],
        ]);

        $hooks = $family->webhooks ?? [];
        if (($data['clear'] ?? null) === 'alerts') {
            unset($hooks['alerts']);
        } elseif (filled($data['alerts'] ?? null)) {
            abort_unless($this->alertPlace($data['alerts']) !== null, 422, 'Такого місця немає в довіднику тривог.');
            $hooks['alerts'] = $data['alerts'];
        }

        $family->update(['webhooks' => $hooks]);
        $audit->log($family, 'WEBHOOKS_UPDATE', $member, null, ['alerts' => $hooks['alerts'] ?? null]);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Налаштування тривог збережено.']);

        return back();
    }

    public function digest(Request $request, Family $family, WeeklyDigest $digest): RedirectResponse
    {
        $this->member($request, $family, 'settings.manage', write: true);
        abort_unless($family->isActive(), 423, 'Сім’ю призупинено — звіт недоступний.');

        $result = $digest->send($family, force: true) ?? [];
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Тижневий звіт надіслано: '.(($result['chat'] ?? false) ? 'чат сім’ї' : 'немає каналів (увімкніть чат)')]);

        return back();
    }

    /** @return array{id: string, name: string, path: string}|null */
    private function alertPlace(?string $id): ?array
    {
        $api = app(UkraineAlarm::class);
        if ($id === null || ! $api->enabled()) {
            return null;
        }
        $node = $api->regions()[$id] ?? null;

        return $node === null ? null : ['id' => $id, 'name' => $node['name'], 'path' => $api->pathLabel($id)];
    }
}
