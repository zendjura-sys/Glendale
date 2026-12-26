<?php

namespace App\Services\Chat;

use App\Jobs\BuildChatExport;
use App\Models\ChatExport;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\MessageAttachment;
use App\Models\User;
use App\Services\MessengerPresenter;
use App\Support\ImageMemory;
use App\Support\UserTime;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Intervention\Image\Drivers\Gd\Driver;
use Intervention\Image\Encoders\WebpEncoder;
use Intervention\Image\ImageManager;
use RuntimeException;
use Throwable;

/**
 * «Зберегти листування»: один файл HTML за вибрані дні, що відкривається без мережі.
 * Лише те, що людина бачить у чаті: без видаленого, зникаючого, відкладеного й «на один перегляд».
 */
class ChatExporter
{
    public const PLUGIN = 'chat_save';

    public const PER_DAY = 3;

    /** Більше фото — і файл уже не відкриється на телефоні: решта позначається рядком. */
    public const PHOTO_BYTES = 60_000_000;

    private const CHUNK = 500;

    /** @var array<int, string> ім’я людини в цьому чаті (у сімейному — ігрове) */
    private array $names = [];

    public function __construct(private readonly MessengerPresenter $presenter) {}

    public function left(User $user): int
    {
        return max(0, self::PER_DAY - ChatExport::query()->where('user_id', $user->id)->where('status', '!=', 'failed')->where('created_at', '>', now()->subDay())->count());
    }

    public function request(User $user, Conversation $conversation, string $from, string $to, bool $photos): ChatExport
    {
        $export = Cache::lock('chat-export:'.$user->id, 10)->block(5, function () use ($user, $conversation, $from, $to, $photos) {
            abort_if($this->left($user) === 0, 429, 'Зберегти листування можна тричі на добу. Спробуйте завтра.');

            return ChatExport::query()->create(['user_id' => $user->id, 'conversation_id' => $conversation->id, 'from_day' => $from, 'to_day' => $to, 'timezone' => UserTime::zone($user), 'photos' => $photos, 'status' => 'pending']);
        });
        BuildChatExport::dispatch($export->id);

        return $export;
    }

    public function build(ChatExport $export): void
    {
        $user = $export->user;
        $conversation = $export->conversation;
        // Поки файл чекав черги, людина могла вийти з групи.
        if ($user === null || $conversation === null || $conversation->participantFor($user) === null) {
            throw new RuntimeException('Чат уже недоступний');
        }
        $disk = Storage::disk('local');
        $disk->makeDirectory('chat-exports');
        $path = 'chat-exports/'.$export->id.'-'.bin2hex(random_bytes(12)).'.html';
        $file = fopen($disk->path($path), 'wb') ?: throw new RuntimeException('Не вдалося створити файл');
        try {
            $count = $this->write($file, $export, $conversation, $user);
        } catch (Throwable $e) {
            fclose($file);
            $disk->delete($path);
            throw $e;
        }
        fclose($file);
        $export->update(['status' => 'ready', 'path' => $path, 'size' => (int) $disk->size($path), 'messages_count' => $count, 'expires_at' => now()->addHours(ChatExport::HOURS)]);
    }

    /** Файл живе добу; рядок без файлу лишається ще тиждень, щоб рахувати ліміт. */
    public function prune(): void
    {
        ChatExport::query()->whereNotNull('path')->where('expires_at', '<', now())->each(function (ChatExport $export) {
            Storage::disk('local')->delete((string) $export->path);
            $export->update(['path' => null, 'status' => 'expired']);
        });
        ChatExport::query()->whereNull('path')->where('created_at', '<', now()->subWeek())->delete();
    }

