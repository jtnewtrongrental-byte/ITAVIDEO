<?php
declare(strict_types=1);

namespace ItaMeet\Support;

final class Jwt
{
    public static function encode(array $payload, string $secret): string
    {
        $header = ['alg' => 'HS256', 'typ' => 'JWT'];
        $segments = [
            self::b64(json_encode($header, JSON_UNESCAPED_SLASHES)),
            self::b64(json_encode($payload, JSON_UNESCAPED_SLASHES)),
        ];
        $signature = hash_hmac('sha256', implode('.', $segments), $secret, true);
        $segments[] = self::b64($signature);
        return implode('.', $segments);
    }

    public static function decode(string $token, string $secret): ?array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            return null;
        }
        [$header64, $payload64, $signature64] = $parts;
        $expected = self::b64(hash_hmac('sha256', $header64 . '.' . $payload64, $secret, true));
        if (!hash_equals($expected, $signature64)) {
            return null;
        }
        $header = json_decode(self::unb64($header64), true);
        $payload = json_decode(self::unb64($payload64), true);
        if (!is_array($header) || !is_array($payload) || ($header['alg'] ?? '') !== 'HS256') {
            return null;
        }
        $now = time();
        if (isset($payload['nbf']) && $now + 5 < (int) $payload['nbf']) {
            return null;
        }
        if (isset($payload['exp']) && $now - 5 > (int) $payload['exp']) {
            return null;
        }
        return $payload;
    }

    private static function b64(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }

    private static function unb64(string $value): string
    {
        $remainder = strlen($value) % 4;
        if ($remainder > 0) {
            $value .= str_repeat('=', 4 - $remainder);
        }
        return (string) base64_decode(strtr($value, '-_', '+/'), true);
    }
}
