<?php

namespace App\Services\Bots;

use App\Events\Messenger\BotEphemeral;
use App\Models\BotCommand;
use App\Models\BotInstall;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;

/**
 * Події месенджера для ботів (як шлюз Discord): MESSAGE_CREATE / UPDATE / DELETE на вебхук бота,
 * автовідповіді конструктора і команди, набрані текстом («/roll 20»).
 */
class BotEvents
{
    public function __construct(private readonly BotHub $hub) {}

    public function created(Conversation $conversation, Message $message, User $author): void
    {
        $installs = $this->hub->installsIn($conversation);
        if ($installs->isEmpty() || ! $this->hub->botSees($conversation)) {
            return;
        }
        $body = (string) $message->body;
        if (str_starts_with($body, '/') && $this->textCommand($conversation, $author, $body)) {
            return;
        }
        foreach ($installs as $install) {
            $app = $install->app;
            // Фільтр слів конструктора видалив повідомлення — іншим ботам його вже не показуємо.
            if (BotBuilder::active($app) && app(BotBuilder::class)->onMessage($app, $install, $conversation, $message, $author)) {
                return;
            }
            $this->emit($install, 'MESSAGE_CREATE', $message);
        }
    }

    public function updated(Message $message): void
    {
        $this->each($message, 'MESSAGE_UPDATE');
    }

    public function deleted(Message $message): void
    {
        $conversation = $message->conversation;
        if ($conversation === null) {
            return;
        }
        foreach ($this->hub->installsIn($conversation) as $install) {
            $target = $this->hub->conversationTarget($conversation);
            $this->hub->emit($install->app, 'MESSAGE_DELETE', array_filter([
                'id' => (string) $message->id,
                'channel_id' => (string) $conversation->id,
                'guild_id' => $target !== null && $target[0] !== 'user' ? BotObjects::guildId($target[0], $target[1]) : null,
            ]));
        }
    }

    private function each(Message $message, string $event): void
    {
        $conversation = $message->conversation;
        if ($conversation === null || $message->user_id === null) {
            return;
        }
        foreach ($this->hub->installsIn($conversation) as $install) {
            $this->emit($install, $event, $message);
        }
    }

    /**
     * Текст повідомлення бот бачить лише з наміром MESSAGE_CONTENT, у ЛС або коли його згадали (як у Discord).
     */
    private function emit(BotInstall $install, string $event, Message $message): void
    {
        $app = $install->app;
        $webhook = $app->webhook_url !== null && in_array($event, $app->webhook_events ?? [], true);
        if (! $webhook && ! app(BotGateway::class)->active($app)) {
            return;
        }
        $object = BotObjects::message($message, $this->hub);
        $mentioned = str_contains(mb_strtolower((string) $message->body), '@'.mb_strtolower($app->botName()));
        if (! $app->bot_message_content && $install->target_type !== 'user' && ! $mentioned) {
            $object['content'] = '';
            $object['embeds'] = [];
        }
        $this->hub->emit($app, $event, $object);
    }

    /** «/назва текст» у звичайному полі — як виклик команди (для клієнтів без меню команд). */
    private function textCommand(Conversation $conversation, User $author, string $body): bool
    {
        if (! preg_match('/^\/([-_\p{Ll}\p{N}]{1,32})(?:\s+(.*))?$/su', $body, $m)) {
            return false;
        }
        $available = app(BotCommandRegistry::class)->available($conversation);
        $found = collect($available)->firstWhere('name', $m[1]);
        if ($found === null) {
            return false;
        }
        $command = BotCommand::query()->whereKey((int) $found['id'])->first();
        if ($command === null) {
            return false;
        }
        rescue(function () use ($conversation, $author, $command, $m) {
            $result = app(BotInteractions::class)->command($author, $conversation, $command, BotCommandRegistry::valuesFromText($command, $m[2] ?? ''));
            if ($result['ephemeral'] !== null) {
                broadcast(new BotEphemeral($author->id, $conversation->id, $result['ephemeral']));
            }
        }, report: false);

        return true;
    }
}
