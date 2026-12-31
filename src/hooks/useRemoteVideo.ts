'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  hasLiveVideoTrack,
  playRemoteVideoWithFallback,
} from '@/lib/webrtc';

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
      void playRemoteVideoWithFallback(video).then((outcome) => {
        if (cancelled || outcome === 'aborted') return;
        setAudioBlocked(outcome === 'muted');
      });
    };

    const retryIfPaused = () => {
      if (!cancelled && video.paused) {
        tryPlay();
      }
    };

    video.addEventListener('loadedmetadata', retryIfPaused);
    const tracks = remoteStream.getTracks();
    for (const track of tracks) {
      track.addEventListener('unmute', retryIfPaused);
    }
    tryPlay();

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', retryIfPaused);
      for (const track of tracks) {
        track.removeEventListener('unmute', retryIfPaused);
      }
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
