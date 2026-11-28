import { useState } from 'react';
import { LiveKitRoom, RoomAudioRenderer } from '@livekit/components-react';
import { VideoPresets } from 'livekit-client';
import { RoomUI } from '../components/RoomUI';
import type { RealtimeToken, RoomToken } from '../types';
import type { MediaPreferences } from '../hooks/useMediaPreview';

interface MeetingRoomProps {
  roomToken: RoomToken;
  realtime: RealtimeToken;
  prefs: MediaPreferences;
  onLeave: () => void;
}

export function MeetingRoom({ roomToken, realtime, prefs, onLeave }: MeetingRoomProps) {
  const [media, setMedia] = useState({ token: roomToken.token, url: roomToken.url, room: roomToken.room });
  const [breakoutInfo, setBreakoutInfo] = useState<{ label: string; ends_at: string } | null>(null);

  return (
    <LiveKitRoom
      key={`${media.room}:${media.token.slice(-16)}`}
      token={media.token}
      serverUrl={media.url}
      connect
      audio={prefs.micOn && !roomToken.meeting.mute_on_entry}
      video={prefs.camOn}
      options={{
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: VideoPresets.h720.resolution,
          deviceId: prefs.cameraId || undefined,
        },
        audioCaptureDefaults: {
          deviceId: prefs.microphoneId || undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        publishDefaults: {
          simulcast: true,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
        },
      }}
      onDisconnected={() => {}}
      onError={() => {}}
      style={{ height: '100%' }}
    >
      <RoomAudioRenderer />
      <RoomUI
        roomToken={roomToken}
        realtime={realtime}
        prefs={prefs}
        onLeave={onLeave}
        onSwitchMedia={(token, url, room) => setMedia({ token, url, room })}
        breakoutInfo={breakoutInfo}
        onBreakoutChange={setBreakoutInfo}
      />
    </LiveKitRoom>
  );
}
