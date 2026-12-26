<?php

namespace App\Http\Controllers;

use App\Models\ChatExport;
use App\Models\Conversation;
use App\Models\User;
use App\Services\Chat\ChatExporter;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** «Зберегти листування»: замовити файл, глянути, чи готовий, завантажити. Лише свої файли. */
class ChatExportController extends Controller
{
    public function __construct(private readonly ChatExporter $exporter, Plugins $plugins)
    {
        $plugins->ensure(ChatExporter::PLUGIN);
    }

    public function index(Request $request, Conversation $conversation): JsonResponse
    {
        return $this->state($this->member($request, $conversation), $conversation);
    }

    public function store(Request $request, Conversation $conversation): JsonResponse
    {
        $user = $this->member($request, $conversation);
        $data = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'photos' => ['required', 'boolean'],
        ], ['to.after_or_equal' => 'Останній день не може бути раніше за перший.']);
        $this->exporter->request($user, $conversation, $data['from'], $data['to'], $request->boolean('photos'));

        return $this->state($user, $conversation);
    }

    public function download(Request $request, ChatExport $export): BinaryFileResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User && $export->user_id === $user->id && $export->downloadable() && $export->conversation?->participantFor($user) !== null, 404);

        return response()->download(Storage::disk('local')->path((string) $export->path), $export->fileName(), ['Content-Type' => 'text/html; charset=utf-8', 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store']);
    }

    private function state(User $user, Conversation $conversation): JsonResponse
    {
        $exports = ChatExport::query()->where('user_id', $user->id)->where('conversation_id', $conversation->id)
            ->where('created_at', '>', now()->subDays(2))->where('status', '!=', 'expired')->latest('id')->limit(ChatExporter::PER_DAY)->get();

        return response()->json(['exports' => $exports->map(fn (ChatExport $e) => $e->toCard())->values(), 'left' => $this->exporter->left($user)]);
    }

    private function member(Request $request, Conversation $conversation): User
    {
        $user = $request->user();
        abort_unless($user instanceof User && $conversation->participantFor($user) !== null, 404);

        return $user;
    }
}
