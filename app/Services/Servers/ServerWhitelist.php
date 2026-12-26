<?php

namespace App\Services\Servers;

use App\Models\GtaServer;
use App\Models\ServerWhitelistApp;
use App\Models\User;
use App\Notifications\ServerCommunityNotice;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Вайтлист RP-сервера: власник задає анкету, гравець подає заявку з GameCon-акаунта,
 * адміністрація схвалює чи відхиляє — гравець отримує сповіщення, сервер бачить статус через OAuth.
 */
class ServerWhitelist
{
    public const MAX_QUESTIONS = 10;

    public function __construct(private readonly ServerCommunity $community) {}

    /**
     * @param  list<string>  $questions
     */
    public function configure(GtaServer $server, User $owner, bool $open, array $questions): void
    {
        app(Plugins::class)->ensure('server_whitelist');
        $this->expect($this->community->manages($server, $owner), 'Анкету змінює власник сервера.');
        $questions = array_values(array_filter(array_map(fn ($q) => Str::limit(trim((string) $q), 200, ''), $questions), fn ($q) => $q !== ''));
        $this->expect(! $open || $questions !== [], 'Додайте хоча б одне питання анкети.');
        $server->forceFill(['whitelist_open' => $open, 'whitelist_questions' => array_slice($questions, 0, self::MAX_QUESTIONS)])->save();
    }

    /**
     * @param  list<string>  $answers
     */
    public function apply(GtaServer $server, User $user, string $character, array $answers): ServerWhitelistApp
    {
        app(Plugins::class)->ensure('server_whitelist');
        $this->expect($server->whitelist_open, 'Сервер зараз не приймає заявок у вайтлист.');
        $questions = $server->whitelist_questions ?? [];
        $existing = ServerWhitelistApp::query()->where('gta_server_id', $server->id)->where('user_id', $user->id)->first();
        $this->expect($existing === null || $existing->status === 'rejected', $existing?->status === 'approved' ? 'Ви вже у вайтлисті.' : 'Заявка вже на розгляді.');
        $this->expect($existing === null || $existing->updated_at->lt(now()->subDay()), 'Подати заявку знову можна через добу після відмови.');
        $pairs = [];
        foreach ($questions as $i => $q) {
            $a = Str::limit(trim((string) ($answers[$i] ?? '')), 1500, '');
            $this->expect($a !== '', 'Дайте відповідь на всі питання анкети.');
            $pairs[] = ['q' => $q, 'a' => $a];
        }
        $app = ServerWhitelistApp::query()->updateOrCreate(
            ['gta_server_id' => $server->id, 'user_id' => $user->id],
            ['character_name' => Str::limit(trim($character), 60, ''), 'answers' => $pairs, 'status' => 'pending', 'note' => null, 'decided_by' => null, 'decided_at' => null],
        );
        if ($server->owner_id !== null && $server->owner_id !== $user->id) {
            User::query()->find($server->owner_id)?->notify(new ServerCommunityNotice("Нова заявка у вайтлист: {$app->character_name}", $server->name, $this->manageUrl($server, 'whitelist'), $user->id));
        }

        return $app;
    }

    public function decide(ServerWhitelistApp $app, User $owner, bool $approve, ?string $note): void
    {
        $server = $app->server;
        $this->expect($this->community->manages($server, $owner), 'Заявки розглядає адміністрація сервера.');
        $app->forceFill([
            'status' => $approve ? 'approved' : 'rejected',
            'note' => $note !== null ? Str::limit(trim($note), 300, '') : null,
            'decided_by' => $owner->id,
            'decided_at' => now(),
        ])->save();
        $app->user->notify(new ServerCommunityNotice(
            $approve ? "Вас прийнято у вайтлист {$server->name}" : "Заявку у вайтлист {$server->name} відхилено",
            (string) ($app->note ?? $app->character_name),
            $this->community->url($server, 'whitelist'),
            $owner->id,
        ));
    }

    /** Статус гравця для сервера (OAuth userinfo, перевірка за GC ID). */
    public function status(GtaServer $server, int $userId): ?string
    {
        return ServerWhitelistApp::query()->where('gta_server_id', $server->id)->where('user_id', $userId)->value('status');
    }

    /**
     * Вкладка «Вайтлист» на сторінці сервера: анкета й власна заявка.
     *
     * @return array<string, mixed>
     */
    public function forPlayer(GtaServer $server, User $viewer): array
    {
        $mine = ServerWhitelistApp::query()->where('gta_server_id', $server->id)->where('user_id', $viewer->id)->first();

        return [
            'open' => $server->whitelist_open,
            'questions' => $server->whitelist_questions ?? [],
            'mine' => $mine ? ['status' => $mine->status, 'character_name' => $mine->character_name, 'note' => $mine->note, 'created_at' => $mine->created_at->toIso8601String()] : null,
            'gc_id' => $viewer->id,
        ];
    }

    /**
     * Черга заявок для кабінету власника.
     *
     * @return array<string, mixed>
     */
    public function forManage(GtaServer $server): array
    {
        $apps = ServerWhitelistApp::query()->with('user:id,name,username,avatar_path')->where('gta_server_id', $server->id)
            ->orderByRaw("case when status = 'pending' then 0 else 1 end")->latest('id')->limit(60)->get();

        return [
            'open' => $server->whitelist_open,
            'questions' => $server->whitelist_questions ?? [],
            'pending' => $apps->where('status', 'pending')->count(),
            'apps' => $apps->map(fn (ServerWhitelistApp $a) => [
                'id' => $a->id,
                'character_name' => $a->character_name,
                'answers' => $a->answers,
                'status' => $a->status,
                'note' => $a->note,
                'created_at' => $a->created_at->toIso8601String(),
                'user' => ['id' => $a->user->id, 'name' => $a->user->name, 'username' => $a->user->username, 'avatar_url' => $a->user->avatar_url],
            ])->values()->all(),
        ];
    }

    public function manageUrl(GtaServer $server, string $tab): string
    {
        return '/servers/'.$server->slug.'/manage?tab='.$tab;
    }

    private function expect(bool $ok, string $message): void
    {
        if (! $ok) {
            throw ValidationException::withMessages(['whitelist' => $message]);
        }
    }
}
