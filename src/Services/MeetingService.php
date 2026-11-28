<?php
declare(strict_types=1);

namespace ItaMeet\Services;

use ItaMeet\Support\ApiException;
use ItaMeet\Support\Auth;
use ItaMeet\Support\Config;
use ItaMeet\Support\Database;
use ItaMeet\Support\RealtimeClient;
use ItaMeet\Support\Request;

final class MeetingService
{
    private const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    public function create(array $user, array $data): array
    {
        $pdo = Database::pdo();
        $type = ($data['type'] ?? 'instant') === 'scheduled' ? 'scheduled' : 'instant';
        $title = trim((string) ($data['title'] ?? '')) ?: ($type === 'instant' ? 'Instant meeting' : 'New meeting');
        $title = mb_substr($title, 0, 160);
        $timezone = (string) ($data['timezone'] ?? $user['timezone'] ?? 'UTC');
        $duration = max(15, min(480, (int) ($data['duration_min'] ?? 60)));
        $startAt = $data['start_at'] ?? null;
        if ($type === 'scheduled') {
            if (!$startAt) {
                throw new ApiException('validation_failed', 'Choose a start time for the scheduled meeting.', 422, ['start_at' => 'required']);
            }
            $startAt = (new \DateTimeImmutable((string) $startAt))->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        } else {
            $startAt = gmdate('Y-m-d H:i:s');
        }

        $passcode = trim((string) ($data['passcode'] ?? ''));
        if ($passcode !== '' && (strlen($passcode) < 4 || strlen($passcode) > 20)) {
            throw new ApiException('validation_failed', 'Passcode must be 4–20 characters.', 422, ['passcode' => 'invalid']);
        }

        $id = null;
        for ($attempt = 0; $attempt < 12; $attempt++) {
            $code = $this->generateCode();
            try {
                $stmt = $pdo->prepare(
                    'INSERT INTO meetings
                    (code, title, description, host_id, type, status, start_at, duration_min, timezone,
                     passcode_hash, waiting_room, require_auth, mute_on_entry, allow_chat,
                     allow_screen_share, allow_whiteboard, allow_recording, max_participants,
                     started_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $status = $type === 'instant' ? 'live' : 'scheduled';
                $stmt->execute([
                    $code,
                    $title,
                    trim((string) ($data['description'] ?? '')) ?: null,
                    (int) $user['id'],
                    $type,
                    $status,
                    $startAt,
                    $duration,
                    $timezone,
                    $passcode !== '' ? password_hash($passcode, PASSWORD_DEFAULT) : null,
                    (int) (bool) ($data['waiting_room'] ?? true),
                    (int) (bool) ($data['require_auth'] ?? false),
                    (int) (bool) ($data['mute_on_entry'] ?? false),
                    (int) (bool) ($data['allow_chat'] ?? true),
                    (int) (bool) ($data['allow_screen_share'] ?? true),
                    (int) (bool) ($data['allow_whiteboard'] ?? true),
                    (int) (bool) ($data['allow_recording'] ?? true),
                    max(2, min(100, (int) ($data['max_participants'] ?? 50))),
                    $type === 'instant' ? gmdate('Y-m-d H:i:s') : null,
                ]);
                $id = (int) $pdo->lastInsertId();
                break;
            } catch (\PDOException $e) {
                if ($e->getCode() !== '23000') {
                    throw $e;
                }
            }
        }
        if ($id === null) {
            throw new ApiException('code_exhausted', 'Could not allocate a meeting code. Try again.', 500);
        }
        Auth::audit((int) $user['id'], 'meeting.created', 'meeting', $id, ['type' => $type, 'code' => $code]);
        return $this->find($id) ?? [];
    }

    public function find(int $id): ?array
    {
        $stmt = Database::pdo()->prepare(
            'SELECT m.*, u.display_name AS host_name, u.email AS host_email
             FROM meetings m JOIN users u ON u.id = m.host_id WHERE m.id = ? LIMIT 1'
        );
        $stmt->execute([$id]);
        $meeting = $stmt->fetch();
        return $meeting ?: null;
    }

    public function findByCode(string $code): ?array
    {
        $code = strtoupper(preg_replace('/[^A-Z0-9]/', '', $code) ?? '');
        if (strlen($code) < 6) {
            return null;
        }
        $stmt = Database::pdo()->prepare(
            'SELECT m.*, u.display_name AS host_name, u.email AS host_email
             FROM meetings m JOIN users u ON u.id = m.host_id WHERE m.code = ? LIMIT 1'
        );
        $stmt->execute([$code]);
        $meeting = $stmt->fetch();
        return $meeting ?: null;
    }

    public function requireMeeting(int $id): array
    {
        $meeting = $this->find($id);
        if (!$meeting) {
            throw new ApiException('meeting_not_found', 'Meeting not found.', 404);
        }
        return $meeting;
    }

    public function requireHost(array $meeting): void
    {
        if (!Auth::isHost($meeting)) {
            throw new ApiException('forbidden', 'Only the host can do that.', 403);
        }
    }

    public function isHostOrCohost(array $meeting): bool
    {
        return Auth::isHost($meeting) || Auth::isCohost((int) $meeting['id']);
    }

    public function publicMeeting(array $meeting): array
    {
        return [
            'id' => (int) $meeting['id'],
            'code' => $meeting['code'],
            'title' => $meeting['title'],
            'description' => $meeting['description'],
            'status' => $meeting['status'],
            'type' => $meeting['type'],
            'start_at' => $meeting['start_at'],
            'duration_min' => (int) $meeting['duration_min'],
            'timezone' => $meeting['timezone'],
            'host_name' => $meeting['host_name'],
            'waiting_room' => (bool) $meeting['waiting_room'],
            'require_auth' => (bool) $meeting['require_auth'],
            'mute_on_entry' => (bool) $meeting['mute_on_entry'],
            'locked' => (bool) $meeting['locked'],
            'has_passcode' => $meeting['passcode_hash'] !== null,
            'allow_chat' => (bool) $meeting['allow_chat'],
            'allow_screen_share' => (bool) $meeting['allow_screen_share'],
            'allow_whiteboard' => (bool) $meeting['allow_whiteboard'],
            'allow_recording' => (bool) $meeting['allow_recording'],
            'max_participants' => (int) $meeting['max_participants'],
            'is_host' => Auth::isHost($meeting),
            'is_cohost' => Auth::isCohost((int) $meeting['id']),
            'join_url' => Config::appUrl('meeting/' . $meeting['code']),
        ];
    }

    public function join(array $meeting, string $displayName, string $passcode): array
    {
        $pdo = Database::pdo();
        $user = Auth::user();
        $meetingId = (int) $meeting['id'];

        if (in_array($meeting['status'], ['ended', 'cancelled'], true)) {
            throw new ApiException('meeting_closed', 'This meeting has ended.', 410);
        }
        if ($meeting['require_auth'] && !$user) {
            throw new ApiException('auth_required', 'The host requires a signed-in account to join.', 401);
        }
        if (Auth::isHost($meeting)) {
            $passcode = '';
        }

        $existing = Auth::participantForMeeting($meetingId);
        if ($existing) {
            if ($existing['status'] === 'waiting') {
                return ['participant' => $existing, 'status' => 'waiting'];
            }
            if (in_array($existing['status'], ['admitted', 'joined'], true)) {
                return ['participant' => $existing, 'status' => 'admitted'];
            }
        }

        if ($meeting['locked'] && !Auth::isHost($meeting)) {
            throw new ApiException('meeting_locked', 'The host locked this meeting.', 423);
        }

        if ($meeting['passcode_hash'] !== null) {
            if ($passcode === '' || !password_verify($passcode, (string) $meeting['passcode_hash'])) {
                throw new ApiException('passcode_required', 'Enter the meeting passcode.', 403);
            }
        }

        $guestId = null;
        if (!$user) {
            $displayName = trim($displayName);
            if (mb_strlen($displayName) < 2) {
                throw new ApiException('validation_failed', 'Enter your name to join.', 422, ['display_name' => 'required']);
            }
            $guestId = $_SESSION['guest_id'] ?? null;
            if (!$guestId) {
                $guestId = $this->uuid();
                $_SESSION['guest_id'] = $guestId;
            }
            $banned = $pdo->prepare('SELECT 1 FROM meeting_bans WHERE meeting_id = ? AND guest_id = ? LIMIT 1');
            $banned->execute([$meetingId, $guestId]);
        } else {
            $displayName = (string) $user['display_name'];
            $banned = $pdo->prepare('SELECT 1 FROM meeting_bans WHERE meeting_id = ? AND user_id = ? LIMIT 1');
            $banned->execute([$meetingId, (int) $user['id']]);
        }
        if ($banned->fetchColumn()) {
            throw new ApiException('banned', 'You are not allowed to join this meeting.', 403);
        }

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM meeting_participants WHERE meeting_id = ? AND status IN ("waiting","admitted","joined")');
        $countStmt->execute([$meetingId]);
        if ((int) $countStmt->fetchColumn() >= (int) $meeting['max_participants']) {
            throw new ApiException('meeting_full', 'This meeting is full.', 409);
        }

        $isHost = Auth::isHost($meeting);
        $isCohost = Auth::isCohost($meetingId);
        $role = $isHost ? 'host' : ($isCohost ? 'cohost' : 'participant');
        $autoAdmit = $isHost || $isCohost || !((bool) $meeting['waiting_room']);
        $status = $autoAdmit ? 'admitted' : 'waiting';
        $identity = 'p_' . bin2hex(random_bytes(12));
        $passcodeOk = $meeting['passcode_hash'] === null || $passcode !== '' || $isHost;

        $stmt = $pdo->prepare(
            'INSERT INTO meeting_participants
             (meeting_id, user_id, guest_id, display_name, role, livekit_identity, status, passcode_ok, ip_hash, user_agent, last_seen_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())'
        );
        $stmt->execute([
            $meetingId,
            $user ? (int) $user['id'] : null,
            $guestId,
            $displayName,
            $role,
            $identity,
            $status,
            (int) $passcodeOk,
            Request::ipHash(),
            Request::userAgent(),
        ]);
        $participantId = (int) $pdo->lastInsertId();
        if (!$user) {
            Auth::setGuestParticipant($meetingId, $participantId);
        }

        $participantStmt = $pdo->prepare('SELECT * FROM meeting_participants WHERE id = ?');
        $participantStmt->execute([$participantId]);
        $participant = $participantStmt->fetch();

        if ($status === 'waiting') {
            RealtimeClient::post('/internal/lobby/requested', [
                'meeting_id' => $meetingId,
                'participant_id' => $participantId,
                'display_name' => $displayName,
            ]);
        }

        return ['participant' => $participant, 'status' => $status];
    }

    public function start(array $meeting): array
    {
        $this->requireHost($meeting);
        if (in_array($meeting['status'], ['ended', 'cancelled'], true)) {
            throw new ApiException('meeting_closed', 'This meeting has ended.', 410);
        }
        Database::pdo()->prepare(
            'UPDATE meetings SET status = "live", started_at = COALESCE(started_at, UTC_TIMESTAMP()) WHERE id = ?'
        )->execute([(int) $meeting['id']]);
        return $this->requireMeeting((int) $meeting['id']);
    }

    public function end(array $meeting): void
    {
        $this->requireHost($meeting);
        Database::pdo()->prepare(
            'UPDATE meetings SET status = "ended", ended_at = UTC_TIMESTAMP(), locked = 1 WHERE id = ?'
        )->execute([(int) $meeting['id']]);
        Database::pdo()->prepare(
            'UPDATE meeting_participants SET status = "left", left_at = COALESCE(left_at, UTC_TIMESTAMP())
             WHERE meeting_id = ? AND status IN ("waiting","admitted","joined")'
        )->execute([(int) $meeting['id']]);
        RealtimeClient::post('/internal/meeting/ended', ['meeting_id' => (int) $meeting['id']]);
        Auth::audit(Auth::id(), 'meeting.ended', 'meeting', (int) $meeting['id']);
    }

    public function participants(array $meeting): array
    {
        $stmt = Database::pdo()->prepare(
            'SELECT id, display_name, role, status, livekit_identity, hand_raised, joined_at, created_at
             FROM meeting_participants
             WHERE meeting_id = ? AND status IN ("waiting","admitted","joined")
             ORDER BY created_at ASC LIMIT 200'
        );
        $stmt->execute([(int) $meeting['id']]);
        return $stmt->fetchAll();
    }

    public function lobbyList(array $meeting): array
    {
        if (!$this->isHostOrCohost($meeting)) {
            throw new ApiException('forbidden', 'Only the host can view the waiting room.', 403);
        }
        $stmt = Database::pdo()->prepare(
            'SELECT id, display_name, role, status, created_at FROM meeting_participants
             WHERE meeting_id = ? AND status = "waiting" ORDER BY created_at ASC'
        );
        $stmt->execute([(int) $meeting['id']]);
        return $stmt->fetchAll();
    }

    public function decideLobby(array $meeting, int $participantId, bool $admit): array
    {
        if (!$this->isHostOrCohost($meeting)) {
            throw new ApiException('forbidden', 'Only the host can manage the waiting room.', 403);
        }
        $pdo = Database::pdo();
        $stmt = $pdo->prepare('SELECT * FROM meeting_participants WHERE id = ? AND meeting_id = ? LIMIT 1');
        $stmt->execute([$participantId, (int) $meeting['id']]);
        $participant = $stmt->fetch();
        if (!$participant) {
            throw new ApiException('participant_not_found', 'Participant not found.', 404);
        }
        if ($participant['status'] !== 'waiting') {
            return $participant;
        }
        $status = $admit ? 'admitted' : 'denied';
        $pdo->prepare('UPDATE meeting_participants SET status = ?, passcode_ok = 1 WHERE id = ?')->execute([$status, $participantId]);
        RealtimeClient::post($admit ? '/internal/lobby/admitted' : '/internal/lobby/denied', [
            'meeting_id' => (int) $meeting['id'],
            'participant_id' => $participantId,
        ]);
        Auth::audit(Auth::id(), $admit ? 'lobby.admitted' : 'lobby.denied', 'participant', $participantId);
        $participant['status'] = $status;
        return $participant;
    }

    public function issueRoomToken(array $meeting, int $participantId): array
    {
        $pdo = Database::pdo();
        $stmt = $pdo->prepare('SELECT * FROM meeting_participants WHERE id = ? AND meeting_id = ? LIMIT 1');
        $stmt->execute([$participantId, (int) $meeting['id']]);
        $participant = $stmt->fetch();
        if (!$participant) {
            throw new ApiException('participant_not_found', 'Join the meeting first.', 404);
        }
        if (!in_array($participant['status'], ['admitted', 'joined'], true)) {
            throw new ApiException('not_admitted', 'You are still waiting for the host.', 403);
        }
        if (in_array($meeting['status'], ['ended', 'cancelled'], true)) {
            throw new ApiException('meeting_closed', 'This meeting has ended.', 410);
        }
        $isHost = Auth::isHost($meeting);
        if ($meeting['status'] === 'scheduled') {
            if (!$isHost) {
                throw new ApiException('not_started', 'The meeting has not started yet.', 409);
            }
            $this->start($meeting);
            $meeting = $this->requireMeeting((int) $meeting['id']);
        }
        if ($meeting['status'] !== 'live') {
            throw new ApiException('not_started', 'The meeting is not live.', 409);
        }

        $pdo->prepare(
            'UPDATE meeting_participants SET status = "joined", joined_at = COALESCE(joined_at, UTC_TIMESTAMP()),
             left_at = NULL, last_seen_at = UTC_TIMESTAMP() WHERE id = ?'
        )->execute([$participantId]);

        $token = TokenService::livekitToken($meeting, $participant, $isHost || Auth::isCohost((int) $meeting['id']));
        return [
            'token' => $token,
            'url' => Config::livekitPublicUrl(),
            'room' => $this->roomName($meeting),
            'identity' => $participant['livekit_identity'],
            'participant' => $this->publicParticipant($participant),
            'meeting' => $this->publicMeeting($meeting),
        ];
    }

    public function publicParticipant(array $participant): array
    {
        return [
            'id' => (int) $participant['id'],
            'display_name' => $participant['display_name'],
            'role' => $participant['role'],
            'status' => $participant['status'],
            'livekit_identity' => $participant['livekit_identity'],
        ];
    }

    public function roomName(array $meeting): string
    {
        return Config::get('LIVEKIT_ROOM_PREFIX', 'ik_') . (int) $meeting['id'];
    }

    public function listForUser(int $userId): array
    {
        $pdo = Database::pdo();
        $base = 'SELECT m.*, u.display_name AS host_name,
                    (SELECT COUNT(*) FROM meeting_participants p WHERE p.meeting_id = m.id AND p.status IN ("waiting","admitted","joined")) AS participant_count
                 FROM meetings m JOIN users u ON u.id = m.host_id';
        $access = ' (m.host_id = ? OR EXISTS (SELECT 1 FROM meeting_participants p2 WHERE p2.meeting_id = m.id AND p2.user_id = ?)) ';

        $upcoming = $pdo->prepare($base . ' WHERE ' . $access . ' AND m.status IN ("scheduled","live") ORDER BY COALESCE(m.start_at, m.created_at) ASC LIMIT 30');
        $upcoming->execute([$userId, $userId]);

        $past = $pdo->prepare($base . ' WHERE ' . $access . ' AND m.status IN ("ended","cancelled") ORDER BY COALESCE(m.ended_at, m.start_at, m.created_at) DESC LIMIT 30');
        $past->execute([$userId, $userId]);

        return [
            'upcoming' => array_map([$this, 'listItem'], $upcoming->fetchAll()),
            'past' => array_map([$this, 'listItem'], $past->fetchAll()),
        ];
    }

    private function listItem(array $meeting): array
    {
        return [
            'id' => (int) $meeting['id'],
            'code' => $meeting['code'],
            'title' => $meeting['title'],
            'status' => $meeting['status'],
            'type' => $meeting['type'],
            'start_at' => $meeting['start_at'],
            'duration_min' => (int) $meeting['duration_min'],
            'ended_at' => $meeting['ended_at'],
            'host_name' => $meeting['host_name'],
            'is_host' => (int) $meeting['host_id'] === Auth::id(),
            'participant_count' => (int) $meeting['participant_count'],
            'has_passcode' => $meeting['passcode_hash'] !== null,
        ];
    }

    private function generateCode(): string
    {
        $code = '';
        for ($i = 0; $i < 10; $i++) {
            $code .= self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)];
        }
        return $code;
    }

    private function uuid(): string
    {
        $data = random_bytes(16);
        $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
        $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
        $hex = bin2hex($data);
        return substr($hex, 0, 8) . '-' . substr($hex, 8, 4) . '-' . substr($hex, 12, 4)
            . '-' . substr($hex, 16, 4) . '-' . substr($hex, 20, 12);
    }
}
