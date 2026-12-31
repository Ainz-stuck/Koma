'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { hasLiveVideoTrack } from '@/lib/webrtc';

/**
 * Attaches a remote WebRTC MediaStream to a <video> element with autoplay
 * recovery: if the browser blocks unmuted autoplay, retries muted so live
 * video never freezes on a black frame and exposes `unmuteAudio` for a 1-tap pill.
 */
export function useRemoteVideo(
  remoteStream: MediaStream | null | undefined,
  reattachKey?: unknown
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const hasVideo = hasLiveVideoTrack(remoteStream);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!remoteStream) {
      if (video.srcObject) {
        video.srcObject = null;
      }
      setAudioBlocked(false);
      return;
    }

    if (video.srcObject !== remoteStream) {
      video.srcObject = remoteStream;
    }

    let cancelled = false;

    const tryPlay = () => {
      if (cancelled) return;
      video.muted = false;
      void video.play().then(
        () => {
          if (!cancelled) setAudioBlocked(false);
        },
        (err: unknown) => {
          if (cancelled) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          video.muted = true;
          void video.play().then(
            () => {
              if (!cancelled) setAudioBlocked(true);
            },
            () => {
              if (!cancelled) setAudioBlocked(true);
            }
          );
        }
      );
    };

    const onLoadedMetadata = () => {
      if (video.paused) {
        tryPlay();
      }
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    tryPlay();

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
    };
  }, [remoteStream, reattachKey]);

  const unmuteAudio = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    void video.play().then(
      () => setAudioBlocked(false),
      () => {
        video.muted = true;
        setAudioBlocked(true);
      }
    );
  }, []);

  return { videoRef, hasVideo, audioBlocked, unmuteAudio };
}
