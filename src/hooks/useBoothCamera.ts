'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  classifyCameraError,
  detectTrackFacingMode,
  listVideoDevices,
  queryCameraPermission,
  stopMediaStream,
  switchBoothCameraStream,
  type CameraErrorKind,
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

interface CameraRequest {
  target: CameraSwitchTarget;
  seq: number;
  forcePrompt: boolean;
  manualRetry: boolean;
}

export function useBoothCamera({
  enabled,
  audio,
  fallbackErrorMessage,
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
  const [cameraErrorKind, setCameraErrorKind] =
    useState<CameraErrorKind | null>(null);
  const cameraErrorKindRef = useRef<CameraErrorKind | null>(null);
  cameraErrorKindRef.current = cameraErrorKind;
  const [retryBlockedCount, setRetryBlockedCount] = useState<number>(0);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const [request, setRequest] = useState<CameraRequest>({
    target: { kind: 'default' },
    seq: 0,
    forcePrompt: false,
    manualRetry: false,
  });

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

  // Auto-resume when permission transitions out of 'denied' (avoid firing on initial prompt -> granted)
  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    let permStatus: PermissionStatus | null = null;
    let prevState: PermissionState | null = null;

    const handlePermissionChange = () => {
      if (disposed || !permStatus) return;
      const nextState = permStatus.state;
      const wasDenied =
        prevState === 'denied' ||
        cameraErrorKindRef.current === 'permission-denied';
      prevState = nextState;

      if (
        wasDenied &&
        (nextState === 'granted' || nextState === 'prompt') &&
        !localStreamRef.current
      ) {
        setRequest((prev) => ({
          target: { kind: 'default' },
          seq: prev.seq + 1,
          forcePrompt: true,
          manualRetry: false,
        }));
      }
    };

    void queryCameraPermission().then((status) => {
      if (disposed || !status) return;
      permStatus = status;
      prevState = status.state;
      status.addEventListener?.('change', handlePermissionChange);
    });

    return () => {
      disposed = true;
      permStatus?.removeEventListener?.('change', handlePermissionChange);
    };
  }, [enabled]);

  // Re-check when returning to the tab after changing OS/browser Settings (helps Safari/mobile)
  useEffect(() => {
    if (
      !enabled ||
      cameraErrorKind !== 'permission-denied' ||
      typeof document === 'undefined'
    ) {
      return;
    }

    let disposed = false;

    const handleVisibility = () => {
      if (
        disposed ||
        document.visibilityState !== 'visible' ||
        localStreamRef.current
      ) {
        return;
      }
      void queryCameraPermission().then((status) => {
        if (disposed || localStreamRef.current) return;
        // Only auto-retry if Permissions API is unavailable (Safari) or state is no longer denied
        if (!status || status.state !== 'denied') {
          setRequest((prev) => ({
            target: { kind: 'default' },
            seq: prev.seq + 1,
            forcePrompt: true,
            manualRetry: false,
          }));
        }
      });
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, cameraErrorKind]);

  useEffect(() => {
    if (!enabled) {
      clearSwitchErrorTimer();
      setSwitchError(null);
      setSwitchingCamera(false);
      setCameraError(null);
      setCameraErrorKind(null);
      setRetryBlockedCount(0);
      // Clear any stale explicit switch target so re-entering the booth starts cleanly.
      setRequest((prev) =>
        prev.target.kind === 'default' && !prev.forcePrompt && !prev.manualRetry
          ? prev
          : {
              target: { kind: 'default' },
              seq: prev.seq,
              forcePrompt: false,
              manualRetry: false,
            }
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

    if (isExplicitSwitch) {
      clearSwitchErrorTimer();
      setSwitchError(null);
      setSwitchingCamera(true);
    } else if (!request.manualRetry) {
      setCameraError(null);
      setCameraErrorKind(null);
    }

    const run = async () => {
      // On automatic page load (not a manual Retry click), skip hammering getUserMedia if already blocked.
      if (!isExplicitSwitch && !request.forcePrompt) {
        const status = await queryCameraPermission();
        if (cancelled) return;
        if (status?.state === 'denied') {
          const denied = classifyCameraError(
            Object.assign(new Error('Permission denied'), {
              name: 'NotAllowedError',
            }),
            { fallbackMessage: fallbackErrorMessage }
          );
          setCameraError(denied.message);
          setCameraErrorKind(denied.kind);
          return;
        }
      }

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

        setCameraError(null);
        setCameraErrorKind(null);
        setRetryBlockedCount(0);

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

        if (!result.recovered && resolvedFacing !== prevSnapshot.facingMode) {
          const nextMirror = resolvedFacing !== 'environment';
          setMirror(nextMirror);
          onMirrorChangeRef.current?.(nextMirror);
        }
      } catch (err: unknown) {
        if (cancelled) return;
        localStreamRef.current = null;
        setLocalStream(null);
        onStreamChangeRef.current?.(null);

        const classified = classifyCameraError(err, {
          fallbackMessage: fallbackErrorMessage,
        });
        setCameraError(classified.message);
        setCameraErrorKind(classified.kind);
        if (classified.kind === 'permission-denied' && request.manualRetry) {
          setRetryBlockedCount((n) => n + 1);
        }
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
        forcePrompt: false,
        manualRetry: false,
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
      forcePrompt: false,
      manualRetry: false,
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
      forcePrompt: true,
      manualRetry: true,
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
    cameraErrorKind,
    retryBlockedCount,
    switchError,
    selectDevice,
    flipCamera,
    toggleMirror,
    retryCamera,
  };
}
