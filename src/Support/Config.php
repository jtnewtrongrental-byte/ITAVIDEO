<?php
declare(strict_types=1);

namespace ItaMeet\Support;

final class Config
{
    private static string $root = '';
    private static string $basePath = '';

    public static function init(string $root): void
    {
        self::$root = rtrim($root, '/\\');
        $url = self::get('APP_URL', 'http://localhost');
        $path = parse_url($url, PHP_URL_PATH) ?: '';
        self::$basePath = rtrim($path, '/');
    }

    public static function root(string $append = ''): string
    {
        return self::$root . ($append !== '' ? DIRECTORY_SEPARATOR . ltrim($append, '/\\') : '');
    }

    public static function basePath(): string
    {
        return self::$basePath;
    }

    public static function appUrl(string $append = ''): string
    {
        return rtrim(self::get('APP_URL', 'http://localhost'), '/') . ($append !== '' ? '/' . ltrim($append, '/') : '');
    }

    public static function get(string $key, ?string $default = null): string
    {
        $value = Env::get($key);
        if ($value !== null) {
            return $value;
        }
        $environment = getenv($key);
        if ($environment === false) {
            return $default ?? '';
        }
        return (string) $environment;
    }

    public static function int(string $key, int $default = 0): int
    {
        $value = self::get($key);
        return $value === '' ? $default : (int) $value;
    }

    public static function bool(string $key, bool $default = false): bool
    {
        $value = self::get($key);
        if ($value === '') {
            return $default;
        }
        return in_array(strtolower($value), ['1', 'true', 'yes', 'on'], true);
    }

    public static function debug(): bool
    {
        return self::bool('APP_DEBUG', false);
    }

    public static function isHttps(): bool
    {
        if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
            return true;
        }
        $proto = strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
        return $proto === 'https';
    }

    public static function isApiRequest(): bool
    {
        $uri = (string) ($_SERVER['REQUEST_URI'] ?? '');
        return str_contains($uri, self::basePath() . '/api') || str_contains($uri, '/api/');
    }

    public static function livekitPublicUrl(): string
    {
        return rtrim(self::get('LIVEKIT_URL', 'ws://localhost:7880'), '/');
    }

    public static function realtimePublicUrl(): string
    {
        return rtrim(self::get('REALTIME_URL', 'http://localhost:3001'), '/');
    }

    public static function cspOrigins(): string
    {
        $origins = [];
        foreach ([self::livekitPublicUrl(), self::realtimePublicUrl()] as $url) {
            $parts = parse_url($url);
            if (!$parts || empty($parts['host'])) {
                continue;
            }
            $scheme = $parts['scheme'] ?? 'http';
            $host = $parts['host'];
            $port = isset($parts['port']) ? ':' . $parts['port'] : '';
            $origins[] = $scheme . '://' . $host . $port;
            if ($scheme === 'http') {
                $origins[] = 'ws://' . $host . $port;
            } elseif ($scheme === 'https') {
                $origins[] = 'wss://' . $host . $port;
            }
        }
        return implode(' ', array_unique($origins));
    }
}
