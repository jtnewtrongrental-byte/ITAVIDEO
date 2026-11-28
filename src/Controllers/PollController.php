<?php
declare(strict_types=1);

namespace ItaMeet\Controllers;

use ItaMeet\Services\MeetingService;
use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Database;
use ItaMeet\Support\Response;

final class PollController
{
    public static function index(array $params): never
    {
        $meeting = (new MeetingService())->requireMeeting((int) $params['id']);
        $participant = Auth::participantForMeeting((int) $meeting['id']);
        if (!$participant && !Auth::isHost($meeting) && !Auth::isAdmin()) {
            throw new ApiException('forbidden', 'Join the meeting to view polls.', 403);
        }
        $stmt = Database::pdo()->prepare('SELECT * FROM polls WHERE meeting_id = ? ORDER BY id ASC LIMIT 100');
        $stmt->execute([(int) $meeting['id']]);
        $polls = [];
        foreach ($stmt->fetchAll() as $poll) {
            $options = json_decode((string) $poll['options_json'], true) ?: [];
            $votes = Database::pdo()->prepare('SELECT option_index, COUNT(*) AS total FROM poll_votes WHERE poll_id = ? GROUP BY option_index');
            $votes->execute([(int) $poll['id']]);
            $counts = array_fill(0, count($options), 0);
            foreach ($votes->fetchAll() as $vote) {
                $counts[(int) $vote['option_index']] = (int) $vote['total'];
            }
            $mine = null;
            if ($participant) {
                $my = Database::pdo()->prepare('SELECT option_index FROM poll_votes WHERE poll_id = ? AND participant_id = ? LIMIT 1');
                $my->execute([(int) $poll['id'], (int) $participant['id']]);
                $value = $my->fetchColumn();
                $mine = $value === false ? null : (int) $value;
            }
            $polls[] = [
                'id' => (int) $poll['id'],
                'meeting_id' => (int) $poll['meeting_id'],
                'question' => $poll['question'],
                'options' => $options,
                'anonymous' => (bool) $poll['anonymous'],
                'status' => $poll['status'],
                'counts' => $counts,
                'total_votes' => array_sum($counts),
                'my_vote' => $mine,
                'created_at' => $poll['created_at'],
                'closed_at' => $poll['closed_at'],
            ];
        }
        Response::json(['polls' => $polls]);
    }
}

