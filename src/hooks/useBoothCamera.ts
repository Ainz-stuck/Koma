'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  detectTrackFacingMode,
  listVideoDevices,
  stopMediaStream,
  switchBoothCameraStream,
  type CameraFacingMode,
  type CameraSwitchTarget,
} from '@/lib/camera';

export interface UseBoothCameraOptions {
  enabled: boolean;
  audio: boolean;
  fallbackErrorMessage?: string;
  onStreamChange?: (stream: MediaStream | null) => void;
  onMirrorChange?: (mirrored: boolean) => void;
}

interface ActiveSnapshot {
  deviceId?: string;
  facingMode: CameraFacingMode;
}

export function useBoothCamera({
  enabled,
  audio,
  fallbackErrorMessage = 'Camera access was denied. Check browser permissions or upload photos instead.',
  onStreamChange,
  onMirrorChange,
}: UseBoothCameraOptions) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const devicesRef = useRef<MediaDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | undefined>(
    undefined
  );
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('user');
  const activeSnapshotRef = useRef<ActiveSnapshot>({ facingMode: 'user' });
  const [mirror, setMirror] = useState<boolean>(true);
  const [switchingCamera, setSwitchingCamera] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const [request, setRequest] = useState<{
    target: CameraSwitchTarget;
    seq: number;
  }>({ target: { kind: 'default' }, seq: 0 });

  const onStreamChangeRef = useRef(onStreamChange);
  onStreamChangeRef.current = onStreamChange;
  const onMirrorChangeRef = useRef(onMirrorChange);
  onMirrorChangeRef.current = onMirrorChange;
  const switchErrorTimerRef = useRef<number | null>(null);

  const clearSwitchErrorTimer = useCallback(() => {
    if (switchErrorTimerRef.current !== null) {
      window.clearTimeout(switchErrorTimerRef.current);
      switchErrorTimerRef.current = null;
    }
  }, []);

  const showSwitchError = useCallback(
    (msg: string) => {
      clearSwitchErrorTimer();
      setSwitchError(msg);
      switchErrorTimerRef.current = window.setTimeout(() => {
        switchErrorTimerRef.current = null;
        setSwitchError(null);
      }, 4500);
    },
    [clearSwitchErrorTimer]
  );

  // Refresh device list when cameras are plugged/unplugged
  useEffect(() => {
    if (
      !enabled ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.addEventListener !== 'function'
    ) {
      return;
    }
    const handleDeviceChange = () => {
      void listVideoDevices().then((list) => {
        devicesRef.current = list;
        setDevices(list);
      });
    };
    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener(
        'devicechange',
        handleDeviceChange
      );
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      clearSwitchErrorTimer();
      setSwitchError(null);
      setSwitchingCamera(false);
      // Clear any stale explicit switch target so re-entering the booth starts cleanly.
      setRequest((prev) =>
        prev.target.kind === 'default'
          ? prev
          : { target: { kind: 'default' }, seq: prev.seq }
      );
      if (localStreamRef.current) {
        onStreamChangeRef.current?.(null);
        stopMediaStream(localStreamRef.current);
        localStreamRef.current = null;
        setLocalStream(null);
      }
      return;
    }

    let cancelled = false;
    const prevStream = localStreamRef.current;
    const hadVideo = Boolean(prevStream?.getVideoTracks().length);
    const isExplicitSwitch = request.target.kind !== 'default' && hadVideo;
    const prevSnapshot = { ...activeSnapshotRef.current };

    setCameraError(null);
    if (isExplicitSwitch) {
      clearSwitchErrorTimer();
      setSwitchError(null);
      setSwitchingCamera(true);
    }

    const run = async () => {
      try {
        const result = await switchBoothCameraStream({
          target: isExplicitSwitch ? request.target : { kind: 'default' },
          prevStream,
          prevDeviceId: prevSnapshot.deviceId,
          prevFacingMode: prevSnapshot.facingMode,
          knownDevices: devicesRef.current,
          wantAudio: audio,
          isCancelled: () => cancelled,
        });
        if (!result || cancelled) return;

        if (result.switchError) {
          showSwitchError(result.switchError);
        }

        localStreamRef.current = result.stream;
        setLocalStream(result.stream);
        onStreamChangeRef.current?.(result.stream);

        const videoDevices = await listVideoDevices();
        if (cancelled) return;
        devicesRef.current = videoDevices;
        setDevices(videoDevices);

        const activeTrack = result.stream.getVideoTracks()[0];
        const activeId = activeTrack?.getSettings()?.deviceId;
        const resolvedFacing: CameraFacingMode =
          detectTrackFacingMode(activeTrack, videoDevices) ??
          result.hintFacing ??
          prevSnapshot.facingMode;

        setActiveDeviceId(activeId);
        setFacingMode(resolvedFacing);
        activeSnapshotRef.current = {
          deviceId: activeId,
          facingMode: resolvedFacing,
        };

        if (
          isExplicitSwitch &&
          !result.recovered &&
          resolvedFacing !== prevSnapshot.facingMode
        ) {
          const nextMirror = resolvedFacing !== 'environment';
          setMirror(nextMirror);
          onMirrorChangeRef.current?.(nextMirror);
        }
      } catch (err: unknown) {
        if (cancelled) return;
        localStreamRef.current = null;
        setLocalStream(null);
        onStreamChangeRef.current?.(null);

        const message =
          err instanceof Error ? err.message : fallbackErrorMessage;
        setCameraError(message);
      } finally {
        if (!cancelled) {
          setSwitchingCamera(false);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [
    enabled,
    audio,
    request,
    fallbackErrorMessage,
    clearSwitchErrorTimer,
    showSwitchError,
  ]);

  // Ensure camera and timers are fully torn down on unmount
  useEffect(() => {
    return () => {
      clearSwitchErrorTimer();
      if (localStreamRef.current) {
        onStreamChangeRef.current?.(null);
        stopMediaStream(localStreamRef.current);
        localStreamRef.current = null;
      }
    };
  }, [clearSwitchErrorTimer]);

  const selectDevice = useCallback(
    (deviceId: string) => {
      if (!deviceId || switchingCamera) return;
      if (deviceId === activeSnapshotRef.current.deviceId) return;
      setRequest((prev) => ({
        target: { kind: 'device', deviceId },
        seq: prev.seq + 1,
      }));
    },
    [switchingCamera]
  );

  const flipCamera = useCallback(() => {
    if (switchingCamera) return;
    const nextFacing: CameraFacingMode =
      activeSnapshotRef.current.facingMode === 'environment'
        ? 'user'
        : 'environment';
    setRequest((prev) => ({
      target: { kind: 'facing', facingMode: nextFacing },
      seq: prev.seq + 1,
    }));
  }, [switchingCamera]);

  const toggleMirror = useCallback(() => {
    setMirror((prev) => {
      const next = !prev;
      onMirrorChangeRef.current?.(next);
      return next;
    });
  }, []);

  const retryCamera = useCallback(() => {
    setRequest((prev) => ({
      target: { kind: 'default' },
      seq: prev.seq + 1,
    }));
  }, []);

  return {
    localStream,
    devices,
    activeDeviceId,
    facingMode,
    mirror,
    switchingCamera,
    cameraError,
    switchError,
    selectDevice,
    flipCamera,
    toggleMirror,
    retryCamera,
  };
}
