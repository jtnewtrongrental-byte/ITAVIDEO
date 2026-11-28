<?php
declare(strict_types=1);

namespace ItaMeet\Support;

final class Csrf
{
    public static function token(): string
    {
        if (empty($_SESSION['csrf'])) {
            $_SESSION['csrf'] = bin2hex(random_bytes(24));
        }
        return (string) $_SESSION['csrf'];
    }

    public static function requireValid(): void
    {
        $method = Request::method();
        if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
            return;
        }
        $token = Request::header('X-CSRF-Token');
        if ($token === '' && isset($_POST['_csrf'])) {
            $token = (string) $_POST['_csrf'];
        }
        $session = (string) ($_SESSION['csrf'] ?? '');
        if ($session === '' || $token === '' || !hash_equals($session, $token)) {
            throw new ApiException('csrf_failed', 'Your session token expired. Refresh the page and try again.', 422);
        }

        $origin = Request::header('Origin');
        if ($origin !== '') {
            $expectedUrl = parse_url(Config::appUrl());
            $expectedOrigin = ($expectedUrl['scheme'] ?? 'http') . '://' . ($expectedUrl['host'] ?? 'localhost')
                . (isset($expectedUrl['port']) ? ':' . $expectedUrl['port'] : '');
            $actual = rtrim($origin, '/');
            $actualHost = strtolower((string) parse_url($actual, PHP_URL_HOST));
            if (strcasecmp($actual, $expectedOrigin) !== 0 && !in_array($actualHost, ['localhost', '127.0.0.1', '::1'], true)) {
                throw new ApiException('origin_rejected', 'Request origin is not allowed.', 403);
            }
        }
    }
}
