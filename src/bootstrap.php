<?php
declare(strict_types=1);

use ItaMeet\Support\ApiException;
use ItaMeet\Support\Config;
use ItaMeet\Support\Env;
use ItaMeet\Support\Response;

define('ITA_ROOT', dirname(__DIR__));

spl_autoload_register(static function (string $class): void {
    $prefix = 'ItaMeet\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }
    $relative = substr($class, strlen($prefix));
    $path = ITA_ROOT . '/src/' . str_replace('\\', '/', $relative) . '.php';
    if (is_file($path)) {
        require_once $path;
    }
});

Env::load(ITA_ROOT . '/.env');
Config::init(ITA_ROOT);

date_default_timezone_set('UTC');
error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');
$logDir = ITA_ROOT . '/storage/logs';
if (is_dir($logDir) && is_writable($logDir)) {
    ini_set('error_log', $logDir . '/php-error.log');
}

if (PHP_SAPI !== 'cli' && session_status() !== PHP_SESSION_ACTIVE) {
    ini_set('session.use_strict_mode', '1');
    ini_set('session.cookie_httponly', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('ITAMEET_SESS');
    $basePath = Config::basePath() !== '' ? Config::basePath() : '/';
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => $basePath,
        'domain' => '',
        'secure' => Config::isHttps(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

if (PHP_SAPI !== 'cli') {
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(self), microphone=(self), display-capture=(self), fullscreen=(self), picture-in-picture=(self)');
    header('Cross-Origin-Opener-Policy: same-origin');
    if (Config::isHttps()) {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }
    $nonce = base64_encode(random_bytes(18));
    $GLOBALS['ita_csp_nonce'] = $nonce;
    $connect = "'self'";
    $origins = Config::cspOrigins();
    if ($origins !== '') {
        $connect .= ' ' . $origins;
    }
    $csp = "default-src 'self'; "
        . "script-src 'self' 'nonce-{$nonce}' 'wasm-unsafe-eval'; "
        . "style-src 'self' 'unsafe-inline'; "
        . "img-src 'self' data: blob:; "
        . "media-src 'self' data: blob:; "
        . "font-src 'self' data:; "
        . "connect-src {$connect}; "
        . "worker-src 'self' blob:; "
        . "child-src 'self' blob:; "
        . "frame-ancestors 'self'; "
        . "base-uri 'self'; "
        . "form-action 'self'";
    header('Content-Security-Policy: ' . $csp);
}

set_exception_handler(static function (Throwable $e): void {
    if ($e instanceof ApiException) {
        Response::error($e->errorCode, $e->getMessage(), $e->status, $e->details);
    }
    error_log(sprintf(
        "[ITA Meet] %s: %s in %s:%d\n%s",
        $e::class,
        $e->getMessage(),
        $e->getFile(),
        $e->getLine(),
        $e->getTraceAsString()
    ));
    if (Config::isApiRequest()) {
        Response::error('server_error', Config::debug() ? $e->getMessage() : 'Something went wrong on the server.', 500);
    }
    http_response_code(500);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html><body style="font-family:system-ui;padding:3rem;background:#07111f;color:#e5eef7">'
        . '<h1>ITA Meet is temporarily unavailable</h1>'
        . '<p>Check the PHP error log in <code>storage/logs</code>.</p>'
        . '</body></html>';
    exit;
});