    /**
     * @param  resource  $file
     */
    private function write($file, ChatExport $export, Conversation $conversation, User $user): int
    {
        $this->names = [];
        $title = $this->title($conversation, $user);
        $days = $export->from_day->format('d.m.Y').' — '.$export->to_day->format('d.m.Y');
        fwrite($file, $this->head($title));
        fwrite($file, '<header><h1>'.e($title).'</h1><p>'.e($days).' · збережено: '.e($user->name).'</p></header><main>');
        $count = 0;
        $day = null;
        $photoBytes = 0;
        $this->messages($export, $conversation)->chunkById(self::CHUNK, function (Collection $messages) use ($file, $export, $user, &$count, &$day, &$photoBytes) {
            foreach ($messages as $message) {
                $at = CarbonImmutable::instance($message->created_at)->setTimezone($export->timezone);
                if ($day !== $at->format('d.m.Y')) {
                    $day = $at->format('d.m.Y');
                    fwrite($file, '<h2>'.$day.'</h2>');
                }
                fwrite($file, $this->row($message, $at->format('H:i'), $user, $export->photos, $photoBytes));
                $count++;
            }
        });
        fwrite($file, ($count === 0 ? '<p class="s">За ці дні повідомлень немає.</p>' : '').'</main></body></html>');

        return $count;
    }

    /**
     * @return Builder<Message>
     */
    private function messages(ChatExport $export, Conversation $conversation): Builder
    {
        $from = CarbonImmutable::parse($export->from_day->format('Y-m-d'), $export->timezone);
        $to = CarbonImmutable::parse($export->to_day->format('Y-m-d'), $export->timezone)->addDay();

        return Message::query()->where('conversation_id', $conversation->id)
            ->where('created_at', '>=', $from->utc())->where('created_at', '<', $to->utc())
            ->where(fn (Builder $q) => $q->whereNull('publish_at')->orWhere('publish_at', '<=', now()))
            // Зникаючі не зберігаємо зовсім, навіть ті, що ще видно.
            ->whereNull('expires_at')
            ->whereDoesntHave('attachments', fn (Builder $q) => $q->whereNotNull('meta->view_once'))
            // Відповідь бота «видно лише вам» і незакінчене «бот думає…».
            ->whereNull('meta->ephemeral')->whereNull('meta->loading')
            ->with(['user', 'attachments', 'replyTo.user', 'replyTo.attachments']);
    }

    private function row(Message $message, string $time, User $viewer, bool $photos, int &$photoBytes): string
    {
        if ($message->type === Message::TYPE_SYSTEM) {
            return '<p class="s">'.e((string) $message->body).'</p>';
        }
        $body = '';
        if ($message->thread_root_id !== null) {
            $body .= '<q>у гілці</q>';
        }
        $reply = $message->replyTo;
        if ($reply !== null && ! $reply->trashed() && $reply->expires_at === null && ! $reply->attachments->contains(fn (MessageAttachment $a) => (bool) ($a->meta['view_once'] ?? false))) {
            $body .= '<q>'.e($this->name($reply).': '.mb_substr($this->presenter->preview($reply), 0, 160)).'</q>';
        }
        $body .= $this->text($message);
        foreach ($message->attachments as $attachment) {
            $body .= $this->attachment($attachment, $photos, $photoBytes);
        }

        return '<article'.($message->user_id === $viewer->id ? ' class="me"' : '').'><b>'.e($this->name($message)).'</b> <time>'.$time.($message->edited_at !== null ? ' · змінено' : '').'</time>'.$body.'</article>';
    }

    private function name(Message $message): string
    {
        if ($message->user !== null) {
            return $this->names[$message->user->id] ??= (string) ($this->presenter->author($message->conversation_id, $message->user)['name'] ?? $message->user->name);
        }

        return (string) ($message->meta['guest']['name'] ?? $message->meta['bot']['name'] ?? 'Видалений акаунт');
    }

    private function text(Message $message): string
    {
        $text = trim((string) $message->body);
        $label = match ($message->type) {
            Message::TYPE_TEXT => $text === '' && $message->attachments->isEmpty() ? $this->presenter->preview($message) : null,
            Message::TYPE_POLL => 'Опитування',
            Message::TYPE_TIME_POLL => 'Коли всім зручно',
            Message::TYPE_CALL_PLAN => 'Запланований дзвінок',
            Message::TYPE_VOICE, Message::TYPE_VIDEO_NOTE => null,
            default => $this->presenter->preview($message),
        };
        $html = $label === null ? '' : '<em>'.e($label).'</em>';
        if ($text !== '' && $text !== $label) {
            $html .= '<p>'.nl2br($this->links(e($text)), false).'</p>';
        }
        $options = $message->type === Message::TYPE_POLL ? ($message->meta['poll']['options'] ?? null) : null;
        if (is_array($options)) {
            $html .= '<ul>'.implode('', array_map(fn ($o) => '<li>'.e(is_array($o) ? (string) ($o['label'] ?? $o['text'] ?? '') : (string) $o).'</li>', $options)).'</ul>';
        }

        return $html;
    }

