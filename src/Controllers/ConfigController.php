<?php
declare(strict_types=1);

namespace ItaMeet\Controllers;

use ItaMeet\Support\Auth;
use ItaMeet\Support\Config;
use ItaMeet\Support\Database;
use ItaMeet\Support\Response;
use ItaMeet\Support\Settings;

final class ConfigController
{
    public static function publicConfig(): array
    {
        $settings = Settings::all();
        return [
            'app_name' => 'ITA Meet',
            'site_name' => (string) ($settings['site_name'] ?? 'ITA Meet'),
            'site_tagline' => (string) ($settings['site_tagline'] ?? 'Meet smarter. Together.'),
            'brand_primary' => (string) ($settings['brand_primary'] ?? '#0f766e'),
            'brand_accent' => (string) ($settings['brand_accent'] ?? '#fb7185'),
            'logo_url' => !empty($settings['logo_path']) ? Config::appUrl((string) $settings['logo_path']) : null,
            'allow_registration' => (bool) ($settings['allow_registration'] ?? true),
            'features' => $settings['features'] ?? [],
            'base_url' => Config::appUrl(),
            'realtime_url' => Config::realtimePublicUrl(),
            'authenticated' => Auth::user() !== null,
            'csrf' => \ItaMeet\Support\Csrf::token(),
        ];
    }

    public static function handlePublic(): never
    {
        Response::json(self::publicConfig());
    }

    public static function health(): never
    {
        $checks = [];
        try {
            Database::pdo()->query('SELECT 1');
            $checks['database'] = 'ok';
        } catch (\Throwable $e) {
            $checks['database'] = 'error';
        }
        $checks['storage'] = is_writable(ITA_ROOT . '/storage') ? 'ok' : 'error';
        $checks['apache'] = 'ok';

        $ch = curl_init(Config::get('REALTIME_INTERNAL_URL', 'http://127.0.0.1:3001') . '/health');
        if ($ch !== false) {
            curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT_MS => 800]);
            $body = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            curl_close($ch);
            $checks['realtime'] = $status === 200 ? 'ok' : 'error';
            $checks['realtime_detail'] = $status === 200 ? json_decode((string) $body, true) : null;
        } else {
            $checks['realtime'] = 'error';
        }

        $socket = @fsockopen('127.0.0.1', 7880, $errno, $errstr, 0.6);
        $checks['livekit'] = $socket ? 'ok' : 'error';
        if ($socket) {
            fclose($socket);
        }

        $ok = !in_array('error', $checks, true);
        Response::json(['status' => $ok ? 'ok' : 'degraded', 'checks' => $checks, 'time' => gmdate('c')], $ok ? 200 : 503);
    }
}

