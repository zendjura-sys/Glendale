<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use LogicException;

/**
 * Незмінний журнал адміністративних дій сім’ї.
 *
 * @property int $id
 * @property int $family_id
 * @property int|null $actor_user_id
 * @property int|null $actor_member_id
 * @property int|null $target_member_id
 * @property string $action
 * @property array<string, mixed>|null $details
 * @property string|null $ip
 * @property Carbon $created_at
 * @property-read User|null $actorUser
 * @property-read FamilyMember|null $actor
 * @property-read FamilyMember|null $target
 */
#[Fillable(['family_id', 'actor_user_id', 'actor_member_id', 'target_member_id', 'action', 'details', 'ip', 'created_at'])]
class FamilyAuditLog extends Model
{
    public const UPDATED_AT = null;

    public const ACTIONS = [
        'FAMILY_CREATE' => 'Створення сім’ї',
        'MESSAGE_DELETE' => 'Видалення повідомлення в чаті',
        'BOT_INSTALL' => 'Додавання бота',
        'BOT_REMOVE' => 'Прибирання бота',
        'FAMILY_UPDATE' => 'Зміна профілю сім’ї',
        'FAMILY_STATUS' => 'Зміна статусу платформою',
        'MEMBER_APPLY' => 'Заявка на вступ',
        'MEMBER_ACCEPT' => 'Прийняття в сім’ю',
        'MEMBER_DECLINE' => 'Відхилення заявки',
        'MEMBER_LEAVE' => 'Вихід із сім’ї',
        'MEMBER_KICK' => 'Виключення',
        'MEMBER_UPDATE' => 'Зміна RP-даних',
        'RANK_UPDATE' => 'Зміна рангу',
        'DUTIES_UPDATE' => 'Обов’язки заступника',
        'RANK_TITLES_UPDATE' => 'Назви рангів',
        'PERMISSIONS_UPDATE' => 'Матриця прав',
        'VOICE_ACCESS_UPDATE' => 'Доступ до голосових кімнат',
        'LISTEN_ROOMS_UPDATE' => 'Кімнати «Слухати разом»',
        'RATE_CHANGE' => 'Зміна ставок і налаштувань',
        'REPORT_APPROVE' => 'Схвалення звіту',
        'REPORT_REJECT' => 'Відхилення звіту',
        'MANUAL_BALANCE_EDIT' => 'Ручна зміна балансу',
        'TREASURY_EDIT' => 'Операція з казною',
        'MONEY_CASHOUT' => 'Виплата в грі',
        'CASHOUT_CANCEL' => 'Скасування виплати',
        'SANCTION_ISSUE' => 'Покарання',
        'SANCTION_REVOKE' => 'Зняття покарання',
        'SANCTION_ESCALATE' => 'Автоескалація',
        'WAREHOUSE_ITEM' => 'Зміна позиції складу',
        'WAREHOUSE_ADJUST' => 'Інвентаризація складу',
        'WAREHOUSE_ALERT' => 'Підозріла активність на складі',
        'EVENT_CREATE' => 'Створення події',
        'SHIFT_CREATE' => 'Нова зміна',
        'SHIFT_ASSIGN' => 'Призначення на зміну',
        'SHIFT_CLAIM' => 'Зміну взято',
        'SHIFT_RELEASE' => 'Зміну віддано',
        'SHIFT_DELETE' => 'Зміну видалено',
        'SHIFT_PARTNER_REQUEST' => 'Заявка в напарники',
        'SHIFT_PARTNER_APPROVE' => 'Напарника схвалено',
        'SHIFT_PARTNER_DECLINE' => 'Напарника відхилено',
        'SHIFT_PARTNER_LEAVE' => 'Напарник вийшов зі зміни',
        'SHIFT_SWAP_REQUEST' => 'Шукає заміну на зміну',
        'SHIFT_SWAP_OFFER' => 'Пропозиція підмінити',
        'SHIFT_SWAP_APPROVE' => 'Заміну підтверджено',
        'SHIFT_SWAP_CANCEL' => 'Пошук заміни скасовано',
        'ONBOARDING_UPDATE' => 'Анкету чи чек-лист новачка змінено',
        'GOALS_UPDATE' => 'Тижневі завдання змінено',
        'CHARTER_UPDATE' => 'Статут і тест змінено',
        'CHARTER_RESTORE' => 'Статут відновлено з версії',
        'POLL_CREATE' => 'Голосування створено',
        'POLL_CLOSE' => 'Голосування завершено',
        'ASSET_CREATE' => 'Майно додано',
        'ASSET_ASSIGN' => 'Майно закріплено',
        'ASSET_DELETE' => 'Майно списано',
        'MAP_CREATE' => 'Мапу додано',
        'MAP_UPDATE' => 'Мапу змінено',
        'MAP_DELETE' => 'Мапу видалено',
        'MAP_MARK_DELETE' => 'Мітку прибрано з мапи',
        'RALLY_CALL' => 'Терміновий збір',
        'RALLY_CLOSE' => 'Збір завершено',
        'SHIFT_DONE' => 'Завдання зміни виконано',
        'ALLIANCE_PROPOSE' => 'Пропозиція союзу',
        'ALLIANCE_ACCEPT' => 'Союз укладено',
        'ALLIANCE_DECLINE' => 'Союз відхилено',
        'ALLIANCE_END' => 'Союз розірвано',
        'WAR_DECLARE' => 'Оголошено війну',
        'WAR_END' => 'Війну завершено',
        'WIKI_UPDATE' => 'Сторінку вікі змінено',
        'WIKI_DELETE' => 'Сторінку вікі видалено',
        'SEASON_SHARE' => 'Підсумки сезону надіслано в Discord/Telegram',
        'ONBOARDING_DONE' => 'Новачок пройшов чек-лист',
        'MENTOR_ASSIGN' => 'Призначено наставника',
        'BANK_EXPORT' => 'Вивантаження журналу банку',
        'BACKUP_EXPORT' => 'Резервна копія сім’ї',
        'BACKUP_RESTORE' => 'Відновлення з резервної копії',
        'TEMPLATE_APPLY' => 'Застосовано шаблон сім’ї',
        'TEMPLATE_SHARE' => 'Поділитися шаблоном',
        'PROBATION_START' => 'Призначено випробувальний термін',
        'PROBATION_EXTEND' => 'Випробувальний термін продовжено',
        'PROBATION_PASS' => 'Випробувальний термін пройдено',
        'PROBATION_FAIL' => 'Випробувальний термін не пройдено',
        'ABSENCE_START' => 'Записано відпустку',
        'ABSENCE_END' => 'Відпустка скінчилася',
        'ABSENCE_LIMIT' => 'Змінено строк відпустки',
        'DAILY_DONE' => 'Завдання дня виконано',
        'PROMOTION_RULE' => 'Умови підвищення',
        'TASK_SAVE' => 'Справу додано чи змінено',
        'TASK_DELETE' => 'Справу видалено',
        'DEPUTY_SET' => 'Призначено заступника на час',
        'DEPUTY_END' => 'Доручення завершено',
        'NEWBIE_PROMOTE' => 'Авторанг новачка',
        'EVENT_CLOSE' => 'Підсумок події',
        'WEBHOOKS_UPDATE' => 'Налаштування бота',
        'DIGEST_SENT' => 'Тижневий звіт виплат',
        'BOT_MODERATION' => 'Модерація ботом',
    ];

    protected static function booted(): void
    {
        static::updating(fn () => throw new LogicException('Журнал аудиту не редагується.'));
        static::deleting(fn () => throw new LogicException('Журнал аудиту не видаляється.'));
    }

    protected function casts(): array
    {
        return ['details' => 'array', 'created_at' => 'datetime'];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function actorUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_user_id');
    }

    /**
     * @return BelongsTo<FamilyMember, $this>
     */
    public function actor(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'actor_member_id');
    }

    /**
     * @return BelongsTo<FamilyMember, $this>
     */
    public function target(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'target_member_id');
    }
}
