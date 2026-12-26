<?php

namespace App\Services\Profile;

use App\Models\Friendship;
use App\Models\User;

/**
 * «Як мене бачать»: власник відкриває свою сторінку очима гостя, учасника, друга чи близького друга.
 *
 * Своїх правил приватності тут немає: замість глядача підставляється людина, якої немає в базі, і сторінку
 * збирають ті самі перевірки, що й для справжньої. Звідси лише відповідь на «чи вони друзі» й «чи близькі».
 */
class ProfilePreview
{
    public const GUEST = 'guest';

    public const MEMBER = 'member';

    public const FRIEND = 'friend';

    public const CLOSE = 'close';

    public const KINDS = [self::GUEST, self::MEMBER, self::FRIEND, self::CLOSE];

    /** Номери, яких у базі не буває: за ними не знайдеться ні блокування, ні позначок, ні записів. */
    private const IDS = [self::MEMBER => PHP_INT_MAX - 1, self::FRIEND => PHP_INT_MAX - 2, self::CLOSE => PHP_INT_MAX - 3];

    /** Глядач для перегляду; null — гість. */
    public static function viewer(string $kind, User $owner): ?User
    {
        if ($kind === self::GUEST) {
            return null;
        }
        // Щойно зареєстрована доросла людина: свій режим сайту вона ще не міняла, підлітком не є.
        $viewer = (new User)->forceFill([
            'id' => self::IDS[$kind],
            'username' => 'preview',
            'first_name' => 'Preview',
            'last_name' => '',
            'name' => 'Preview',
            'role' => User::ROLE_USER,
            'created_at' => now(),
        ]);
        $viewer->previewOwnerId = in_array($kind, [self::FRIEND, self::CLOSE], true) ? $owner->id : null;
        $viewer->previewClose = $kind === self::CLOSE;

        return $viewer;
    }

    public static function isPreview(?User $viewer): bool
    {
        return $viewer !== null && in_array($viewer->id, self::IDS, true);
    }

    /** Дружба людини з перегляду: у базі її немає, тож складаємо в пам’яті. */
    public static function friendship(User $a, User $b): ?Friendship
    {
        [$viewer, $owner] = self::isPreview($a) ? [$a, $b] : [$b, $a];
        if ($viewer->previewOwnerId !== $owner->id) {
            return null;
        }

        return (new Friendship)->forceFill([
            'requester_id' => $viewer->id,
            'addressee_id' => $owner->id,
            'status' => Friendship::ACCEPTED,
            'accepted_at' => now(),
        ]);
    }
}
