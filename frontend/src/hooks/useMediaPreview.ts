import { useCallback, useEffect, useRef, useState } from 'react';

export interface MediaPreferences {
  cameraId: string;
  microphoneId: string;
  speakerId: string;
  micOn: boolean;
  camOn: boolean;
}

const STORAGE_KEY = 'itameet.media.prefs';

function loadPrefs(): MediaPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MediaPreferences>;
      return {
        cameraId: parsed.cameraId || '',
        microphoneId: parsed.microphoneId || '',
        speakerId: parsed.speakerId || '',
        micOn: parsed.micOn !== false,
        camOn: parsed.camOn !== false,
      };
    }
  } catch {
    // ignore
  }
  return { cameraId: '', microphoneId: '', speakerId: '', micOn: true, camOn: true };
}

export function useMediaPreview() {
  const [prefs, setPrefs] = useState<MediaPreferences>(loadPrefs);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [starting, setStarting] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationRef = useRef<number | null>(null);

  const enumerate = useCallback(async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list);
    } catch {
      setDevices([]);
    }
  }, []);

  const stopStream = useCallback(() => {
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    setStream((current) => {
      current?.getTracks().forEach((track) => track.stop());
      return null;
    });
  }, []);

  const startStream = useCallback(async (next: MediaPreferences) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser does not support camera and microphone access.');
      setStarting(false);
      return;
    }
    setStarting(true);
    setError('');
    stopStream();
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: next.microphoneId ? { exact: next.microphoneId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: {
          deviceId: next.cameraId ? { exact: next.cameraId } : undefined,
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
      });
      media.getAudioTracks().forEach((track) => { track.enabled = next.micOn; });
      media.getVideoTracks().forEach((track) => { track.enabled = next.camOn; });
      setStream(media);
      await enumerate();

      if (media.getAudioTracks().length) {
        const context = new AudioContext();
        const source = context.createMediaStreamSource(media);
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        audioContextRef.current = context;
        analyserRef.current = analyser;
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteFrequencyData(data);
          let sum = 0;
          for (const value of data) sum += value;
          setMicLevel(Math.min(100, Math.round((sum / data.length / 90) * 100)));
          animationRef.current = requestAnimationFrame(tick);
        };
        animationRef.current = requestAnimationFrame(tick);
      }
    } catch (err) {
      const name = (err as DOMException)?.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setError('Camera and microphone permission was blocked. Allow access in your browser, then try again.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setError('No camera or microphone was found. You can still join and listen.');
      } else {
        setError('Could not start the camera preview. You can still join and adjust devices in the room.');
      }
      await enumerate();
    } finally {
      setStarting(false);
    }
  }, [enumerate, stopStream]);

  useEffect(() => {
    void startStream(prefs);
    return () => stopStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      void videoRef.current.play().catch(() => {});
    }
  }, [stream]);

  const update = useCallback((patch: Partial<MediaPreferences>, restart = false) => {
    setPrefs((current) => {
      const next = { ...current, ...patch };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      if (restart) void startStream(next);
      else {
        if (stream) {
          stream.getAudioTracks().forEach((track) => { track.enabled = next.micOn; });
          stream.getVideoTracks().forEach((track) => { track.enabled = next.camOn; });
        }
        if (!next.micOn) setMicLevel(0);
      }
      return next;
    });
  }, [startStream, stream]);

  const testSpeaker = useCallback(() => {
    try {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 520;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.45);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.5);
      oscillator.onended = () => { void context.close().catch(() => {}); };
    } catch {
      // ignore
    }
  }, []);

  return { prefs, devices, stream, error, micLevel, starting, videoRef, update, testSpeaker, retry: () => void startStream(prefs) };
}
