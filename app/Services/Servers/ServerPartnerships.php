<?php

namespace App\Services\Servers;

use App\Models\GtaServer;
use App\Models\ServerEvent;
use App\Models\ServerPartnership;
use App\Models\User;
use App\Notifications\AccountNotice;
use App\Services\Moderation\ContentFilter;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Партнерство серверів GTA: безкоштовна угода з власником підтвердженого сервера. Партнер отримує знак,
 * офіційні новини й події від імені адміністрації сервера. Місце в каталозі партнерство не піднімає:
 * за це відповідає лише просування з позначкою «Реклама».
 */
class ServerPartnerships
{
    public function __construct(private readonly Plugins $plugins, private readonly ContentFilter $filter) {}

    /** Чи людина зараз говорить від імені сервера-партнера. */
    public function speaksFor(GtaServer $server, User $user): bool
    {
        return $server->owner_id === $user->id && $server->isPartner();
    }

    public function request(GtaServer $server, User $owner, string $message): ServerPartnership
    {
        $this->ensureOwner($server, $owner);
        abort_unless($server->status === GtaServer::STATUS_PUBLISHED, 404);
        $this->filter->ensureCanPost($owner);
        if ($server->verified_at === null) {
            throw ValidationException::withMessages(['message' => 'Спершу підтвердьте сервер: партнерами стають лише підтверджені.']);
        }

        return DB::transaction(function () use ($server, $owner, $message) {
            GtaServer::query()->whereKey($server->id)->lockForUpdate()->first();
            if ($this->current($server) !== null) {
                throw ValidationException::withMessages(['message' => 'Заявку вже подано або партнерство діє.']);
            }
            $row = new ServerPartnership(['gta_server_id' => $server->id, 'user_id' => $owner->id, 'status' => ServerPartnership::PENDING, 'message' => (string) $this->filter->clean($message)]);
            $this->log($row, $owner, 'requested', null);
            $row->save();

            return $row;
        });
    }

    public function approve(ServerPartnership $row, User $admin, ?string $note): void
    {
        $server = $this->server($row);
        if ($row->status !== ServerPartnership::PENDING) {
            throw ValidationException::withMessages(['note' => 'Цю заявку вже розглянуто.']);
        }
        if ($server->verified_at === null || $server->owner_id !== $row->user_id) {
            throw ValidationException::withMessages(['note' => 'Сервер більше не підтверджений або змінився власник. Відхиліть заявку з поясненням.']);
        }
        DB::transaction(function () use ($row, $server, $admin, $note) {
            $this->decide($row, $admin, ServerPartnership::ACTIVE, 'approved', $note);
            $server->forceFill(['partner_since' => now()])->save();
        });
        $this->notify($row, $admin, "Сервер «{$server->name}» тепер партнер GameCon", $note ?: 'Знак партнера вже на сторінці. Додавайте офіційні новини й події.');
    }

    public function reject(ServerPartnership $row, User $admin, string $note): void
    {
        if ($row->status !== ServerPartnership::PENDING) {
            throw ValidationException::withMessages(['note' => 'Цю заявку вже розглянуто.']);
        }
        $this->decide($row, $admin, ServerPartnership::REJECTED, 'rejected', $note);
        $this->notify($row, $admin, "Партнерство сервера «{$this->server($row)->name}» не підтверджено", $note);
    }

    public function revoke(ServerPartnership $row, User $admin, string $note): void
    {
        if ($row->status !== ServerPartnership::ACTIVE) {
            throw ValidationException::withMessages(['note' => 'Партнерство вже не діє.']);
        }
        $this->end($row, $admin, ServerPartnership::REVOKED, 'revoked', $note);
        $this->notify($row, $admin, "Партнерство сервера «{$this->server($row)->name}» завершено", $note);
    }

    /** Власник відкликає заявку або сам виходить із партнерства. */
    public function withdraw(GtaServer $server, User $owner): void
    {
        $this->ensureOwner($server, $owner);
        $row = $this->current($server) ?? abort(404);
        $this->end($row, $owner, ServerPartnership::WITHDRAWN, 'withdrawn', null);
    }

    /** Новий власник домовляється сам: знак і заявка попереднього власника не переходять. */
    public function ownerChanged(GtaServer $server, User $by): void
    {
        $row = $this->current($server);
        if ($row !== null && $row->user_id !== $server->owner_id) {
            $this->end($row, $by, ServerPartnership::REVOKED, 'revoked', 'Змінився власник сервера.');
        }
    }

    /**
     * Вкладка «Партнерство» в кабінеті сервера; null — вимкнено.
     *
     * @return array<string, mixed>|null
     */
    public function card(GtaServer $server, User $viewer): ?array
    {
        if (! $this->plugins->on('server_partners')) {
            return null;
        }
        $row = ServerPartnership::query()->where('gta_server_id', $server->id)->latest('id')->first();

        return [
            'is_owner' => $server->owner_id === $viewer->id,
            'verified' => $server->verified_at !== null,
            'active' => $server->isPartner(),
            'since' => $server->isPartner() ? $server->partner_since?->toIso8601String() : null,
            'application' => $row === null ? null : [
                'status' => $row->status,
                'message' => $row->message,
                'review_note' => $row->review_note,
                'created_at' => $row->created_at->toIso8601String(),
                'reviewed_at' => $row->reviewed_at?->toIso8601String(),
            ],
        ];
    }

    private function current(GtaServer $server): ?ServerPartnership
    {
        return ServerPartnership::query()->where('gta_server_id', $server->id)
            ->whereIn('status', [ServerPartnership::PENDING, ServerPartnership::ACTIVE])->latest('id')->first();
    }

    private function end(ServerPartnership $row, User $by, string $status, string $action, ?string $note): void
    {
        DB::transaction(function () use ($row, $by, $status, $action, $note) {
            if ($row->status === ServerPartnership::ACTIVE) {
                $this->server($row)->forceFill(['partner_since' => null])->save();
                // Щотижневі події від імені сервера далі самі не створюються.
                ServerEvent::query()->where('gta_server_id', $row->gta_server_id)->where('source', ServerEvent::SOURCE_PARTNER)->update(['repeat' => null]);
            }
            $this->decide($row, $by, $status, $action, $note);
        });
    }

    private function decide(ServerPartnership $row, User $by, string $status, string $action, ?string $note): void
    {
        $row->fill(['status' => $status, 'review_note' => $note, 'reviewed_by' => $by->id, 'reviewed_at' => now()]);
        $this->log($row, $by, $action, $note);
        $row->save();
    }

    private function log(ServerPartnership $row, User $by, string $action, ?string $note): void
    {
        $row->history = [...($row->history ?? []), ['at' => now()->toIso8601String(), 'action' => $action, 'by' => $by->name, 'note' => $note]];
        Log::info("admin: server partnership {$action}", ['server' => $row->gta_server_id, 'partnership' => $row->id, 'by' => $by->id, 'note' => $note]);
    }

    private function notify(ServerPartnership $row, User $admin, string $title, string $text): void
    {
        $row->loadMissing('user')->user?->notify(new AccountNotice('verification', $admin, $title, $text, '/servers/'.$this->server($row)->slug));
    }

    private function server(ServerPartnership $row): GtaServer
    {
        $server = $row->loadMissing('server')->server;
        abort_if($server === null, 404, 'Сервер видалено.');

        return $server;
    }

    private function ensureOwner(GtaServer $server, User $user): void
    {
        $this->plugins->ensure('server_partners');
        abort_unless($server->owner_id === $user->id, 403, 'Партнерство оформлює власник сервера.');
    }
}
