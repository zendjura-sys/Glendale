<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyCashout;
use App\Models\FamilyDeposit;
use App\Models\FamilyMember;
use App\Models\FamilyTransaction;
use App\Services\Families\FamilyAudit;
use App\Services\Families\FamilyBank;
use App\Support\Money;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class FamilyBankController extends FamilyBaseController
{
    public function index(Request $request, Family $family): Response
    {
        $member = $this->member($request, $family);
        $can = $this->gate->abilities($member, $family);
        $scope = $can['treasury.manage'] && $request->string('scope')->toString() === 'family' ? 'family' : 'me';

        $ledger = FamilyTransaction::query()
            ->with(['member', 'actor'])
            ->where('family_id', $family->id)
            ->when($scope === 'me', fn ($q) => $q->where('member_id', $member->id))
            ->latest('id')
            ->paginate(25)
            ->withQueryString()
            ->through(fn (FamilyTransaction $t) => self::transaction($t, $family));

        $settings = $family->resolvedSettings();

        return $this->page($family, $member, 'families/bank', 'bank', [
            'scope' => $scope,
            'ledger' => Inertia::scroll(fn () => $ledger),
            'cashouts' => FamilyCashout::query()->with('member')->where('member_id', $member->id)->latest('id')->limit(10)->get()
                ->map(fn (FamilyCashout $c) => self::cashout($c)),
            'deposits' => FamilyDeposit::query()->where('member_id', $member->id)->latest('id')->limit(20)->get()
                ->map(fn (FamilyDeposit $d) => self::deposit($d)),
            'config' => [
                'deposits' => $settings['deposits'],
                'cashout_min' => $settings['cashout']['min_amount'],
                'rates' => $settings['rates'],
            ],
            'totals' => $can['treasury.manage'] ? [
                'balances' => (int) FamilyMember::query()->where('family_id', $family->id)->where('status', FamilyMember::STATUS_ACTIVE)->sum('balance'),
                'deposits' => (int) FamilyDeposit::query()->where('family_id', $family->id)->where('status', FamilyDeposit::STATUS_ACTIVE)->sum('amount'),
                'pending_cashouts' => (int) FamilyCashout::query()->where('family_id', $family->id)->where('status', FamilyCashout::STATUS_PENDING)->sum('amount'),
                'paid_week' => (int) FamilyCashout::query()->where('family_id', $family->id)->where('status', FamilyCashout::STATUS_PAID)->where('processed_at', '>=', now()->subWeek())->sum('amount'),
            ] : null,
            'roster' => $can['treasury.manage'] ? $this->roster($family) : [],
            // Графік за 8 тижнів: прихід, розхід і (для казни) залишок на кінець тижня.
            'chart' => fn () => self::weeks($family, $scope === 'family' ? null : $member),
        ]);
    }

    /**
     * Тижні (пн–нд, Київ) за останні 8: прихід і розхід балансу учасника чи казни сім’ї.
     *
     * @return list<array{week: string, in: int, out: int, after: int|null}>
     */
    public static function weeks(Family $family, ?FamilyMember $member, int $count = 8): array
    {
        $tz = 'Europe/Kyiv';
        $start = now($tz)->startOfWeek()->subWeeks($count - 1);
        $rows = FamilyTransaction::query()
            ->where('family_id', $family->id)
            ->when($member, fn ($q) => $q->where('member_id', $member->id))
            ->where('created_at', '>=', $start->copy()->utc())
            ->orderBy('id')
            ->get(['amount', 'treasury_delta', 'treasury_after', 'balance_after', 'created_at']);

        $weeks = [];
        for ($i = 0; $i < $count; $i++) {
            $weeks[$start->copy()->addWeeks($i)->toDateString()] = ['in' => 0, 'out' => 0, 'after' => null];
        }
        foreach ($rows as $t) {
            $key = $t->created_at->copy()->timezone($tz)->startOfWeek()->toDateString();
            if (! isset($weeks[$key])) {
                continue;
            }
            $delta = $member ? $t->amount : $t->treasury_delta;
            if ($delta > 0) {
                $weeks[$key]['in'] += $delta;
            } elseif ($delta < 0) {
                $weeks[$key]['out'] += -$delta;
            }
            $after = $member ? $t->balance_after : $t->treasury_after;
            if ($after !== null) {
                $weeks[$key]['after'] = (int) $after;
            }
        }

        return array_map(fn (string $week, array $w) => ['week' => $week, ...$w], array_keys($weeks), $weeks);
    }

    /**
     * Журнал банку в CSV (для Excel/Google Таблиць): свій — кожному, усієї сім’ї — скарбнику.
     */
    public function export(Request $request, Family $family, FamilyAudit $audit): StreamedResponse
    {
        $member = $this->member($request, $family);
        $whole = $request->string('scope')->toString() === 'family';
        if ($whole) {
            $this->gate->authorize($member, $family, 'treasury.manage');
            $audit->log($family, 'BANK_EXPORT', $member, null, ['scope' => 'family']);
        }
        $query = FamilyTransaction::query()->with(['member', 'actor'])
            ->where('family_id', $family->id)
            ->when(! $whole, fn ($q) => $q->where('member_id', $member->id))
            ->orderBy('id');
        $name = 'bank-'.$family->tag.'-'.($whole ? 'family' : 'me').'-'.now('Europe/Kyiv')->format('Y-m-d').'.csv';

        return response()->streamDownload(function () use ($query) {
            $out = fopen('php://output', 'w');
            if ($out === false) {
                return;
            }
            // BOM — щоб Excel одразу показав кирилицю; «;» — роздільник для української локалі.
            fwrite($out, "\u{FEFF}");
            fputcsv($out, ['Дата', 'Учасник', 'Операція', 'Сума', 'Баланс після', 'Казна ±', 'Казна після', 'Хто провів', 'Коментар'], ';');
            $query->chunkById(500, function ($rows) use ($out) {
                foreach ($rows as $t) {
                    fputcsv($out, [
                        $t->created_at->copy()->timezone('Europe/Kyiv')->format('Y-m-d H:i'),
                        $t->member?->displayName() ?? '',
                        FamilyTransaction::TYPES[$t->type] ?? $t->type,
                        number_format($t->amount / 100, 2, '.', ''),
                        $t->balance_after === null ? '' : number_format($t->balance_after / 100, 2, '.', ''),
                        number_format($t->treasury_delta / 100, 2, '.', ''),
                        $t->treasury_after === null ? '' : number_format($t->treasury_after / 100, 2, '.', ''),
                        $t->actor?->displayName() ?? '',
                        (string) $t->comment,
                    ], ';');
                }
            });
            fclose($out);
        }, $name, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function requestCashout(Request $request, Family $family, FamilyBank $bank): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:1', 'max:100000000'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);

        $bank->requestCashout($family, $member, $this->money($data['amount']), $data['note'] ?? null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Заявку створено: кошти зарезервовано до видачі в грі.']);

        return back();
    }

    public function cancelCashout(Request $request, Family $family, FamilyCashout $cashout, FamilyBank $bank): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        if ($cashout->member_id !== $member->id) {
            $this->gate->authorize($member, $family, 'treasury.manage');
        }
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:300']]);

        $bank->cancelCashout($family, $cashout, $member, $data['reason'] ?? null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Заявку скасовано, кошти повернено на рахунок.']);

        return back();
    }

    public function payCashout(Request $request, Family $family, FamilyCashout $cashout, FamilyBank $bank): RedirectResponse
    {
        $member = $this->member($request, $family, 'treasury.manage', write: true);
        $data = $request->validate([
            'comment' => ['nullable', 'string', 'max:300'],
            'proof' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:10240'],
        ]);

        $bank->payCashout($family, $cashout, $member, $request->file('proof'), $data['comment'] ?? null);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Виплату підтверджено ✅']);

        return back();
    }

    public function cashoutProof(Request $request, Family $family, FamilyCashout $cashout): StreamedResponse
    {
        $member = $this->member($request, $family);
        abort_unless($cashout->member_id === $member->id || $this->gate->can($member, $family, 'treasury.manage'), 403);
        abort_if($cashout->proof_path === null || $cashout->proof_path === '', 404);

        return Storage::disk('local')->response($cashout->proof_path);
    }

    public function openDeposit(Request $request, Family $family, FamilyBank $bank): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:1', 'max:100000000'],
            'period' => ['required', Rule::in(array_keys(FamilyDeposit::PERIODS))],
            'periods' => ['required', 'integer', 'min:1', 'max:60'],
        ]);

        $deposit = $bank->openDeposit($family, $member, $this->money($data['amount']), $data['period'], (int) $data['periods']);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Депозит відкрито: до виплати '.Money::format($deposit->payout).' '.$deposit->matures_at->setTimezone('Europe/Kyiv')->format('d.m.Y H:i').'.']);

        return back();
    }

    public function closeDeposit(Request $request, Family $family, FamilyDeposit $deposit, FamilyBank $bank): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        abort_unless($deposit->member_id === $member->id, 403);

        $bank->closeDeposit($family, $deposit, $member);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Депозит закрито достроково — тіло повернено, відсотки не нараховано.']);

        return back();
    }

    public function manual(Request $request, Family $family, FamilyBank $bank): RedirectResponse
    {
        $member = $this->member($request, $family, 'treasury.manage', write: true);
        $data = $request->validate([
            'target' => ['required', Rule::in(['member', 'treasury'])],
            'member_id' => ['nullable', 'required_if:target,member', 'integer'],
            'direction' => ['required', Rule::in(['credit', 'debit'])],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:100000000'],
            'comment' => ['required', 'string', 'min:3', 'max:300'],
        ], ['comment.required' => 'Коментар обов’язковий — він потрапить у журнал аудиту.']);

        $amount = $this->money($data['amount']) * ($data['direction'] === 'debit' ? -1 : 1);

        if ($data['target'] === 'treasury') {
            $bank->treasury($family, $member, $amount, $data['comment']);
        } else {
            $target = FamilyMember::query()->where('family_id', $family->id)->where('status', FamilyMember::STATUS_ACTIVE)->findOrFail($request->integer('member_id'));
            $bank->manual($family, $member, $target, $amount, $data['comment']);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Операцію проведено й записано в журнал.']);

        return back();
    }

    /**
     * @return array<string, mixed>
     */
    public static function transaction(FamilyTransaction $t, ?Family $family = null): array
    {
        return [
            'id' => $t->id,
            'type' => $t->type,
            'type_label' => FamilyTransaction::TYPES[$t->type] ?? $t->type,
            'amount' => $t->amount,
            'balance_after' => $t->balance_after,
            'treasury_delta' => $t->treasury_delta,
            'treasury_after' => $t->treasury_after,
            'comment' => $t->comment,
            'member' => $family && $t->relationLoaded('member') ? $t->member?->displayName() : null,
            'actor' => $family && $t->relationLoaded('actor') ? $t->actor?->displayName() : null,
            'created_at' => $t->created_at->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function cashout(FamilyCashout $c): array
    {
        return [
            'id' => $c->id,
            'amount' => $c->amount,
            'status' => $c->status,
            'note' => $c->note,
            'member' => ['id' => $c->member->id, 'display' => $c->member->displayName(), 'balance' => $c->member->balance],
            'process_comment' => $c->process_comment,
            'processed_at' => $c->processed_at?->toIso8601String(),
            'has_proof' => $c->proof_path !== null,
            'created_at' => $c->created_at->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function deposit(FamilyDeposit $d): array
    {
        return [
            'id' => $d->id,
            'amount' => $d->amount,
            'payout' => $d->payout,
            'period' => $d->period,
            'periods' => $d->periods,
            'rate' => $d->rate_bp / 100,
            'status' => $d->status,
            'accrued' => $d->accrued(),
            'paid' => $d->paid,
            'matures_at' => $d->matures_at->toIso8601String(),
            'created_at' => $d->created_at->toIso8601String(),
        ];
    }
}
