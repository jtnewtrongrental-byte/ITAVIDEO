<?php
declare(strict_types=1);

namespace ItaMeet\Controllers;

use ItaMeet\Services\MeetingService;
use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Config;
use ItaMeet\Support\Database;
use ItaMeet\Support\Request;
use ItaMeet\Support\Response;
use ItaMeet\Support\Settings;

final class RecordingController
{
    public static function create(): never
    {
        $meetingId = Request::int('meeting_id');
        $meeting = (new MeetingService())->requireMeeting($meetingId);
        if (!Auth::isHost($meeting)) {
            throw new ApiException('forbidden', 'Only the host can record.', 403);
        }
        if (!$meeting['allow_recording'] || !(bool) Settings::get('recording_enabled', true)) {
            throw new ApiException('recording_disabled', 'Recording is disabled for this meeting.', 403);
        }
        $filename = 'rec_' . bin2hex(random_bytes(16)) . '.webm';
        $pdo = Database::pdo();
        $stmt = $pdo->prepare(
            'INSERT INTO recordings (meeting_id, host_id, filename, mime, status, started_at) VALUES (?, ?, ?, "video/webm", "recording", UTC_TIMESTAMP())'
        );
        $stmt->execute([$meetingId, (int) Auth::id(), $filename]);
        $id = (int) $pdo->lastInsertId();
        Auth::audit(Auth::id(), 'recording.started', 'recording', $id, ['meeting_id' => $meetingId]);
        Response::json(['recording' => ['id' => $id, 'filename' => $filename, 'status' => 'recording']], 201);
    }

