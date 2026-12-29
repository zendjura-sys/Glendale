<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Запис журналу дій керівників спільноти: хто кого прийняв, видалив, змінив роль, правила тощо.
 *
 * @property int $id
 * @property int $community_id
 * @property int|null $actor_id
 * @property string $action
 * @property int|null $target_user_id
 * @property string|null $note
 * @property Carbon|null $created_at
 */
#[Fillable(['community_id', 'actor_id', 'action', 'target_user_id', 'note'])]
class CommunityLog extends Model
{
    public const UPDATED_AT = null;

    /** Назви дій для журналу. */
    public const LABELS = [
        'member.approve' => 'Схвалив заявку',
        'member.decline' => 'Відхилив заявку',
        'member.role' => 'Змінив роль',
        'member.title' => 'Змінив підпис ролі',
        'member.remove' => 'Видалив учасника',
        'post.approve' => 'Схвалив запис',
        'post.reject' => 'Відхилив запис',
        'post.delete' => 'Видалив запис',
        'raid.on' => 'Увімкнув захист від нальоту',
        'raid.off' => 'Вимкнув захист від нальоту',
        'raid.clean' => 'Прибрав людей після нальоту',
        'settings.update' => 'Змінив опис і налаштування',
        'settings.rules' => 'Змінив правила й модерацію',
        'settings.access' => 'Змінив доступ',
        'settings.image' => 'Змінив аватар чи обкладинку',
        'ama.create' => 'Оголосив AMA',
        'ama.status' => 'Змінив стан AMA',
        'ama.answer' => 'Відповів на питання AMA',
        'ama.delete' => 'Прибрав питання AMA',
        'meetup.check_in' => 'Відмітив гостя на зустрічі',
        'meetup.album' => 'Створив альбом зустрічі',
        'role.create' => 'Створив роль',
        'role.update' => 'Змінив права ролі',
        'role.delete' => 'Видалив роль',
        'discord.import' => 'Переніс сервер Discord',
        'partner.request' => 'Запропонував партнерство',
        'partner.accept' => 'Прийняв партнерство',
        'partner.remove' => 'Розірвав партнерство',
        'bot.moderation' => 'Модерація ботом',
        'bot.install' => 'Додав бота',
        'bot.remove' => 'Прибрав бота',
        'message.delete' => 'Видалив повідомлення',
        'member.block' => 'Додав до чорного списку',
        'member.unblock' => 'Прибрав із чорного списку',
        'channel.create' => 'Створив канал',
        'channel.update' => 'Змінив канал',
        'channel.delete' => 'Видалив канал',
        'channel.role_pick' => 'Надіслав вибір ролей',
        'topic.pin' => 'Закріпив або відкріпив тему',
        'topic.lock' => 'Закрив або відкрив тему',
        'topic.delete' => 'Видалив тему',
        'topic.reply_delete' => 'Видалив відповідь у темі',
        'template.apply' => 'Створив спільноту за шаблоном',
        'category.create' => 'Створив категорію каналів',
        'category.update' => 'Перейменував категорію',
        'category.delete' => 'Видалив категорію',
        'event.create' => 'Створив подію',
        'event.delete' => 'Видалив подію',
        'wiki.delete' => 'Видалив сторінку вікі',
        'wiki.revert' => 'Повернув версію вікі',
        'file.add' => 'Додав файл',
        'file.update' => 'Оновив файл',
        'file.delete' => 'Видалив файл',
        'file.close' => 'Закрив файл',
        'file.open' => 'Відкрив файл',
        'file.settings' => 'Змінив доступ до файлів',
        'file.block' => 'Забрав доступ до файлів',
        'file.unblock' => 'Повернув доступ до файлів',
        'points.grant' => 'Змінив бали учаснику',
        'stickers.add' => 'Додав стікери',
        'stickers.remove' => 'Прибрав стікер',
    ];

    /** Групи дій для фільтра журналу: назва → префікси дій. */
    public const GROUPS = [
        'members' => ['label' => 'Учасники й ролі', 'prefixes' => ['member.', 'role.', 'points.', 'raid.']],
        'content' => ['label' => 'Повідомлення й записи', 'prefixes' => ['message.', 'post.', 'wiki.', 'ama.', 'file.']],
        'channels' => ['label' => 'Канали', 'prefixes' => ['channel.', 'category.', 'stickers.', 'topic.', 'template.']],
        'bots' => ['label' => 'Боти', 'prefixes' => ['bot.']],
        'events' => ['label' => 'Події', 'prefixes' => ['event.', 'meetup.']],
        'settings' => ['label' => 'Налаштування', 'prefixes' => ['settings.', 'partner.', 'discord.']],
    ];

    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }

    /** @return BelongsTo<User, $this> */
    public function target(): BelongsTo
    {
        return $this->belongsTo(User::class, 'target_user_id');
    }

    public static function record(Community $community, ?User $actor, string $action, ?User $target = null, ?string $note = null): void
    {
        self::query()->create([
            'community_id' => $community->id,
            'actor_id' => $actor?->id,
            'action' => $action,
            'target_user_id' => $target?->id,
            'note' => $note === null ? null : mb_substr($note, 0, 300),
        ]);
    }
}
