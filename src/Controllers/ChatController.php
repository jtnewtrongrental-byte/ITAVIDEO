<?php
declare(strict_types=1);

namespace ItaMeet\Controllers;

use ItaMeet\Services\MeetingService;
use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Database;
use ItaMeet\Support\Response;

final class ChatController
{
    public static function index(array $params): never
    {
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        $participant = Auth::participantForMeeting((int) $meeting['id']);
        if (!$participant && !Auth::isHost($meeting) && !Auth::isAdmin()) {
            throw new ApiException('forbidden', 'Join the meeting to read chat.', 403);
        }
        $participantId = $participant ? (int) $participant['id'] : 0;
        $stmt = Database::pdo()->prepare(
            'SELECT cm.*, f.original_name AS file_name, f.mime AS file_mime, f.size AS file_size, f.id AS file_id
             FROM chat_messages cm LEFT JOIN files f ON f.id = cm.file_id
             WHERE cm.meeting_id = ? AND cm.deleted_at IS NULL
               AND (cm.visibility = "public" OR cm.sender_participant_id = ? OR cm.recipient_participant_id = ?)
             ORDER BY cm.id ASC LIMIT 300'
        );
        $stmt->execute([(int) $meeting['id'], $participantId, $participantId]);
        $messages = array_map(static function (array $row): array {
            return [
                'id' => (int) $row['id'],
                'sender_participant_id' => $row['sender_participant_id'] ? (int) $row['sender_participant_id'] : null,
                'sender_name' => $row['sender_name'],
                'body' => $row['body'],
                'visibility' => $row['visibility'],
                'recipient_participant_id' => $row['recipient_participant_id'] ? (int) $row['recipient_participant_id'] : null,
                'file' => $row['file_id'] ? [
                    'id' => (int) $row['file_id'],
                    'name' => $row['file_name'],
                    'mime' => $row['file_mime'],
                    'size' => (int) $row['file_size'],
                ] : null,
                'created_at' => $row['created_at'],
            ];
        }, $stmt->fetchAll());
        Response::json(['messages' => $messages]);
    }
}