    public static function chunk(array $params): never
    {
        $id = (int) $params['id'];
        $recording = self::requireRecording($id, true);
        if (!in_array($recording['status'], ['recording', 'uploading'], true)) {
            throw new ApiException('recording_closed', 'This recording is already closed.', 409);
        }
        $path = self::partPath((string) $recording['filename']);
        $dir = dirname($path);
        if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
            throw new ApiException('storage_error', 'Could not open recording storage.', 500);
        }
        $index = max(0, (int) ($_GET['index'] ?? 0));
        $raw = file_get_contents('php://input');
        if ($raw === false) {
            throw new ApiException('upload_failed', 'Could not read the recording chunk.', 422);
        }
        $max = Config::int('RECORDING_MAX_BYTES', 2147483648);
        $existing = is_file($path) ? (int) filesize($path) : 0;
        if ($index > 0 && $existing + strlen($raw) > $max) {
            throw new ApiException('recording_too_large', 'Recording storage limit reached.', 413);
        }
        $handle = fopen($path, $index === 0 ? 'wb' : 'ab');
        if ($handle === false) {
            throw new ApiException('storage_error', 'Could not write the recording chunk.', 500);
        }
        if (!flock($handle, LOCK_EX)) {
            fclose($handle);
            throw new ApiException('storage_error', 'Could not lock the recording file.', 500);
        }
        $written = fwrite($handle, $raw);
        fflush($handle);
        flock($handle, LOCK_UN);
        fclose($handle);
        if ($written === false) {
            throw new ApiException('storage_error', 'Could not write the recording chunk.', 500);
        }
        $size = (int) filesize($path);
        Database::pdo()->prepare('UPDATE recordings SET status = "uploading", size = ? WHERE id = ?')->execute([$size, $id]);
        Response::json(['ok' => true, 'size' => $size]);
    }

    public static function complete(array $params): never
    {
        $id = (int) $params['id'];
        $recording = self::requireRecording($id, true);
        $part = self::partPath((string) $recording['filename']);
        $final = self::finalPath((string) $recording['filename']);
        if (!is_file($part) || filesize($part) === 0) {
            Database::pdo()->prepare('UPDATE recordings SET status = "failed", ended_at = UTC_TIMESTAMP() WHERE id = ?')->execute([$id]);
            throw new ApiException('recording_empty', 'No recording data was received.', 422);
        }
        $duration = max(0, (int) (Request::raw('duration_sec') ?? 0));
        if (!rename($part, $final)) {
            throw new ApiException('storage_error', 'Could not finalize the recording.', 500);
        }
        $size = (int) filesize($final);
        Database::pdo()->prepare(
            'UPDATE recordings SET status = "ready", size = ?, duration_sec = ?, ended_at = UTC_TIMESTAMP() WHERE id = ?'
        )->execute([$size, $duration, $id]);
        Auth::audit(Auth::id(), 'recording.completed', 'recording', $id, ['size' => $size, 'duration_sec' => $duration]);
        Response::json(['recording' => ['id' => $id, 'status' => 'ready', 'size' => $size, 'duration_sec' => $duration]]);
    }

    public static function index(): never
    {
        $user = Auth::requireUser();
        $admin = $user['role'] === 'admin';
        $sql = 'SELECT r.*, m.title AS meeting_title, m.code AS meeting_code, u.display_name AS host_name
                FROM recordings r JOIN meetings m ON m.id = r.meeting_id JOIN users u ON u.id = r.host_id';
        $params = [];
        if (!$admin) {
            $sql .= ' WHERE r.host_id = ?';
            $params[] = (int) $user['id'];
        }
        $sql .= ' ORDER BY r.id DESC LIMIT 100';
        $stmt = Database::pdo()->prepare($sql);
        $stmt->execute($params);
        $recordings = array_map(static fn (array $row): array => [
            'id' => (int) $row['id'],
            'meeting_id' => (int) $row['meeting_id'],
            'meeting_title' => $row['meeting_title'],
            'meeting_code' => $row['meeting_code'],
            'host_name' => $row['host_name'],
            'size' => (int) $row['size'],
            'duration_sec' => (int) $row['duration_sec'],
            'status' => $row['status'],
            'started_at' => $row['started_at'],
            'ended_at' => $row['ended_at'],
            'download_url' => Config::appUrl('api/recordings/' . (int) $row['id'] . '/download'),
        ], $stmt->fetchAll());
        Response::json(['recordings' => $recordings]);
    }

    public static function download(array $params): never
    {
        $recording = self::requireRecording((int) $params['id'], false);
        if ($recording['status'] !== 'ready') {
            throw new ApiException('not_ready', 'This recording is not ready yet.', 409);
        }
        $path = self::finalPath((string) $recording['filename']);
        if (!is_file($path)) {
            throw new ApiException('file_not_found', 'Recording file is missing.', 404);
        }
        header('Content-Type: video/webm');
        header('Content-Length: ' . filesize($path));
        header('Content-Disposition: attachment; filename="ita-meet-' . (int) $recording['id'] . '.webm"');
        header('X-Content-Type-Options: nosniff');
        readfile($path);
        exit;
    }

    public static function delete(array $params): never
    {
        $recording = self::requireRecording((int) $params['id'], false);
        $path = self::finalPath((string) $recording['filename']);
        if (is_file($path)) {
            unlink($path);
        }
        $part = self::partPath((string) $recording['filename']);
        if (is_file($part)) {
            unlink($part);
        }
        Database::pdo()->prepare('DELETE FROM recordings WHERE id = ?')->execute([(int) $recording['id']]);
        Response::json(['ok' => true]);
    }

    private static function requireRecording(int $id, bool $mustBeHost): array
    {
        $stmt = Database::pdo()->prepare('SELECT * FROM recordings WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $recording = $stmt->fetch();
        if (!$recording) {
            throw new ApiException('recording_not_found', 'Recording not found.', 404);
        }
        $user = Auth::requireUser();
        if ($user['role'] !== 'admin' && (int) $recording['host_id'] !== (int) $user['id']) {
            throw new ApiException('forbidden', 'You do not have access to this recording.', 403);
        }
        if ($mustBeHost && (int) $recording['host_id'] !== (int) $user['id']) {
            throw new ApiException('forbidden', 'Only the recording host can do that.', 403);
        }
        return $recording;
    }

    private static function partPath(string $filename): string
    {
        return ITA_ROOT . '/storage/recordings/' . basename($filename) . '.part';
    }

    private static function finalPath(string $filename): string
    {
        return ITA_ROOT . '/storage/recordings/' . basename($filename);
    }
}

