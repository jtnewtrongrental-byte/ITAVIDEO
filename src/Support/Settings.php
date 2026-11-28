<?php
declare(strict_types=1);

namespace ItaMeet\Support;

final class Settings
{
    private static ?array $cache = null;

    private const DEFAULTS = [
        'site_name' => 'ITA Meet',
        'site_tagline' => 'Meet smarter. Together.',
        'brand_primary' => '#0f766e',
        'brand_accent' => '#fb7185',
        'logo_path' => null,
        'allow_registration' => true,
        'default_waiting_room' => true,
        'default_max_participants' => 50,
        'recording_enabled' => true,
        'retention_days' => 30,
        'mail_driver' => 'log',
        'features' => [
            'whiteboard' => true,
            'polls' => true,
            'qa' => true,
            'captions' => true,
            'breakout' => true,
            'backgrounds' => true,
            'recording' => true,
        ],
    ];

    public static function all(): array
    {
        if (self::$cache !== null) {
            return self::$cache;
        }
        $settings = self::DEFAULTS;
        try {
            $rows = Database::pdo()->query('SELECT setting_key, value_json FROM settings')->fetchAll();
            foreach ($rows as $row) {
                $decoded = json_decode((string) $row['value_json'], true);
                $settings[$row['setting_key']] = json_last_error() === JSON_ERROR_NONE ? $decoded : $row['value_json'];
            }
        } catch (\Throwable) {
            // Use defaults when the database is not ready.
        }
        return self::$cache = $settings;
    }

    public static function get(string $key, mixed $default = null): mixed
    {
        $all = self::all();
        return $all[$key] ?? $default;
    }

    public static function set(string $key, mixed $value): void
    {
        $stmt = Database::pdo()->prepare(
            'INSERT INTO settings (setting_key, value_json) VALUES (?, ?)
             ON DUPLICATE KEY UPDATE value_json = VALUES(value_json)'
        );
        $stmt->execute([$key, json_encode($value, JSON_UNESCAPED_SLASHES)]);
        self::$cache = null;
    }

    public static function reset(): void
    {
        self::$cache = null;
    }
}
