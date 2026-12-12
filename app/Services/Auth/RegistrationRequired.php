<?php

namespace App\Services\Auth;

/**
 * GC ID: людина прийшла через Google чи Discord уперше — акаунт не створюємо мовчки,
 * а ведемо на «Завершіть реєстрацію GC ID» (нік, ім’я, дата народження, правила).
 */
class RegistrationRequired extends SocialAuthException
{
    public function __construct(public readonly string $token)
    {
        parent::__construct('Завершіть реєстрацію GC ID.');
    }
}
