<?php

namespace App\Services\Protect;

use RuntimeException;

/**
 * Шифрування даних для застосунку його сертифікатом GC ID Protect.
 * Формат — стандартний JWE Compact (RFC 7516): alg RSA-OAEP, enc A256GCM.
 * Розшифрувати можна будь-якою бібліотекою JOSE (jose, python-jose, web-token…) приватним ключем застосунку.
 */
class Jwe
{
    public static function seal(string $certificatePem, string $kid, string $plaintext): string
    {
        $public = openssl_pkey_get_public($certificatePem);
        if ($public === false) {
            throw new RuntimeException('Сертифікат без відкритого ключа.');
        }
        $header = self::b64((string) json_encode(['alg' => 'RSA-OAEP', 'enc' => 'A256GCM', 'kid' => $kid, 'cty' => 'json']));
        $cek = random_bytes(32);
        $iv = random_bytes(12);
        if (! openssl_public_encrypt($cek, $encryptedKey, $public, OPENSSL_PKCS1_OAEP_PADDING)) {
            throw new RuntimeException('Не вдалося зашифрувати ключ.');
        }
        $tag = '';
        $ciphertext = openssl_encrypt($plaintext, 'aes-256-gcm', $cek, OPENSSL_RAW_DATA, $iv, $tag, $header, 16);
        if ($ciphertext === false) {
            throw new RuntimeException('Не вдалося зашифрувати дані.');
        }

        return implode('.', [$header, self::b64($encryptedKey), self::b64($iv), self::b64($ciphertext), self::b64($tag)]);
    }

    /** Розшифрування (для тестів і перевірки розробником у себе). */
    public static function open(string $jwe, string $privateKeyPem): string
    {
        [$header, $key, $iv, $ciphertext, $tag] = array_pad(explode('.', $jwe), 5, '');
        if (! openssl_private_decrypt(self::unb64($key), $cek, $privateKeyPem, OPENSSL_PKCS1_OAEP_PADDING)) {
            throw new RuntimeException('Не вдалося розшифрувати ключ.');
        }
        $plain = openssl_decrypt(self::unb64($ciphertext), 'aes-256-gcm', $cek, OPENSSL_RAW_DATA, self::unb64($iv), self::unb64($tag), $header);
        if ($plain === false) {
            throw new RuntimeException('Дані пошкоджено.');
        }

        return $plain;
    }

    private static function b64(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private static function unb64(string $data): string
    {
        return (string) base64_decode(strtr($data, '-_', '+/'), true);
    }
}
