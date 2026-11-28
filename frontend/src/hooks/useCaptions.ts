import { useEffect, useRef, useState } from 'react';

interface CaptionSegment {
  text: string;
  start_ms: number;
  end_ms: number;
}

export function useCaptions(enabled: boolean, onSegment: (segment: CaptionSegment) => void) {
  const [interim, setInterim] = useState('');
  const [supported] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  });
  const [error, setError] = useState('');
  const recognitionRef = useRef<any>(null);
  const enabledRef = useRef(enabled);
  const onSegmentRef = useRef(onSegment);
  const startedAtRef = useRef(Date.now());

  useEffect(() => { enabledRef.current = enabled; }, [enabled]);
  useEffect(() => { onSegmentRef.current = onSegment; }, [onSegment]);

  useEffect(() => {
    if (!enabled || !supported) {
      recognitionRef.current?.stop?.();
      recognitionRef.current = null;
      setInterim('');
      return;
    }
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) return;
    let stopped = false;
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language || 'en-US';
    recognition.maxAlternatives = 1;
    startedAtRef.current = Date.now();
    recognition.onresult = (event: any) => {
      let live = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = String(result[0]?.transcript || '').trim();
        if (!text) continue;
        if (result.isFinal) {
          const now = Date.now() - startedAtRef.current;
          onSegmentRef.current({ text, start_ms: Math.max(0, now - 4000), end_ms: now });
        } else {
          live += ` ${text}`;
        }
      }
      setInterim(live.trim());
    };
    recognition.onerror = (event: any) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setError('Microphone permission is required for live captions.');
        stopped = true;
      } else if (event.error === 'network') {
        setError('Live captions need a network connection for speech recognition.');
      }
    };
    recognition.onend = () => {
      setInterim('');
      if (!stopped && enabledRef.current) {
        window.setTimeout(() => {
          try { recognition.start(); } catch { /* already started */ }
        }, 350);
      }
    };
    try {
      recognition.start();
      recognitionRef.current = recognition;
    } catch {
      setError('Could not start live captions in this browser.');
    }
    return () => {
      stopped = true;
      try { recognition.stop(); } catch { /* noop */ }
      recognitionRef.current = null;
    };
  }, [enabled, supported]);

  return { interim, supported, error, clearError: () => setError('') };
}
