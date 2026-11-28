<?php
declare(strict_types=1);

namespace ItaMeet\Support;

use PDO;

final class Auth
{
    private static array|false|null $cachedUser = null;

    public static function user(): ?array
    {
        if (self::$cachedUser !== null) {
            return self::$cachedUser === false ? null : self::$cachedUser;
        }
        $id = (int) ($_SESSION['user_id'] ?? 0);
        if ($id <= 0) {
            self::$cachedUser = false;
            return null;
        }
        $stmt = Database::pdo()->prepare(
            'SELECT id, email, display_name, avatar_path, role, status, timezone, created_at, last_login_at
             FROM users WHERE id = ? LIMIT 1'
        );
        $stmt->execute([$id]);
        $user = $stmt->fetch();
        if (!$user || $user['status'] !== 'active') {
            unset($_SESSION['user_id']);
            self::$cachedUser = false;
            return null;
        }
        return self::$cachedUser = $user;
    }

    public static function id(): ?int
    {
        $user = self::user();
        return $user ? (int) $user['id'] : null;
    }

    public static function forgetCache(): void
    {
        self::$cachedUser = null;
    }

    public static function requireUser(): array
    {
        $user = self::user();
        if (!$user) {
            throw new ApiException('unauthenticated', 'Sign in to continue.', 401);
        }
        return $user;
    }

    public static function requireAdmin(): array
    {
        $user = self::requireUser();
        if ($user['role'] !== 'admin') {
            throw new ApiException('forbidden', 'Administrator access is required.', 403);
        }
        return $user;
    }

    public static function isAdmin(): bool
    {
        $user = self::user();
        return $user !== null && $user['role'] === 'admin';
    }

    public static function login(array $user): void
    {
        session_regenerate_id(true);
        $_SESSION['user_id'] = (int) $user['id'];
        $_SESSION['login_at'] = time();
        self::$cachedUser = null;
        Database::pdo()->prepare('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?')->execute([(int) $user['id']]);
    }

    public static function logout(): void
    {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'] ?? '', (bool) ($params['secure'] ?? false), (bool) ($params['httponly'] ?? true));
        }
        session_destroy();
        self::$cachedUser = null;
    }

    public static function setGuestParticipant(int $meetingId, int $participantId): void
    {
        $_SESSION['guest_participants'][(string) $meetingId] = $participantId;
    }

    public static function guestParticipantId(int $meetingId): ?int
    {
        $id = (int) ($_SESSION['guest_participants'][(string) $meetingId] ?? 0);
        return $id > 0 ? $id : null;
    }

    public static function participantForMeeting(int $meetingId): ?array
    {
        $pdo = Database::pdo();
        $user = self::user();
        if ($user) {
            $stmt = $pdo->prepare(
                'SELECT * FROM meeting_participants
                 WHERE meeting_id = ? AND user_id = ? AND status IN ("waiting","admitted","joined")
                 ORDER BY id DESC LIMIT 1'
            );
            $stmt->execute([$meetingId, (int) $user['id']]);
            $row = $stmt->fetch();
            if ($row) {
                return $row;
            }
        }
        $guestId = self::guestParticipantId($meetingId);
        if ($guestId !== null) {
            $stmt = $pdo->prepare(
                'SELECT * FROM meeting_participants
                 WHERE id = ? AND meeting_id = ? AND user_id IS NULL AND status IN ("waiting","admitted","joined")
                 LIMIT 1'
            );
            $stmt->execute([$guestId, $meetingId]);
            $row = $stmt->fetch();
            if ($row) {
                return $row;
            }
        }
        return null;
    }

    public static function isHost(array $meeting): bool
    {
        return self::id() !== null && (int) $meeting['host_id'] === self::id();
    }

    public static function isCohost(int $meetingId): bool
    {
        $id = self::id();
        if ($id === null) {
            return false;
        }
        $stmt = Database::pdo()->prepare('SELECT 1 FROM meeting_cohosts WHERE meeting_id = ? AND user_id = ? LIMIT 1');
        $stmt->execute([$meetingId, $id]);
        return (bool) $stmt->fetchColumn();
    }

    public static function roleForMeeting(array $meeting): string
    {
        if (self::isHost($meeting)) {
            return 'host';
        }
        if (self::isCohost((int) $meeting['id'])) {
            return 'cohost';
        }
        return 'participant';
    }

    public static function publicUser(array $user): array
    {
        return [
            'id' => (int) $user['id'],
            'email' => $user['email'],
            'display_name' => $user['display_name'],
            'avatar_url' => $user['avatar_path'] ? Config::appUrl('api/files/avatar/' . (int) $user['id']) : null,
            'role' => $user['role'],
            'timezone' => $user['timezone'],
            'created_at' => $user['created_at'],
        ];
    }

    public static function audit(?int $userId, string $action, ?string $targetType = null, ?int $targetId = null, ?array $meta = null): void
    {
        try {
            $stmt = Database::pdo()->prepare(
                'INSERT INTO audit_log (user_id, action, target_type, target_id, meta_json, ip_hash)
                 VALUES (?, ?, ?, ?, ?, ?)'
            );
            $stmt->execute([
                $userId,
                $action,
                $targetType,
                $targetId,
                $meta !== null ? json_encode($meta, JSON_UNESCAPED_SLASHES) : null,
                Request::ipHash(),
            ]);
        } catch (\Throwable) {
            // Auditing must never break the request path.
        }
    }
}
