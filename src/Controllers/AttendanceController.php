<?php
declare(strict_types=1);

namespace ItaMeet\Controllers;

use ItaMeet\Services\MeetingService;
use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Database;
use ItaMeet\Support\Response;

final class AttendanceController
{
    public static function index(array $params): never
    {
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        self::requireHostOrAdmin($meeting);
        $rows = self::rows((int) $meeting['id']);
        Response::json(['attendance' => $rows, 'meeting' => (new MeetingService())->publicMeeting($meeting)]);
    }

    public static function csv(array $params): never
    {
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        self::requireHostOrAdmin($meeting);
        $rows = self::rows((int) $meeting['id']);
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="attendance-' . $meeting['code'] . '.csv"');
        $out = fopen('php://output', 'w');
        fputcsv($out, ['Name', 'Role', 'Status', 'Joined', 'Left', 'Seconds', 'Sessions']);
        foreach ($rows as $row) {
            fputcsv($out, [
                $row['display_name'], $row['role'], $row['status'], $row['first_joined_at'],
                $row['last_left_at'], $row['seconds'], $row['sessions'],
            ]);
        }
        fclose($out);
        exit;
    }

    public static function transcript(array $params): never
    {
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        self::requireHostOrAdmin($meeting);
        $stmt = Database::pdo()->prepare('SELECT speaker_name, text, start_ms FROM captions WHERE meeting_id = ? ORDER BY id ASC');
        $stmt->execute([(int) $meeting['id']]);
        $lines = [];
        foreach ($stmt->fetchAll() as $row) {
            $seconds = (int) floor(((int) $row['start_ms']) / 1000);
            $lines[] = sprintf('[%02d:%02d] %s: %s', intdiv($seconds, 60), $seconds % 60, $row['speaker_name'], $row['text']);
        }
        header('Content-Type: text/plain; charset=utf-8');
        header('Content-Disposition: attachment; filename="transcript-' . $meeting['code'] . '.txt"');
        echo implode("\n", $lines);
        exit;
    }

    private static function rows(int $meetingId): array
    {
        $stmt = Database::pdo()->prepare(
            'SELECT p.id, p.display_name, p.role, p.status,
                    MIN(a.joined_at) AS first_joined_at,
                    MAX(a.left_at) AS last_left_at,
                    COALESCE(SUM(TIMESTAMPDIFF(SECOND, a.joined_at, COALESCE(a.left_at, UTC_TIMESTAMP()))), 0) AS seconds,
                    COUNT(a.id) AS sessions
             FROM meeting_participants p
             LEFT JOIN attendance a ON a.participant_id = p.id
             WHERE p.meeting_id = ?
             GROUP BY p.id, p.display_name, p.role, p.status
             ORDER BY first_joined_at ASC, p.id ASC'
        );
        $stmt->execute([$meetingId]);
        return array_map(static fn (array $row): array => [
            'participant_id' => (int) $row['id'],
            'display_name' => $row['display_name'],
            'role' => $row['role'],
            'status' => $row['status'],
            'first_joined_at' => $row['first_joined_at'],
            'last_left_at' => $row['last_left_at'],
            'seconds' => (int) $row['seconds'],
            'sessions' => (int) $row['sessions'],
        ], $stmt->fetchAll());
    }

    private static function requireHostOrAdmin(array $meeting): void
    {
        $user = Auth::user();
        if (!Auth::isHost($meeting) && (!$user || $user['role'] !== 'admin')) {
            throw new ApiException('forbidden', 'Only the host can view attendance.', 403);
        }
    }
}

