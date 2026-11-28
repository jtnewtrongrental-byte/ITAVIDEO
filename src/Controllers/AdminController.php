<?php
declare(strict_types=1);

namespace ItaMeet\Controllers;

use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Config;
use ItaMeet\Support\Database;
use ItaMeet\Support\Request;
use ItaMeet\Support\Response;
use ItaMeet\Support\Settings;

final class AdminController
{
    public static function overview(): never
    {
        Auth::requireAdmin();
        $pdo = Database::pdo();
        $counts = $pdo->query(
            'SELECT
              (SELECT COUNT(*) FROM users) AS users,
              (SELECT COUNT(*) FROM users WHERE status = "active") AS active_users,
              (SELECT COUNT(*) FROM meetings) AS meetings,
              (SELECT COUNT(*) FROM meetings WHERE status = "live") AS live_meetings,
              (SELECT COUNT(*) FROM recordings WHERE status = "ready") AS recordings,
              (SELECT COALESCE(SUM(size),0) FROM recordings WHERE status = "ready") AS recording_bytes,
              (SELECT COALESCE(SUM(GREATEST(0, TIMESTAMPDIFF(SECOND, joined_at, COALESCE(left_at, UTC_TIMESTAMP())))),0) FROM attendance) AS meeting_seconds'
        )->fetch();
        $series = [];
        for ($i = 13; $i >= 0; $i--) {
            $day = gmdate('Y-m-d', strtotime("-$i days"));
            $series[$day] = ['day' => $day, 'meetings' => 0, 'participants' => 0];
        }
        $meetingRows = $pdo->query('SELECT DATE(created_at) AS day, COUNT(*) AS total FROM meetings WHERE created_at >= UTC_TIMESTAMP() - INTERVAL 14 DAY GROUP BY DATE(created_at)')->fetchAll();
        foreach ($meetingRows as $row) {
            if (isset($series[$row['day']])) {
                $series[$row['day']]['meetings'] = (int) $row['total'];
            }
        }
        $participantRows = $pdo->query('SELECT DATE(created_at) AS day, COUNT(*) AS total FROM meeting_participants WHERE created_at >= UTC_TIMESTAMP() - INTERVAL 14 DAY GROUP BY DATE(created_at)')->fetchAll();
        foreach ($participantRows as $row) {
            if (isset($series[$row['day']])) {
                $series[$row['day']]['participants'] = (int) $row['total'];
            }
        }
        $live = self::liveStats();
        Response::json([
            'counts' => [
                'users' => (int) $counts['users'],
                'active_users' => (int) $counts['active_users'],
                'meetings' => (int) $counts['meetings'],
                'live_meetings' => (int) $counts['live_meetings'],
                'recordings' => (int) $counts['recordings'],
                'recording_bytes' => (int) $counts['recording_bytes'],
                'meeting_minutes' => (int) round(((int) $counts['meeting_seconds']) / 60),
            ],
            'series' => array_values($series),
            'live' => $live,
            'settings' => self::publicSettings(),
        ]);
    }

    public static function users(): never
    {
        Auth::requireAdmin();
        $query = trim((string) ($_GET['q'] ?? ''));
        $sql = 'SELECT id, email, display_name, role, status, timezone, created_at, last_login_at FROM users';
        $params = [];
        if ($query !== '') {
            $sql .= ' WHERE email LIKE ? OR display_name LIKE ?';
            $params = ['%' . $query . '%', '%' . $query . '%'];
        }
        $sql .= ' ORDER BY id DESC LIMIT 200';
        $stmt = Database::pdo()->prepare($sql);
        $stmt->execute($params);
        Response::json(['users' => $stmt->fetchAll()]);
    }

