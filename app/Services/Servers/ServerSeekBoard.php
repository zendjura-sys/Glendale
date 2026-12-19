<?php

namespace App\Services\Servers;

use App\Models\Clan;
use App\Models\Family;
use App\Models\GtaServer;
use App\Models\ServerSeekPost;
use App\Models\User;
use App\Notifications\ServerCommunityNotice;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Дошка «Шукаємо сервер / бізнес»: сім’я чи клан пише, що шукає, власники серверів відгукуються.
 * Лише оголошення — без оплати й угод на GameCon.
 */
class ServerSeekBoard
{
    /**
     * Від чийого імені людина може писати: сім’ї й клани, якими вона володіє.
     *
     * @return list<array{type: string, id: int, name: string}>
     */
    public function authors(User $user): array
    {
        $families = Family::query()->where('owner_id', $user->id)->get(['id', 'name'])
            ->map(fn (Family $f) => ['type' => 'family', 'id' => $f->id, 'name' => $f->name]);
        $clans = Clan::query()->where('owner_id', $user->id)->get(['id', 'name'])
            ->map(fn (Clan $c) => ['type' => 'clan', 'id' => $c->id, 'name' => $c->name]);

        return array_values([...$families->all(), ...$clans->all()]);
    }

    /**
     * Сервери, від імені яких людина відгукується (ті, що їй належать).
     *
     * @return list<array{id: int, name: string, slug: string}>
     */
    public function servers(User $user): array
    {
        return array_values(GtaServer::query()->where('owner_id', $user->id)->where('status', GtaServer::STATUS_PUBLISHED)->get(['id', 'name', 'slug'])
            ->map(fn (GtaServer $s) => ['id' => $s->id, 'name' => $s->name, 'slug' => $s->slug])->all());
    }

    /**
     * @return array<string, mixed>
     */
    public function board(User $viewer, ?string $kind): array
    {
        $posts = ServerSeekPost::query()->with('user')->where('status', 'open')
            ->when($kind !== null && isset(ServerSeekPost::KINDS[$kind]), fn ($q) => $q->where('kind', $kind))
            ->latest('id')->limit(40)->get();
        $mine = ServerSeekPost::query()->with('user')->where('user_id', $viewer->id)->latest('id')->limit(10)->get();
        $all = $posts->merge($mine)->unique('id');
        $replies = DB::table('server_seek_replies')
            ->leftJoin('gta_servers', 'gta_servers.id', '=', 'server_seek_replies.gta_server_id')
            ->join('users', 'users.id', '=', 'server_seek_replies.user_id')
            ->whereIn('post_id', $all->pluck('id'))->orderBy('server_seek_replies.id')
            ->get(['server_seek_replies.*', 'gta_servers.name as server_name', 'gta_servers.slug as server_slug', 'users.name as user_name', 'users.username'])
            ->groupBy('post_id');
        $authors = $this->authorNames($all);
        $card = fn (ServerSeekPost $p) => [
            'id' => $p->id,
            'kind' => $p->kind,
            'title' => $p->title,
            'body' => $p->body,
            'platform' => $p->platform,
            'status' => $p->status,
            'author' => $authors[$p->owner_type.':'.$p->owner_id] ?? ['name' => $p->user->name, 'href' => '/u/'.$p->user->username, 'type' => $p->owner_type],
            'contact' => ['name' => $p->user->name, 'username' => $p->user->username],
            'mine' => $p->user_id === $viewer->id,
            'created_at' => $p->created_at->toIso8601String(),
            'replies' => array_values(collect($replies->get($p->id, []))->map(fn ($r) => [
                'id' => (int) $r->id,
                'body' => (string) $r->body,
                'server' => $r->server_slug ? ['name' => (string) $r->server_name, 'slug' => (string) $r->server_slug] : null,
                'user' => ['name' => (string) $r->user_name, 'username' => (string) $r->username],
            ])->all()),
        ];

        return [
            'kinds' => ServerSeekPost::KINDS,
            'platforms' => GtaServer::PLATFORMS,
            'posts' => array_values($posts->map($card)->all()),
            'mine' => array_values($mine->map($card)->all()),
            'authors' => $this->authors($viewer),
            'servers' => $this->servers($viewer),
        ];
    }

    /**
     * @param  array{owner_type: string, owner_id: int, kind: string, title: string, body: string, platform?: string|null}  $data
     */
    public function post(User $user, array $data): ServerSeekPost
    {
        app(Plugins::class)->ensure('server_seek');
        $allowed = collect($this->authors($user))->contains(fn (array $a) => $a['type'] === $data['owner_type'] && $a['id'] === $data['owner_id']);
        abort_unless($allowed, 403, 'Оголошення публікує лідер сім’ї чи клану.');
        $this->expect(ServerSeekPost::query()->where('user_id', $user->id)->where('status', 'open')->count() < 3, 'Відкритих оголошень може бути не більше трьох — закрийте старе.');

        return ServerSeekPost::query()->create([...$data, 'user_id' => $user->id, 'title' => trim($data['title']), 'body' => trim($data['body'])]);
    }

    public function reply(ServerSeekPost $post, User $user, int $serverId, string $body): void
    {
        app(Plugins::class)->ensure('server_seek');
        $this->expect($post->status === 'open', 'Оголошення вже закрито.');
        $server = collect($this->servers($user))->firstWhere('id', $serverId);
        abort_if($server === null, 403, 'Відгукуються власники серверів.');
        $this->expect(! DB::table('server_seek_replies')->where('post_id', $post->id)->where('gta_server_id', $serverId)->exists(), 'Ваш сервер уже відгукнувся.');
        DB::table('server_seek_replies')->insert(['post_id' => $post->id, 'user_id' => $user->id, 'gta_server_id' => $serverId, 'body' => Str::limit(trim($body), 500, ''), 'created_at' => now(), 'updated_at' => now()]);
        $post->user->notify(new ServerCommunityNotice("Сервер {$server['name']} відгукнувся на «{$post->title}».", Str::limit($body, 120), '/servers/seek', $user->id));
    }

    public function close(ServerSeekPost $post, User $user): void
    {
        abort_unless($post->user_id === $user->id || $user->isStaff(), 403);
        $post->update(['status' => 'closed']);
    }

    /**
     * @param  iterable<ServerSeekPost>  $posts
     * @return array<string, array{name: string, href: string, type: string}>
     */
    private function authorNames(iterable $posts): array
    {
        $ids = ['family' => [], 'clan' => []];
        foreach ($posts as $p) {
            $ids[$p->owner_type][] = $p->owner_id;
        }
        $out = [];
        foreach (Family::query()->whereIn('id', $ids['family'])->get(['id', 'name', 'slug']) as $f) {
            $out['family:'.$f->id] = ['name' => $f->name, 'href' => '/f/'.$f->slug, 'type' => 'family'];
        }
        foreach (Clan::query()->whereIn('id', $ids['clan'])->get(['id', 'name', 'slug']) as $c) {
            $out['clan:'.$c->id] = ['name' => $c->name, 'href' => '/clans/'.$c->slug, 'type' => 'clan'];
        }

        return $out;
    }

    private function expect(bool $ok, string $message): void
    {
        if (! $ok) {
            throw ValidationException::withMessages(['seek' => $message]);
        }
    }
}
