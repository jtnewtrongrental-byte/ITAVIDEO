import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room } from 'livekit-client';
import { Track } from 'livekit-client';
import type { Socket } from 'socket.io-client';
import { api } from '../lib/api';

interface RecorderOptions {
  room: Room;
  meetingId: number;
  socket: Socket | null;
  onError: (message: string) => void;
}

export function useMeetingRecorder({ room, meetingId, socket, onError }: RecorderOptions) {
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingIdRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const destinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const videosRef = useRef<Map<string, { element: HTMLVideoElement; name: string; screen: boolean }>>(new Map());
  const audioSourcesRef = useRef<Map<string, MediaStreamAudioSourceNode>>(new Map());
  const refreshRef = useRef<number | null>(null);
  const chunkQueueRef = useRef<Blob[]>([]);
  const chunkIndexRef = useRef(0);
  const uploadingRef = useRef(false);
  const startedAtRef = useRef(0);
  const stoppingRef = useRef(false);

  const attachTracks = useCallback(() => {
    const context = audioContextRef.current;
    const destination = destinationRef.current;
    if (!context || !destination) return;
    const participants = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
    const seen = new Set<string>();
    for (const participant of participants) {
      for (const publication of participant.trackPublications.values()) {
        const track = publication.track;
        if (!track) continue;
        const source = publication.source;
        const key = `${participant.identity}:${source}:${publication.trackSid}`;
        seen.add(key);
        if (source === Track.Source.Camera || source === Track.Source.ScreenShare) {
          if (!videosRef.current.has(key)) {
            try {
              const element = track.attach() as HTMLVideoElement;
              element.muted = true;
              element.playsInline = true;
              void element.play().catch(() => {});
              videosRef.current.set(key, { element, name: participant.name || participant.identity, screen: source === Track.Source.ScreenShare });
            } catch {
              // ignore failed attachment
            }
          }
        }
        if (source === Track.Source.Microphone || source === Track.Source.ScreenShareAudio) {
          if (!audioSourcesRef.current.has(key) && (track as any).mediaStreamTrack) {
            try {
              const stream = new MediaStream([(track as any).mediaStreamTrack]);
              const sourceNode = context.createMediaStreamSource(stream);
              sourceNode.connect(destination);
              audioSourcesRef.current.set(key, sourceNode);
            } catch {
              // ignore
            }
          }
        }
      }
    }
    for (const [key, entry] of videosRef.current) {
      if (!seen.has(key)) {
        entry.element.srcObject = null;
        entry.element.remove();
        videosRef.current.delete(key);
      }
    }
    for (const [key, node] of audioSourcesRef.current) {
      if (!seen.has(key)) {
        try { node.disconnect(); } catch { /* noop */ }
        audioSourcesRef.current.delete(key);
      }
    }
  }, [room]);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const width = canvas.width;
    const height = canvas.height;
    context.fillStyle = '#08111d';
    context.fillRect(0, 0, width, height);
    const entries = Array.from(videosRef.current.values()).filter((entry) => entry.element.readyState >= 2);
    const screen = entries.find((entry) => entry.screen);
    if (screen) {
      context.drawImage(screen.element, 0, 0, width, height);
      context.fillStyle = 'rgba(0,0,0,.55)';
      context.fillRect(12, height - 44, Math.min(width - 24, 220), 30);
      context.fillStyle = '#e2e8f0';
      context.font = '600 15px "Segoe UI", sans-serif';
      context.fillText(screen.name, 22, height - 23);
      return;
    }
    if (!entries.length) {
      context.fillStyle = '#5b7184';
      context.font = '500 20px "Segoe UI", sans-serif';
      context.textAlign = 'center';
      context.fillText('ITA Meet recording', width / 2, height / 2);
      context.textAlign = 'left';
      return;
    }
    const cols = Math.ceil(Math.sqrt(entries.length));
    const rows = Math.ceil(entries.length / cols);
    const gap = 8;
    const cellW = (width - gap * (cols + 1)) / cols;
    const cellH = (height - gap * (rows + 1)) / rows;
    entries.forEach((entry, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const x = gap + col * (cellW + gap);
      const y = gap + row * (cellH + gap);
      const video = entry.element;
      const ratio = video.videoWidth / Math.max(1, video.videoHeight);
      const targetRatio = cellW / cellH;
      let dw = cellW;
      let dh = cellH;
      if (ratio > targetRatio) dh = cellW / ratio;
      else dw = cellH * ratio;
      context.save();
      context.beginPath();
      context.roundRect(x, y, cellW, cellH, 12);
      context.clip();
      context.fillStyle = '#0d2033';
      context.fillRect(x, y, cellW, cellH);
      context.drawImage(video, x + (cellW - dw) / 2, y + (cellH - dh) / 2, dw, dh);
      context.restore();
      context.fillStyle = 'rgba(2,8,18,.6)';
      context.fillRect(x + 10, y + cellH - 34, Math.min(cellW - 20, 260), 24);
      context.fillStyle = '#e2e8f0';
      context.font = '600 13px "Segoe UI", sans-serif';
      context.fillText(entry.name, x + 18, y + cellH - 18);
    });
  }, []);

  const pumpChunks = useCallback(async () => {
    if (uploadingRef.current) return;
    uploadingRef.current = true;
    try {
      while (chunkQueueRef.current.length) {
        const blob = chunkQueueRef.current.shift()!;
        const id = recordingIdRef.current;
        if (!id) break;
        let attempts = 0;
        let ok = false;
        while (attempts < 3 && !ok) {
          attempts += 1;
          try {
            await api(`/recordings/${id}/chunks?index=${chunkIndexRef.current}`, {
              method: 'POST',
              rawBody: blob,
              headers: { 'Content-Type': 'video/webm' },
            });
            chunkIndexRef.current += 1;
            ok = true;
          } catch {
            await new Promise((resolve) => setTimeout(resolve, 600 * attempts));
          }
        }
        if (!ok) onError('A recording chunk could not be uploaded. Keep this tab open and try again.');
      }
    } finally {
      uploadingRef.current = false;
    }
  }, [onError]);

  const start = useCallback(async () => {
    if (recording || starting) return;
    setStarting(true);
    try {
      const result = await api<{ recording: { id: number } }>('/recordings', { method: 'POST', body: { meeting_id: meetingId } });
      recordingIdRef.current = result.recording.id;
      chunkIndexRef.current = 0;
      chunkQueueRef.current = [];
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      canvasRef.current = canvas;
      const audioContext = new AudioContext();
      await audioContext.resume().catch(() => {});
      const destination = audioContext.createMediaStreamDestination();
      audioContextRef.current = audioContext;
      destinationRef.current = destination;
      videosRef.current.clear();
      audioSourcesRef.current.clear();
      attachTracks();
      refreshRef.current = window.setInterval(attachTracks, 4000);
      const canvasStream = canvas.captureStream(30);
      const mixed = new MediaStream([...canvasStream.getVideoTracks(), ...destination.stream.getAudioTracks()]);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';
      const recorder = new MediaRecorder(mixed, { mimeType: mime, videoBitsPerSecond: 2_800_000, audioBitsPerSecond: 128_000 });
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunkQueueRef.current.push(event.data);
          void pumpChunks();
        }
      };
      recorder.start(5000);
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setElapsed(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000)), 1000);
      const loop = () => {
        drawFrame();
        animationRef.current = window.requestAnimationFrame(loop);
      };
      animationRef.current = window.requestAnimationFrame(loop);
      socket?.emit('recording:started', { recording_id: result.recording.id });
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not start recording.');
      cleanup();
    } finally {
      setStarting(false);
    }
  }, [attachTracks, drawFrame, meetingId, onError, pumpChunks, recording, socket, starting]);

  function cleanup() {
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
    if (refreshRef.current) clearInterval(refreshRef.current);
    animationRef.current = null;
    timerRef.current = null;
    refreshRef.current = null;
    for (const entry of videosRef.current.values()) {
      entry.element.srcObject = null;
      entry.element.remove();
    }
    videosRef.current.clear();
    for (const node of audioSourcesRef.current.values()) {
      try { node.disconnect(); } catch { /* noop */ }
    }
    audioSourcesRef.current.clear();
    void audioContextRef.current?.close().catch(() => {});
    audioContextRef.current = null;
    destinationRef.current = null;
    recorderRef.current = null;
    canvasRef.current = null;
  }

  const stop = useCallback(async () => {
    if (!recording || stoppingRef.current) return;
    stoppingRef.current = true;
    const recorder = recorderRef.current;
    const id = recordingIdRef.current;
    const duration = Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000));
    try {
      if (recorder && recorder.state !== 'inactive') {
        await new Promise<void>((resolve) => {
          recorder.addEventListener('stop', () => resolve(), { once: true });
          recorder.stop();
        });
      }
      await pumpChunks();
      if (id) {
        await api(`/recordings/${id}/complete`, { method: 'POST', body: { duration_sec: duration } });
        socket?.emit('recording:stopped', { recording_id: id });
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not finalize recording.');
    } finally {
      cleanup();
      setRecording(false);
      setElapsed(0);
      recordingIdRef.current = null;
      stoppingRef.current = false;
    }
  }, [onError, pumpChunks, recording, socket]);

  useEffect(() => () => {
    try { recorderRef.current?.stop(); } catch { /* noop */ }
    cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { recording, starting, elapsed, start, stop };
}

