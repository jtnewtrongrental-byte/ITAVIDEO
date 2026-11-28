<?php
declare(strict_types=1);

namespace ItaMeet\Support;

final class RealtimeClient
{
    public static function post(string $path, array $payload): bool
    {
        $url = rtrim(Config::get('REALTIME_INTERNAL_URL', 'http://127.0.0.1:3001'), '/') . $path;
        $body = json_encode($payload, JSON_UNESCAPED_SLASHES);
        if ($body === false) {
            return false;
        }
        $ch = curl_init($url);
        if ($ch === false) {
            return false;
        }
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT_MS => 400,
            CURLOPT_TIMEOUT_MS => 900,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json',
                'X-Service-Key: ' . Config::get('REALTIME_SERVICE_KEY'),
            ],
        ]);
        $result = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if ($result === false || $status >= 400) {
            error_log('[ITA Meet] realtime notify failed: ' . $path . ' status=' . $status . ' result=' . substr((string) $result, 0, 200));
            return false;
        }
        return true;
    }
}
