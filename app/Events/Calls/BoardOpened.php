<?php

namespace App\Events\Calls;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Contracts\Broadcasting\ShouldRescue;

/** У розмові відкрили тактичну дошку — решта учасників бачить запрошення. */
class BoardOpened implements ShouldBroadcastNow, ShouldRescue
{
    /** @param  list<int>  $userIds */
    public function __construct(public int $boardId, public string $by, public array $userIds) {}

    /** @return list<PrivateChannel> */
    public function broadcastOn(): array
    {
        return array_map(fn (int $id) => new PrivateChannel("App.Models.User.{$id}"), $this->userIds);
    }

    public function broadcastAs(): string
    {
        return 'board.opened';
    }

    /** @return array{id: int, by: string} */
    public function broadcastWith(): array
    {
        return ['id' => $this->boardId, 'by' => $this->by];
    }
}
