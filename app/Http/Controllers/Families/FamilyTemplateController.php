<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Services\Families\FamilyAudit;
use App\Services\Families\FamilyTemplates;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

/** Шаблони сімей: застосувати готовий стиль чи налаштування сім’ї свого сервера; поділитися своїм. */
class FamilyTemplateController extends FamilyBaseController
{
    public function apply(Request $request, Family $family, FamilyTemplates $templates, FamilyAudit $audit): RedirectResponse
    {
        $member = $this->member($request, $family);
        abort_unless($member->user_id === $family->owner_id, 403, 'Шаблон застосовує лише лідер сім’ї.');
        $data = $request->validate(['key' => ['required', 'string', 'max:40']]);
        $name = $templates->apply($family, $data['key'], $request->user());
        abort_if($name === null, 404, 'Шаблон не знайдено.');
        $audit->log($family, 'TEMPLATE_APPLY', $member, null, ['template' => $name]);
        Inertia::flash('toast', ['type' => 'success', 'message' => "Шаблон «{$name}» застосовано: ранги, ставки, цілі й статут."]);

        return back();
    }

    public function share(Request $request, Family $family, FamilyTemplates $templates, FamilyAudit $audit): RedirectResponse
    {
        $member = $this->member($request, $family);
        abort_unless($member->user_id === $family->owner_id, 403, 'Ділитися шаблоном може лише лідер сім’ї.');
        $on = $request->boolean('share');
        $templates->share($family, $on);
        $audit->log($family, 'TEMPLATE_SHARE', $member, null, ['share' => $on]);
        Inertia::flash('toast', ['type' => 'success', 'message' => $on ? 'Сім’ї вашого сервера бачать ваші ранги, ставки й статут як шаблон.' : 'Шаблон більше не показується.']);

        return back();
    }
}
