<?php

namespace App\Http\Controllers;

use App\Models\GtaServer;
use App\Services\Servers\ServerPartnerships;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

/** Заявка власника сервера на безкоштовне партнерство й вихід із нього. */
class ServerPartnershipController extends Controller
{
    public function __construct(private readonly ServerPartnerships $partnerships) {}

    public function store(Request $request, GtaServer $server): RedirectResponse
    {
        $data = $request->validate(['message' => ['required', 'string', 'min:20', 'max:1000']], [
            'message.required' => 'Розкажіть про сервер кількома реченнями.',
            'message.min' => 'Розкажіть трохи більше: хоча б 20 символів.',
        ]);
        $this->partnerships->request($server, $request->user(), trim($data['message']));
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Заявку надіслано. Відповідь прийде сповіщенням.']);

        return back();
    }

    public function destroy(Request $request, GtaServer $server): RedirectResponse
    {
        $this->partnerships->withdraw($server, $request->user());
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Готово: заявку або партнерство відкликано.']);

        return back();
    }
}
