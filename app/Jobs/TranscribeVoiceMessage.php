<?php

namespace App\Jobs;

use App\Models\MessageAttachment;
use App\Services\Ai\AiException;
use App\Services\Ai\SpeechToText;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/** Голосове — у текст у фоні, щоб його можна було знайти пошуком по чату. */
class TranscribeVoiceMessage implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 1;

    public function __construct(public int $attachmentId) {}

    public function handle(SpeechToText $stt): void
    {
        $attachment = MessageAttachment::query()->find($this->attachmentId);
        if ($attachment === null || ! $stt->configured()) {
            return;
        }
        try {
            $stt->transcribe($attachment);
        } catch (AiException) {
            // Без розшифровки голосове просто не знайдеться пошуком.
        }
    }
}
