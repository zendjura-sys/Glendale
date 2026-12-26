<?php

namespace App\Jobs;

use App\Models\ChatExport;
use App\Notifications\AccountNotice;
use App\Services\Chat\ChatExporter;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\Log;
use Throwable;

/** Збирає листування у файл і каже людині, коли він готовий. */
class BuildChatExport implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 1;

    public int $timeout = 1800;

    public function __construct(public readonly int $exportId) {}

    public function handle(ChatExporter $exporter): void
    {
        $export = ChatExport::query()->with(['user', 'conversation'])->find($this->exportId);
        if ($export === null || $export->status !== 'pending') {
            return;
        }
        try {
            $exporter->build($export);
            $export->user?->notify(new AccountNotice('chat_export', null, 'Листування збережено', 'Файл можна завантажити протягом доби.', '/messages/'.$export->conversation_id.'?save=1'));
        } catch (Throwable $e) {
            $this->failed($e);
        }
    }

    public function failed(?Throwable $e): void
    {
        ChatExport::query()->whereKey($this->exportId)->where('status', 'pending')->update(['status' => 'failed']);
        Log::warning('chat_export.failed', ['export' => $this->exportId, 'error' => $e?->getMessage()]);
    }
}