    public static function updateUser(array $params): never
    {
        $admin = Auth::requireAdmin();
        $id = (int) $params['id'];
        $stmt = Database::pdo()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $user = $stmt->fetch();
        if (!$user) {
            throw new ApiException('user_not_found', 'User not found.', 404);
        }
        $body = Request::json();
        $fields = [];
        $values = [];
        if (array_key_exists('role', $body)) {
            $role = $body['role'] === 'admin' ? 'admin' : 'user';
            if ($id === (int) $admin['id'] && $role !== 'admin') {
                throw new ApiException('last_admin', 'You cannot remove your own administrator role.', 422);
            }
            if ($role !== 'admin' && $user['role'] === 'admin') {
                $admins = (int) Database::pdo()->query('SELECT COUNT(*) FROM users WHERE role = "admin" AND status = "active"')->fetchColumn();
                if ($admins <= 1) {
                    throw new ApiException('last_admin', 'At least one active administrator is required.', 422);
                }
            }
            $fields[] = 'role = ?';
            $values[] = $role;
        }
        if (array_key_exists('status', $body)) {
            $status = $body['status'] === 'disabled' ? 'disabled' : 'active';
            if ($id === (int) $admin['id'] && $status !== 'active') {
                throw new ApiException('self_disable', 'You cannot disable your own account.', 422);
            }
            $fields[] = 'status = ?';
            $values[] = $status;
        }
        if ($fields !== []) {
            $values[] = $id;
            Database::pdo()->prepare('UPDATE users SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($values);
            Auth::audit((int) $admin['id'], 'admin.user_updated', 'user', $id, ['fields' => array_keys($body)]);
        }
        Response::json(['ok' => true]);
    }

    public static function resetUserPassword(array $params): never
    {
        $admin = Auth::requireAdmin();
        $id = (int) $params['id'];
        $stmt = Database::pdo()->prepare('SELECT id, email FROM users WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $user = $stmt->fetch();
        if (!$user) {
            throw new ApiException('user_not_found', 'User not found.', 404);
        }
        $token = bin2hex(random_bytes(32));
        $pdo = Database::pdo();
        $pdo->prepare('UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL')->execute([$id]);
        $pdo->prepare('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 1 HOUR)')
            ->execute([$id, hash('sha256', $token)]);
        $url = Config::appUrl('reset-password?token=' . $token);
        $pdo->prepare('INSERT INTO mail_outbox (to_email, subject, body) VALUES (?, ?, ?)')
            ->execute([$user['email'], 'Reset your ITA Meet password', "Open this link within one hour:\n\n" . $url]);
        Auth::audit((int) $admin['id'], 'admin.password_reset_link', 'user', $id);
        Response::json(['reset_url' => $url]);
    }

    public static function meetings(): never
    {
        Auth::requireAdmin();
        $stmt = Database::pdo()->query(
            'SELECT m.id, m.code, m.title, m.status, m.type, m.start_at, m.ended_at, m.created_at,
                    u.display_name AS host_name,
                    (SELECT COUNT(*) FROM meeting_participants p WHERE p.meeting_id = m.id) AS participants
             FROM meetings m JOIN users u ON u.id = m.host_id
             ORDER BY m.id DESC LIMIT 200'
        );
        Response::json(['meetings' => $stmt->fetchAll()]);
    }

    public static function forceEnd(array $params): never
    {
        $admin = Auth::requireAdmin();
        $meetingId = (int) $params['id'];
        $stmt = Database::pdo()->prepare('SELECT * FROM meetings WHERE id = ? LIMIT 1');
        $stmt->execute([$meetingId]);
        $meeting = $stmt->fetch();
        if (!$meeting) {
            throw new ApiException('meeting_not_found', 'Meeting not found.', 404);
        }
        Database::pdo()->prepare('UPDATE meetings SET status = "ended", ended_at = UTC_TIMESTAMP(), locked = 1 WHERE id = ?')->execute([$meetingId]);
        Database::pdo()->prepare('UPDATE meeting_participants SET status = "left", left_at = COALESCE(left_at, UTC_TIMESTAMP()) WHERE meeting_id = ? AND status IN ("waiting","admitted","joined")')->execute([$meetingId]);
        \ItaMeet\Support\RealtimeClient::post('/internal/admin/end', ['meeting_id' => $meetingId]);
        Auth::audit((int) $admin['id'], 'admin.meeting_ended', 'meeting', $meetingId);
        Response::json(['ok' => true]);
    }

    public static function live(): never
    {
        Auth::requireAdmin();
        Response::json(['live' => self::liveStats()]);
    }

    public static function settings(): never
    {
        Auth::requireAdmin();
        Response::json(['settings' => self::publicSettings()]);
    }

    public static function updateSettings(): never
    {
        $admin = Auth::requireAdmin();
        $body = Request::json();
        $allowed = ['site_name', 'site_tagline', 'brand_primary', 'brand_accent', 'allow_registration', 'default_waiting_room', 'default_max_participants', 'recording_enabled', 'retention_days', 'mail_driver', 'features'];
        $updated = [];
        foreach ($allowed as $key) {
            if (!array_key_exists($key, $body)) {
                continue;
            }
            $value = $body[$key];
            if (in_array($key, ['brand_primary', 'brand_accent'], true)) {
                if (!is_string($value) || !preg_match('/^#[0-9a-f]{6}$/i', $value)) {
                    throw new ApiException('validation_failed', 'Brand colors must be six-digit hex values.', 422, [$key => 'invalid']);
                }
            } elseif ($key === 'site_name') {
                $value = mb_substr(trim((string) $value), 0, 60);
            } elseif ($key === 'site_tagline') {
                $value = mb_substr(trim((string) $value), 0, 120);
            } elseif ($key === 'default_max_participants') {
                $value = max(2, min(100, (int) $value));
            } elseif ($key === 'retention_days') {
                $value = max(1, min(3650, (int) $value));
            } elseif ($key === 'features') {
                $value = array_intersect_key((array) $value, array_flip(['whiteboard', 'polls', 'qa', 'captions', 'breakout', 'backgrounds', 'recording']));
                $value = array_map('boolval', $value);
            } elseif (in_array($key, ['allow_registration', 'default_waiting_room', 'recording_enabled'], true)) {
                $value = (bool) $value;
            } elseif ($key === 'mail_driver') {
                $value = 'log';
            }
            Settings::set($key, $value);
            $updated[] = $key;
        }
        Auth::audit((int) $admin['id'], 'admin.settings_updated', 'settings', null, ['keys' => $updated]);
        Response::json(['settings' => self::publicSettings()]);
    }

    public static function audit(): never
    {
        Auth::requireAdmin();
        $stmt = Database::pdo()->query(
            'SELECT a.id, a.action, a.target_type, a.target_id, a.meta_json, a.created_at, u.display_name AS actor
             FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 200'
        );
        Response::json(['audit' => $stmt->fetchAll()]);
    }

    public static function outbox(): never
    {
        Auth::requireAdmin();
        $stmt = Database::pdo()->query('SELECT id, to_email, subject, status, created_at, sent_at FROM mail_outbox ORDER BY id DESC LIMIT 100');
        Response::json(['outbox' => $stmt->fetchAll()]);
    }

    private static function publicSettings(): array
    {
        $all = Settings::all();
        return [
            'site_name' => $all['site_name'] ?? 'ITA Meet',
            'site_tagline' => $all['site_tagline'] ?? '',
            'brand_primary' => $all['brand_primary'] ?? '#0f766e',
            'brand_accent' => $all['brand_accent'] ?? '#fb7185',
            'allow_registration' => (bool) ($all['allow_registration'] ?? true),
            'default_waiting_room' => (bool) ($all['default_waiting_room'] ?? true),
            'default_max_participants' => (int) ($all['default_max_participants'] ?? 50),
            'recording_enabled' => (bool) ($all['recording_enabled'] ?? true),
            'retention_days' => (int) ($all['retention_days'] ?? 30),
            'mail_driver' => $all['mail_driver'] ?? 'log',
            'features' => $all['features'] ?? [],
        ];
    }

    private static function liveStats(): array
    {
        $url = rtrim(Config::get('REALTIME_INTERNAL_URL', 'http://127.0.0.1:3001'), '/') . '/internal/stats';
        $ch = curl_init($url);
        if ($ch === false) {
            return ['rooms' => [], 'available' => false];
        }
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT_MS => 1500,
            CURLOPT_HTTPHEADER => ['X-Service-Key: ' . Config::get('REALTIME_SERVICE_KEY')],
        ]);
        $body = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if ($body === false || $status !== 200) {
            return ['rooms' => [], 'available' => false];
        }
        $data = json_decode((string) $body, true);
        $rooms = array_values(array_filter($data['rooms'] ?? [], static fn (array $room): bool => (int) ($room['num_participants'] ?? 0) > 0));
        return ['rooms' => $rooms, 'available' => true, 'counts' => $data['counts'] ?? []];
    }
}
