<?php
declare(strict_types=1);

namespace ItaMeet\Services;

use ItaMeet\Support\Config;
use ItaMeet\Support\Jwt;

final class TokenService
{
    public static function livekitToken(array $meeting, array $participant, bool $moderator): string
    {
        $now = time();
        $sources = ['camera', 'microphone'];
        if ((bool) $meeting['allow_screen_share']) {
            $sources[] = 'screen_share';
            $sources[] = 'screen_share_audio';
        }
        $video = [
            'room' => Config::get('LIVEKIT_ROOM_PREFIX', 'ik_') . (int) $meeting['id'],
            'roomJoin' => true,
            'roomCreate' => $moderator,
            'canPublish' => true,
            'canSubscribe' => true,
            'canPublishData' => true,
            'canPublishSources' => $sources,
        ];
        $payload = [
            'exp' => $now + 600,
            'nbf' => $now - 5,
            'iat' => $now,
            'iss' => Config::get('LIVEKIT_API_KEY'),
            'sub' => $participant['livekit_identity'],
            'name' => $participant['display_name'],
            'metadata' => json_encode(['role' => $participant['role']], JSON_UNESCAPED_SLASHES),
            'video' => $video,
        ];
        return Jwt::encode($payload, Config::get('LIVEKIT_API_SECRET'));
    }

    public static function realtimeToken(array $meeting, array $participant, string $scope): string
    {
        $now = time();
        $payload = [
            'exp' => $now + 7200,
            'nbf' => $now - 5,
            'iat' => $now,
            'sub' => (string) $participant['livekit_identity'],
            'participant_id' => (int) $participant['id'],
            'meeting_id' => (int) $meeting['id'],
            'role' => $participant['role'],
            'name' => $participant['display_name'],
            'scope' => $scope,
        ];
        return Jwt::encode($payload, Config::get('APP_KEY'));
    }
}
