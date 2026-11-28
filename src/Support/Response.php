<?php
declare(strict_types=1);

namespace ItaMeet\Support;

final class Response
{
    public static function json(mixed $data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store, max-age=0');
        header('X-Content-Type-Options: nosniff');
        echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        exit;
    }

    public static function error(string $code, string $message, int $status = 400, ?array $details = null): never
    {
        $payload = ['error' => ['code' => $code, 'message' => $message]];
        if ($details !== null) {
            $payload['error']['details'] = $details;
        }
        self::json($payload, $status);
    }

    public static function redirect(string $url): never
    {
        header('Location: ' . $url, true, 302);
        exit;
    }
}
