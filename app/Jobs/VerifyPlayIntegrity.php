<?php

namespace App\Jobs;

use App\Models\User;
use App\Services\Antispam\PlayIntegrity;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Перевірка токена Play Integrity після входу чи реєстрації. Одна спроба: повторне розшифрування Google знецінює. */
class VerifyPlayIntegrity implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 30;

    public function __construct(public readonly int $userId, public readonly string $token, public readonly string $requestHash, public readonly int $receivedAt) {}

    public function handle(PlayIntegrity $integrity): void
    {
        $user = User::query()->find($this->userId);
        if ($user !== null) {
            // Збій зв’язку з Google — просто без сигналу.
            rescue(fn () => $integrity->verify($user, $this->token, $this->requestHash, $this->receivedAt), report: false);
        }
    }
}
