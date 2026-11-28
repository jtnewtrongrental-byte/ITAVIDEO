<?php
declare(strict_types=1);

namespace ItaMeet\Controllers;

use ItaMeet\Services\MeetingService;
use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Database;
use ItaMeet\Support\Response;

final class QuestionController
{
    public static function index(array $params): never
    {
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        $participant = Auth::participantForMeeting((int) $meeting['id']);
        if (!$participant && !Auth::isHost($meeting) && !Auth::isAdmin()) {
            throw new ApiException('forbidden', 'Join the meeting to view Q&A.', 403);
        }
        $stmt = Database::pdo()->prepare(
            'SELECT q.*, (SELECT COUNT(*) FROM question_upvotes u WHERE u.question_id = q.id) AS upvotes
             FROM questions q WHERE q.meeting_id = ? ORDER BY q.answered ASC, upvotes DESC, q.id ASC LIMIT 200'
        );
        $stmt->execute([(int) $meeting['id']]);
        $questions = [];
        foreach ($stmt->fetchAll() as $row) {
            $mine = false;
            if ($participant) {
                $check = Database::pdo()->prepare('SELECT 1 FROM question_upvotes WHERE question_id = ? AND participant_id = ? LIMIT 1');
                $check->execute([(int) $row['id'], (int) $participant['id']]);
                $mine = (bool) $check->fetchColumn();
            }
            $questions[] = [
                'id' => (int) $row['id'],
                'meeting_id' => (int) $row['meeting_id'],
                'participant_id' => $row['participant_id'] ? (int) $row['participant_id'] : null,
                'author_name' => $row['author_name'],
                'body' => $row['body'],
                'answered' => (bool) $row['answered'],
                'upvotes' => (int) $row['upvotes'],
                'my_upvote' => $mine,
                'created_at' => $row['created_at'],
            ];
        }
        Response::json(['questions' => $questions]);
    }
}

