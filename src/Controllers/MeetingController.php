<?php
declare(strict_types=1);

namespace ItaMeet\Controllers;

use ItaMeet\Services\MeetingService;
use ItaMeet\Services\TokenService;
use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Config;
use ItaMeet\Support\Database;
use ItaMeet\Support\Request;
use ItaMeet\Support\Response;
use ItaMeet\Support\Validator;

final class MeetingController
{
    private static function service(): MeetingService
    {
        return new MeetingService();
    }

    public static function index(): never
    {
        $user = Auth::requireUser();
        Response::json(self::service()->listForUser((int) $user['id']));
    }

    public static function create(): never
    {
        $user = Auth::requireUser();
        $type = Request::string('type', 'instant') === 'scheduled' ? 'scheduled' : 'instant';
        $data = [
            'type' => $type,
            'title' => Request::raw('title', $type === 'instant' ? 'Instant meeting' : 'New meeting'),
            'description' => Request::raw('description', ''),
            'start_at' => Request::raw('start_at'),
            'duration_min' => Request::raw('duration_min', 60),
            'timezone' => Request::raw('timezone', $user['timezone'] ?? 'UTC'),
            'passcode' => Request::raw('passcode', ''),
            'waiting_room' => Request::raw('waiting_room', true),
            'require_auth' => Request::raw('require_auth', false),
            'mute_on_entry' => Request::raw('mute_on_entry', false),
            'allow_chat' => Request::raw('allow_chat', true),
            'allow_screen_share' => Request::raw('allow_screen_share', true),
            'allow_whiteboard' => Request::raw('allow_whiteboard', true),
            'allow_recording' => Request::raw('allow_recording', true),
            'max_participants' => Request::raw('max_participants', 50),
        ];
        if ($type === 'scheduled' && empty($data['start_at'])) {
            throw new ApiException('validation_failed', 'Choose a date and time for the meeting.', 422, ['start_at' => 'required']);
        }
        $meeting = self::service()->create($user, $data);
        Response::json(['meeting' => self::service()->publicMeeting($meeting)], 201);
    }

    public static function byCode(array $params): never
    {
        $meeting = self::service()->findByCode((string) $params['code']);
        if (!$meeting) {
            throw new ApiException('meeting_not_found', 'No meeting matches that code or link.', 404);
        }
        $participant = Auth::participantForMeeting((int) $meeting['id']);
        Response::json([
            'meeting' => self::service()->publicMeeting($meeting),
            'my_participant' => $participant ? self::service()->publicParticipant($participant) : null,
            'authenticated' => Auth::user() !== null,
        ]);
    }

    public static function show(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        if (!self::canView($meeting)) {
            throw new ApiException('forbidden', 'You do not have access to this meeting.', 403);
        }
        $participant = Auth::participantForMeeting((int) $meeting['id']);
        $data = [
            'meeting' => self::service()->publicMeeting($meeting),
            'my_participant' => $participant ? self::service()->publicParticipant($participant) : null,
        ];
        $currentUser = Auth::user();
        if (self::service()->isHostOrCohost($meeting) || ($currentUser && $currentUser['role'] === 'admin')) {
            $stmt = Database::pdo()->prepare(
                'SELECT id, display_name, role, status, joined_at, left_at, created_at
                 FROM meeting_participants WHERE meeting_id = ? ORDER BY created_at ASC LIMIT 200'
            );
            $stmt->execute([(int) $meeting['id']]);
            $data['participants'] = $stmt->fetchAll();
            $data['lobby_count'] = count(self::service()->lobbyList($meeting));
        }
        Response::json($data);
    }

