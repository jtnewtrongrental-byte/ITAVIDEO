<?php
declare(strict_types=1);

namespace ItaMeet\Support;

final class Request
{
    private static ?array $json = null;

    public static function method(): string
    {
        return strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    }

    public static function path(): string
    {
        $path = (string) parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH);
        $base = Config::basePath();
        if ($base !== '' && str_starts_with($path, $base)) {
            $path = substr($path, strlen($base));
        }
        return '/' . ltrim(rawurldecode($path), '/');
    }

    public static function json(): array
    {
        if (self::$json !== null) {
            return self::$json;
        }
        $raw = file_get_contents('php://input');
        if ($raw === false || trim($raw) === '') {
            return self::$json = [];
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            throw new ApiException('invalid_json', 'Request body must be valid JSON.', 400);
        }
        return self::$json = $decoded;
    }

    public static function string(string $key, string $default = ''): string
    {
        $body = self::json();
        $value = $body[$key] ?? $default;
        return is_scalar($value) ? trim((string) $value) : $default;
    }

    public static function raw(string $key, mixed $default = null): mixed
    {
        return self::json()[$key] ?? $default;
    }

    public static function int(string $key, int $default = 0): int
    {
        $value = self::json()[$key] ?? $default;
        return is_numeric($value) ? (int) $value : $default;
    }

    public static function bool(string $key, bool $default = false): bool
    {
        $value = self::json()[$key] ?? $default;
        if (is_bool($value)) {
            return $value;
        }
        return in_array(strtolower((string) $value), ['1', 'true', 'yes', 'on'], true);
    }

    public static function header(string $name): string
    {
        $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
        if (isset($_SERVER[$key])) {
            return (string) $_SERVER[$key];
        }
        if (function_exists('getallheaders')) {
            foreach (getallheaders() as $header => $value) {
                if (strcasecmp($header, $name) === 0) {
                    return (string) $value;
                }
            }
        }
        return '';
    }

    public static function ip(): string
    {
        $forwarded = self::header('X-Forwarded-For');
        if ($forwarded !== '') {
            return trim(explode(',', $forwarded)[0]);
        }
        return (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    }

    public static function ipHash(): string
    {
        return hash('sha256', self::ip() . '|' . Config::get('APP_KEY', 'ita-meet'));
    }

    public static function userAgent(): string
    {
        return substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255);
    }
}