    /** Адреси в уже екранованому тексті стають посиланнями; лапок і кутів у ньому бути не може. */
    private function links(string $escaped): string
    {
        return (string) preg_replace('~https?://[^\s<>"]+~iu', '<a href="$0" rel="noopener noreferrer nofollow" target="_blank">$0</a>', $escaped);
    }

    private function attachment(MessageAttachment $attachment, bool $photos, int &$photoBytes): string
    {
        $length = $attachment->duration ? ' · '.intdiv($attachment->duration, 60).':'.str_pad((string) ($attachment->duration % 60), 2, '0', STR_PAD_LEFT) : '';
        if ($attachment->type === MessageAttachment::TYPE_IMAGE) {
            if (! $photos) {
                return '<em>Фото</em>';
            }
            $bytes = $photoBytes < self::PHOTO_BYTES ? $this->photo($attachment) : null;
            if ($bytes === null) {
                return '<em>Фото не вмістилося у файл</em>';
            }
            $photoBytes += strlen($bytes);

            return '<img alt="Фото" loading="lazy" src="data:image/webp;base64,'.base64_encode($bytes).'">';
        }
        if ($attachment->type === MessageAttachment::TYPE_VOICE) {
            $said = trim((string) ($attachment->meta['transcript'] ?? ''));

            return '<em>Голосове повідомлення'.$length.'</em>'.($said !== '' ? '<p>'.e($said).'</p>' : '');
        }

        return '<em>'.($attachment->type === MessageAttachment::TYPE_VIDEO_NOTE ? 'Відеоповідомлення'.$length : 'Файл: '.e((string) $attachment->name)).'</em>';
    }

    private function photo(MessageAttachment $attachment): ?string
    {
        $disk = Storage::disk($attachment->disk);
        try {
            if (! $disk->exists($attachment->path) || ! ImageMemory::fitsFile($disk->path($attachment->path))) {
                return null;
            }

            return (string) ImageManager::usingDriver(Driver::class)->decodePath($disk->path($attachment->path))->scaleDown(width: 1280, height: 1600)->encode(new WebpEncoder(quality: 74));
        } catch (Throwable) {
            return null;
        }
    }

    private function title(Conversation $conversation, User $user): string
    {
        if ($conversation->isGroup()) {
            return (string) $conversation->title;
        }

        return $conversation->participants()->where('user_id', '!=', $user->id)->with('user')->first()->user->name ?? 'Видалений акаунт';
    }

    private function head(string $title): string
    {
        // Файл відкривають із диска: жодних скриптів і мережі, картинки лише вбудовані.
        return '<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'.e($title).' — GameCon</title><style>'
            .':root{color-scheme:light dark;--bg:#f3f3f1;--card:#fff;--me:#e4ebfb;--text:#17181a;--soft:#5f6368}@media(prefers-color-scheme:dark){:root{--bg:#121315;--card:#1f2124;--me:#26324d;--text:#f1f1f0;--soft:#a5a8ad}}'
            .'body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,sans-serif}header,main{max-width:760px;margin:0 auto;padding:20px 16px}h1{margin:0;font-size:24px}header p,time,em,.s{color:var(--soft)}header p{margin:4px 0 0}h2{margin:24px 0 10px;text-align:center;font-size:14px;color:var(--soft)}'
            .'article{max-width:85%;width:fit-content;margin:0 0 8px;padding:10px 14px;border-radius:16px;background:var(--card);overflow-wrap:anywhere;content-visibility:auto;contain-intrinsic-size:auto 60px}.me{margin-left:auto;background:var(--me)}article p{margin:2px 0 0}time{font-size:12px}em,q{display:block;font-size:14px;font-style:normal}q{margin:4px 0;opacity:.75;quotes:none}q:before,q:after{content:""}'
            .'.s{text-align:center;font-size:13px}img{display:block;max-width:100%;height:auto;margin-top:8px;border-radius:12px}ul{margin:4px 0;padding-left:20px}a{color:inherit}@media print{article{content-visibility:visible}}</style></head><body>';
    }
}