    public static function update(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        self::service()->requireHost($meeting);
        $fields = [];
        $values = [];
        $map = [
            'title' => 'title', 'description' => 'description', 'duration_min' => 'duration_min',
            'timezone' => 'timezone', 'waiting_room' => 'waiting_room', 'require_auth' => 'require_auth',
            'mute_on_entry' => 'mute_on_entry', 'allow_chat' => 'allow_chat',
            'allow_screen_share' => 'allow_screen_share', 'allow_whiteboard' => 'allow_whiteboard',
            'allow_recording' => 'allow_recording', 'max_participants' => 'max_participants',
        ];
        $body = Request::json();
        foreach ($map as $key => $column) {
            if (!array_key_exists($key, $body)) {
                continue;
            }
            $value = $body[$key];
            if (in_array($key, ['waiting_room', 'require_auth', 'mute_on_entry', 'allow_chat', 'allow_screen_share', 'allow_whiteboard', 'allow_recording'], true)) {
                $value = (int) (bool) $value;
            } elseif ($key === 'max_participants') {
                $value = max(2, min(100, (int) $value));
            } elseif ($key === 'duration_min') {
                $value = max(15, min(480, (int) $value));
            } elseif ($key === 'timezone') {
                $value = Validator::timezone($value);
            } elseif ($key === 'title') {
                $value = Validator::string($value, 'title', 2, 160);
            } elseif ($key === 'description') {
                $value = mb_substr((string) $value, 0, 2000);
            }
            $fields[] = "`$column` = ?";
            $values[] = $value;
        }
        if (array_key_exists('start_at', $body)) {
            $fields[] = 'start_at = ?';
            $values[] = $body['start_at'] ? Validator::dateTime($body['start_at'], 'start time') : null;
        }
        if (array_key_exists('passcode', $body)) {
            $passcode = trim((string) $body['passcode']);
            if ($passcode !== '' && (strlen($passcode) < 4 || strlen($passcode) > 20)) {
                throw new ApiException('validation_failed', 'Passcode must be 4–20 characters.', 422, ['passcode' => 'invalid']);
            }
            $fields[] = 'passcode_hash = ?';
            $values[] = $passcode !== '' ? password_hash($passcode, PASSWORD_DEFAULT) : null;
        }
        if ($fields !== []) {
            $values[] = (int) $meeting['id'];
            Database::pdo()->prepare('UPDATE meetings SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($values);
            Auth::audit(Auth::id(), 'meeting.updated', 'meeting', (int) $meeting['id']);
        }
        Response::json(['meeting' => self::service()->publicMeeting(self::service()->requireMeeting((int) $meeting['id']))]);
    }

    public static function start(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        $meeting = self::service()->start($meeting);
        Response::json(['meeting' => self::service()->publicMeeting($meeting)]);
    }

    public static function end(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        self::service()->end($meeting);
        Response::json(['ok' => true]);
    }

    public static function cancel(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        self::service()->requireHost($meeting);
        Database::pdo()->prepare('UPDATE meetings SET status = "cancelled", ended_at = UTC_TIMESTAMP(), locked = 1 WHERE id = ?')
            ->execute([(int) $meeting['id']]);
        Response::json(['ok' => true]);
    }

    public static function join(): never
    {
        $code = (string) Request::raw('code', '');
        $meeting = self::service()->findByCode($code);
        if (!$meeting) {
            throw new ApiException('meeting_not_found', 'No meeting matches that code or link.', 404);
        }
        $result = self::service()->join($meeting, (string) Request::raw('display_name', ''), (string) Request::raw('passcode', ''));
        Response::json([
            'meeting' => self::service()->publicMeeting($meeting),
            'participant' => self::service()->publicParticipant($result['participant']),
            'status' => $result['status'],
        ]);
    }

    public static function participants(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        if (!self::canView($meeting)) {
            throw new ApiException('forbidden', 'You do not have access to this meeting.', 403);
        }
        Response::json(['participants' => self::service()->participants($meeting)]);
    }

    public static function lobby(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        Response::json(['waiting' => self::service()->lobbyList($meeting)]);
    }

    public static function admit(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        $participant = self::service()->decideLobby($meeting, (int) $params['participantId'], true);
        Response::json(['participant' => self::service()->publicParticipant($participant)]);
    }

    public static function deny(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        $participant = self::service()->decideLobby($meeting, (int) $params['participantId'], false);
        Response::json(['participant' => self::service()->publicParticipant($participant)]);
    }

    public static function token(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        $participant = Auth::participantForMeeting((int) $meeting['id']);
        if (!$participant) {
            if (Auth::isHost($meeting)) {
                $joined = self::service()->join($meeting, '', '');
                $participant = $joined['participant'];
            } else {
                throw new ApiException('join_required', 'Join the meeting first.', 401);
            }
        }
        Response::json(self::service()->issueRoomToken($meeting, (int) $participant['id']));
    }

    public static function realtimeToken(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        $participant = Auth::participantForMeeting((int) $meeting['id']);
        if (!$participant) {
            if (Auth::isHost($meeting)) {
                $joined = self::service()->join($meeting, '', '');
                $participant = $joined['participant'];
            } else {
                throw new ApiException('join_required', 'Join the meeting first.', 401);
            }
        }
        $scope = in_array($participant['status'], ['waiting'], true) ? 'lobby' : 'room';
        Response::json([
            'token' => TokenService::realtimeToken($meeting, $participant, $scope),
            'url' => Config::realtimePublicUrl(),
            'scope' => $scope,
            'meeting' => self::service()->publicMeeting($meeting),
            'participant' => self::service()->publicParticipant($participant),
        ]);
    }

    public static function ics(array $params): never
    {
        $meeting = self::service()->requireMeeting((int) $params['id']);
        if (!self::canView($meeting)) {
            throw new ApiException('forbidden', 'You do not have access to this meeting.', 403);
        }
        $start = new \DateTimeImmutable($meeting['start_at'] ?? 'now', new \DateTimeZone('UTC'));
        $end = $start->modify('+' . (int) $meeting['duration_min'] . ' minutes');
        $escape = static fn (string $v): string => str_replace(["\\", ";", ",", "\n"], ["\\\\", "\\;", "\\,", "\\n"], $v);
        $url = Config::appUrl('meeting/' . $meeting['code']);
        $lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//ITA Meet//Meeting//EN',
            'CALSCALE:GREGORIAN',
            'METHOD:PUBLISH',
            'BEGIN:VEVENT',
            'UID:' . $meeting['code'] . '@itameet.local',
            'DTSTAMP:' . gmdate('Ymd\THis\Z'),
            'DTSTART:' . $start->format('Ymd\THis\Z'),
            'DTEND:' . $end->format('Ymd\THis\Z'),
            'SUMMARY:' . $escape($meeting['title']),
            'DESCRIPTION:' . $escape("Join ITA Meet: " . $url . ($meeting['passcode_hash'] ? "\nPasscode required." : '')),
            'URL:' . $url,
            'ORGANIZER;CN=' . $escape($meeting['host_name']) . ':mailto:' . $meeting['host_email'],
            'END:VEVENT',
            'END:VCALENDAR',
        ];
        header('Content-Type: text/calendar; charset=utf-8');
        header('Content-Disposition: attachment; filename="ita-meet-' . $meeting['code'] . '.ics"');
        echo implode("\r\n", $lines);
        exit;
    }

    private static function canView(array $meeting): bool
    {
        $user = Auth::user();
        if ($user && ($user['role'] === 'admin' || (int) $meeting['host_id'] === (int) $user['id'])) {
            return true;
        }
        return Auth::participantForMeeting((int) $meeting['id']) !== null;
    }
}

