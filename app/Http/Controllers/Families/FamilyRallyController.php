<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyRally;
use App\Services\Families\FamilyRallies;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Терміновий збір сім’ї. Відповіді — JSON: одна смужка в сім’ї, на мапі й у чаті, на сайті, в застосунку й на ПК. */
class FamilyRallyController extends FamilyBaseController
{
    protected function member(Request $request, Family $family, ?string $permission = null, bool $write = false): FamilyMember
    {
        app(Plugins::class)->ensure('family_rally');

        return parent::member($request, $family, $permission, $write);
    }

    public function show(Request $request, Family $family, FamilyRallies $rallies): JsonResponse
    {
        return response()->json($rallies->state($family, $this->member($request, $family)));
    }

    public function store(Request $request, Family $family, FamilyRallies $rallies): JsonResponse
    {
        $member = $this->member($request, $family, FamilyRallies::PERMISSION, write: true);
        /** @var array{place?: string|null, note?: string|null, mark?: int|string|null} $data */
        $data = $request->validate([
            'place' => ['nullable', 'string', 'max:60'],
            'note' => ['nullable', 'string', 'max:160'],
            'mark' => ['nullable', 'integer'],
        ]);
        $called = $rallies->call($family, $member, $data);

        return response()->json([...$rallies->state($family, $member), 'called' => $called]);
    }

    public function reply(Request $request, Family $family, FamilyRally $rally, FamilyRallies $rallies): JsonResponse
    {
        $member = $this->member($request, $family, write: true);
        abort_unless($rally->family_id === $family->id, 404);
        $request->validate(['going' => ['required', 'boolean']]);
        $rallies->reply($family, $member, $rally, $request->boolean('going'));

        return response()->json($rallies->state($family, $member));
    }

    public function close(Request $request, Family $family, FamilyRally $rally, FamilyRallies $rallies): JsonResponse
    {
        $member = $this->member($request, $family, write: true);
        abort_unless($rally->family_id === $family->id, 404);
        $rallies->close($family, $member, $rally);

        return response()->json($rallies->state($family, $member));
    }
}
