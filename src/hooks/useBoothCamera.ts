'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  detectTrackFacingMode,
  listVideoDevices,
  pickDeviceForFacing,
  startCameraStream,
  stopMediaStream,
  stopVideoTracks,
  waitForCameraRelease,
  type CameraFacingMode,
} from '@/lib/camera';

export interface UseBoothCameraOptions {
  enabled: boolean;
  audio: boolean;
  fallbackErrorMessage?: string;
  onStreamChange?: (stream: MediaStream | null) => void;
  onMirrorChange?: (mirrored: boolean) => void;
}

type CameraTarget =
  | { kind: 'default' }
  | { kind: 'device'; deviceId: string }
  | { kind: 'facing'; facingMode: CameraFacingMode };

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
    target: CameraTarget;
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
      if (localStreamRef.current) {
        onStreamChangeRef.current?.(null);
        stopMediaStream(localStreamRef.current);
        localStreamRef.current = null;
        setLocalStream(null);
      }
      return;
    }

    let cancelled = false;
    const isExplicitSwitch = request.target.kind !== 'default';
    const prevSnapshot = { ...activeSnapshotRef.current };
    setCameraError(null);
    if (isExplicitSwitch) {
      clearSwitchErrorTimer();
      setSwitchError(null);
      setSwitchingCamera(true);
    }

    const run = async () => {
      // Preserve live audio tracks across Duo camera flips so voice chat does not drop.
      const prevStream = localStreamRef.current;
      const liveAudioTracks = audio
        ? (prevStream
            ?.getAudioTracks()
            .filter((t) => t.readyState === 'live') ?? [])
        : [];
      const hadVideo = Boolean(prevStream?.getVideoTracks().length);

      // Mobile hardware cannot hold front & rear cameras open concurrently: stop video first.
      if (hadVideo) {
        stopVideoTracks(prevStream);
        await waitForCameraRelease(80);
      }
      if (cancelled) return;

      const needAudio = audio && liveAudioTracks.length === 0;

      const acquireTarget = async (): Promise<MediaStream> => {
        if (request.target.kind === 'device') {
          return startCameraStream({
            deviceId: request.target.deviceId,
            audio: needAudio,
            strictTarget: true,
          });
        }
        if (request.target.kind === 'facing') {
          try {
            return await startCameraStream({
              facingMode: request.target.facingMode,
              audio: needAudio,
              strictTarget: true,
            });
          } catch (facingErr) {
            const knownDevices =
              devicesRef.current.length > 0
                ? devicesRef.current
                : await listVideoDevices();
            const fallbackDevice = pickDeviceForFacing(
              knownDevices,
              request.target.facingMode,
              prevSnapshot.deviceId
            );
            if (!fallbackDevice) throw facingErr;
            return startCameraStream({
              deviceId: fallbackDevice.deviceId,
              audio: needAudio,
              strictTarget: true,
            });
          }
        }
        return startCameraStream({
          facingMode: prevSnapshot.facingMode,
          audio: needAudio,
          strictTarget: false,
        });
      };

      const applyOpenedStream = async (
        opened: MediaStream,
        hintFacing?: CameraFacingMode
      ) => {
        if (cancelled) {
          stopMediaStream(opened);
          return;
        }
        const finalStream =
          liveAudioTracks.length > 0
            ? new MediaStream([...opened.getVideoTracks(), ...liveAudioTracks])
            : opened;
        if (liveAudioTracks.length > 0) {
          // Stop any duplicate audio tracks from `opened` if the browser returned any
          for (const extraAudio of opened.getAudioTracks()) {
            try {
              extraAudio.stop();
            } catch {
              // ignore
            }
          }
        }

        localStreamRef.current = finalStream;
        setLocalStream(finalStream);
        onStreamChangeRef.current?.(finalStream);

        const videoDevices = await listVideoDevices();
        if (cancelled) return;
        devicesRef.current = videoDevices;
        setDevices(videoDevices);

        const activeTrack = finalStream.getVideoTracks()[0];
        const activeId = activeTrack?.getSettings()?.deviceId;
        const resolvedFacing: CameraFacingMode =
          detectTrackFacingMode(activeTrack, videoDevices) ??
          hintFacing ??
          prevSnapshot.facingMode;

        setActiveDeviceId(activeId);
        setFacingMode(resolvedFacing);
        activeSnapshotRef.current = {
          deviceId: activeId,
          facingMode: resolvedFacing,
        };

        if (isExplicitSwitch && resolvedFacing !== prevSnapshot.facingMode) {
          const nextMirror = resolvedFacing !== 'environment';
          setMirror(nextMirror);
          onMirrorChangeRef.current?.(nextMirror);
        }
      };

      try {
        const opened = await acquireTarget();
        const hintFacing =
          request.target.kind === 'facing'
            ? request.target.facingMode
            : undefined;
        await applyOpenedStream(opened, hintFacing);
      } catch (err: unknown) {
        if (cancelled) return;

        // Explicit camera switch failed (e.g., unusable depth/macro lens): recover previous camera.
        if (isExplicitSwitch && hadVideo) {
          showSwitchError(
            "Couldn't open that camera — switched back to your previous camera."
          );
          try {
            const recovered = await startCameraStream({
              deviceId: prevSnapshot.deviceId,
              facingMode: prevSnapshot.facingMode,
              audio: needAudio,
              strictTarget: false,
            });
            await applyOpenedStream(recovered, prevSnapshot.facingMode);
            return;
          } catch {
            // Fall through to fatal camera error if recovery also fails
          }
        }

        if (liveAudioTracks.length > 0) {
          for (const t of liveAudioTracks) {
            try {
              t.stop();
            } catch {
              // ignore
            }
          }
        }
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
  }, [enabled, audio, request, fallbackErrorMessage, clearSwitchErrorTimer, showSwitchError]);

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
