<?php
declare(strict_types=1);

namespace ItaMeet\Support;

final class RateLimiter
{
    public static function hit(string $bucket, string $identifier, int $limit, int $windowSeconds): void
    {
        $pdo = Database::pdo();
        $identifier = substr($identifier, 0, 160);
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare('SELECT window_start, count FROM rate_limits WHERE bucket = ? AND identifier = ? FOR UPDATE');
            $stmt->execute([$bucket, $identifier]);
            $row = $stmt->fetch();
            $now = time();
            if (!$row) {
                $insert = $pdo->prepare('INSERT INTO rate_limits (bucket, identifier, window_start, count) VALUES (?, ?, UTC_TIMESTAMP(), 1)');
                $insert->execute([$bucket, $identifier]);
                $count = 1;
            } else {
                $started = strtotime((string) $row['window_start'] . ' UTC');
                if ($started === false || $now - $started >= $windowSeconds) {
                    $update = $pdo->prepare('UPDATE rate_limits SET window_start = UTC_TIMESTAMP(), count = 1 WHERE bucket = ? AND identifier = ?');
                    $update->execute([$bucket, $identifier]);
                    $count = 1;
                } else {
                    $count = (int) $row['count'] + 1;
                    $update = $pdo->prepare('UPDATE rate_limits SET count = ? WHERE bucket = ? AND identifier = ?');
                    $update->execute([$count, $bucket, $identifier]);
                }
            }
            $pdo->commit();
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }

        if ($count > $limit) {
            throw new ApiException('rate_limited', 'Too many attempts. Please wait a moment and try again.', 429);
        }

        if (random_int(1, 100) === 1) {
            try {
                $pdo->exec('DELETE FROM rate_limits WHERE window_start < UTC_TIMESTAMP() - INTERVAL 1 DAY');
            } catch (\Throwable) {
            }
        }
    }
}
