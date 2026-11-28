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

final class FileController
{
    private const MAX_UPLOAD = 10485760;
    private const ALLOWED = [
        'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif',
        'application/pdf' => 'pdf', 'text/plain' => 'txt', 'text/csv' => 'csv',
        'application/msword' => 'doc',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
        'application/vnd.ms-excel' => 'xls',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' => 'xlsx',
        'application/vnd.ms-powerpoint' => 'ppt',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation' => 'pptx',
        'application/zip' => 'zip',
    ];

    public static function uploadChat(array $params): never
    {
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        $participant = Auth::participantForMeeting((int) $meeting['id']);
        if (!$participant) {
            throw new ApiException('forbidden', 'Join the meeting to share files.', 403);
        }
        if (!$meeting['allow_chat']) {
            throw new ApiException('chat_disabled', 'File sharing is disabled for this meeting.', 403);
        }
        if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
            throw new ApiException('file_missing', 'Choose a file to upload.', 422);
        }
        $file = $_FILES['file'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            throw new ApiException('upload_failed', 'The file did not upload correctly.', 422);
        }
        if ((int) $file['size'] > self::MAX_UPLOAD) {
            throw new ApiException('file_too_large', 'Files are limited to 10 MB.', 413);
        }
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = (string) $finfo->file($file['tmp_name']);
        if (!isset(self::ALLOWED[$mime])) {
            throw new ApiException('file_type', 'That file type is not allowed.', 415, ['mime' => $mime]);
        }
        $original = mb_substr(basename((string) $file['name']), 0, 255);
        $stored = bin2hex(random_bytes(16)) . '.' . self::ALLOWED[$mime];
        $dir = ITA_ROOT . '/storage/uploads/chat';
        if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
            throw new ApiException('storage_error', 'Could not store the file.', 500);
        }
        if (!move_uploaded_file($file['tmp_name'], $dir . '/' . $stored)) {
            throw new ApiException('storage_error', 'Could not store the file.', 500);
        }
        $pdo = Database::pdo();
        $stmt = $pdo->prepare(
            'INSERT INTO files (meeting_id, uploader_id, original_name, stored_name, mime, size, kind) VALUES (?, ?, ?, ?, ?, ?, "chat")'
        );
        $stmt->execute([(int) $meeting['id'], Auth::id(), $original, $stored, $mime, (int) $file['size']]);
        $id = (int) $pdo->lastInsertId();
        Response::json([
            'file' => ['id' => $id, 'name' => $original, 'mime' => $mime, 'size' => (int) $file['size'], 'url' => Config::appUrl('api/files/' . $id)],
        ], 201);
    }

    public static function avatar(): never
    {
        $user = Auth::requireUser();
        if (!isset($_FILES['avatar']) || !is_array($_FILES['avatar'])) {
            throw new ApiException('file_missing', 'Choose an image.', 422);
        }
        $file = $_FILES['avatar'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            throw new ApiException('upload_failed', 'The image did not upload correctly.', 422);
        }
        if ((int) $file['size'] > 3 * 1024 * 1024) {
            throw new ApiException('file_too_large', 'Avatar images are limited to 3 MB.', 413);
        }
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = (string) $finfo->file($file['tmp_name']);
        if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
            throw new ApiException('file_type', 'Use a JPG, PNG, or WebP image.', 415);
        }
        $stored = bin2hex(random_bytes(16)) . '.' . self::ALLOWED[$mime];
        $dir = ITA_ROOT . '/storage/uploads/avatars';
        if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
            throw new ApiException('storage_error', 'Could not store the image.', 500);
        }
        if (!move_uploaded_file($file['tmp_name'], $dir . '/' . $stored)) {
            throw new ApiException('storage_error', 'Could not store the image.', 500);
        }
        $path = 'storage/uploads/avatars/' . $stored;
        Database::pdo()->prepare('UPDATE users SET avatar_path = ? WHERE id = ?')->execute([$path, (int) $user['id']]);
        Auth::forgetCache();
        Response::json(['avatar_url' => Config::appUrl('api/files/avatar/' . (int) $user['id'])]);
    }

    public static function download(array $params): never
    {
        $id = (int) $params['id'];
        $file = Database::pdo()->prepare('SELECT * FROM files WHERE id = ? LIMIT 1');
        $file->execute([$id]);
        $row = $file->fetch();
        if (!$row) {
            throw new ApiException('file_not_found', 'File not found.', 404);
        }
        $meetingId = (int) ($row['meeting_id'] ?? 0);
        if ($meetingId > 0) {
            $meeting = (new MeetingService())->requireMeeting($meetingId);
            $participant = Auth::participantForMeeting($meetingId);
            if (!$participant && !Auth::isHost($meeting) && !Auth::isAdmin()) {
                throw new ApiException('forbidden', 'You do not have access to this file.', 403);
            }
        }
        $path = ITA_ROOT . '/storage/uploads/chat/' . $row['stored_name'];
        if (!is_file($path)) {
            throw new ApiException('file_not_found', 'The stored file is missing.', 404);
        }
        $inline = str_starts_with((string) $row['mime'], 'image/');
        header('Content-Type: ' . $row['mime']);
        header('Content-Length: ' . filesize($path));
        header('X-Content-Type-Options: nosniff');
        header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . '; filename="' . rawurlencode((string) $row['original_name']) . '"');
        readfile($path);
        exit;
    }

    public static function avatarImage(array $params): never
    {
        $userId = (int) $params['userId'];
        $stmt = Database::pdo()->prepare('SELECT avatar_path FROM users WHERE id = ? LIMIT 1');
        $stmt->execute([$userId]);
        $path = (string) $stmt->fetchColumn();
        if ($path === '' || !str_starts_with($path, 'storage/uploads/avatars/')) {
            http_response_code(404);
            exit;
        }
        $full = ITA_ROOT . '/' . $path;
        if (!is_file($full)) {
            http_response_code(404);
            exit;
        }
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        header('Content-Type: ' . (string) $finfo->file($full));
        header('Content-Length: ' . filesize($full));
        header('Cache-Control: public, max-age=3600');
        header('X-Content-Type-Options: nosniff');
        readfile($full);
        exit;
    }

    public static function whiteboard(array $params): never
    {
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        if (!Auth::participantForMeeting((int) $meeting['id']) && !Auth::isHost($meeting)) {
            throw new ApiException('forbidden', 'Join the meeting to save the whiteboard.', 403);
        }
        $raw = file_get_contents('php://input');
        $data = json_decode((string) $raw, true);
        $image = (string) ($data['image'] ?? '');
        if (!str_starts_with($image, 'data:image/png;base64,')) {
            throw new ApiException('invalid_image', 'Expected a PNG snapshot.', 422);
        }
        $binary = base64_decode(substr($image, strlen('data:image/png;base64,')), true);
        if ($binary === false || strlen($binary) > 8 * 1024 * 1024) {
            throw new ApiException('invalid_image', 'Snapshot is too large.', 413);
        }
        $dir = ITA_ROOT . '/storage/uploads/whiteboards';
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $name = 'wb_' . (int) $meeting['id'] . '_' . time() . '.png';
        file_put_contents($dir . '/' . $name, $binary);
        Response::json(['url' => Config::appUrl('storage/uploads/whiteboards/' . $name)]);
    }

    public static function delete(array $params): never
    {
        $id = (int) $params['id'];
        $file = Database::pdo()->prepare('SELECT * FROM files WHERE id = ? LIMIT 1');
        $file->execute([$id]);
        $row = $file->fetch();
        if (!$row) {
            throw new ApiException('file_not_found', 'File not found.', 404);
        }
        $meeting = (new MeetingService())->requireMeeting((int) $row['meeting_id']);
        if (!Auth::isHost($meeting) && !Auth::isAdmin()) {
            throw new ApiException('forbidden', 'Only the host can delete files.', 403);
        }
        $path = ITA_ROOT . '/storage/uploads/chat/' . $row['stored_name'];
        if (is_file($path)) {
            unlink($path);
        }
        Database::pdo()->prepare('DELETE FROM files WHERE id = ?')->execute([$id]);
        Response::json(['ok' => true]);
    }
}

