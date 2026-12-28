import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCameraConstraintCandidates,
  detectTrackFacingMode,
  pickDeviceForFacing,
  startCameraStream,
  stopVideoTracks,
} from '../camera';

function makeDevice(deviceId: string, label: string): MediaDeviceInfo {
  return {
    deviceId,
    groupId: '',
    kind: 'videoinput',
    label,
    toJSON() {
      return {};
    },
  } as MediaDeviceInfo;
}

describe('camera constraint & facing helpers', () => {
  const originalMediaDevices = navigator.mediaDevices;

  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: originalMediaDevices,
    });
    vi.restoreAllMocks();
  });

  it('strict deviceId switch tries HD exact then bare exact without falling back to generic front camera', () => {
    const candidates = buildCameraConstraintCandidates({
      deviceId: 'back-1',
      audio: false,
      strictTarget: true,
    });

    expect(candidates).toEqual([
      {
        video: {
          width: { ideal: 1280 },
          height: { ideal: 960 },
          deviceId: { exact: 'back-1' },
        },
        audio: false,
      },
      {
        video: { deviceId: { exact: 'back-1' } },
        audio: false,
      },
    ]);
  });

  it('strict facingMode switch uses exact environment constraints without generic fallback', () => {
    const candidates = buildCameraConstraintCandidates({
      facingMode: 'environment',
      audio: true,
      strictTarget: true,
    });

    expect(candidates[0]).toEqual({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 960 },
        facingMode: { exact: 'environment' },
      },
      audio: true,
    });
    expect(candidates[1]).toEqual({
      video: { facingMode: { exact: 'environment' } },
      audio: true,
    });
    expect(candidates.some((c) => c.video === true)).toBe(false);
  });

  it('non-strict initial startup keeps graceful audio-off and generic fallbacks', () => {
    const candidates = buildCameraConstraintCandidates({
      facingMode: 'user',
      audio: true,
      strictTarget: false,
    });

    expect(candidates[candidates.length - 1]).toEqual({
      video: true,
      audio: false,
    });
    expect(candidates.some((c) => c.audio === false)).toBe(true);
  });

  it('startCameraStream falls back from HD exact deviceId to bare exact deviceId', async () => {
    const fakeStream = { getTracks: () => [] } as unknown as MediaStream;
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      .mockResolvedValueOnce(fakeStream);

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const stream = await startCameraStream({
      deviceId: 'back-main',
      audio: false,
      strictTarget: true,
    });

    expect(stream).toBe(fakeStream);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {
      video: { deviceId: { exact: 'back-main' } },
      audio: false,
    });
  });

  it('startCameraStream rejects cleanly on strict switch failure instead of silently opening front camera', async () => {
    const getUserMedia = vi
      .fn()
      .mockRejectedValue(new Error('NotReadableError'));

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    await expect(
      startCameraStream({
        facingMode: 'environment',
        audio: false,
        strictTarget: true,
      })
    ).rejects.toThrow('NotReadableError');
    expect(getUserMedia).toHaveBeenCalledTimes(2);
  });

  it('detectTrackFacingMode uses track settings first and falls back to labels', () => {
    const envTrack = {
      label: 'Camera',
      getSettings: () => ({ facingMode: 'environment', deviceId: 'cam-2' }),
    } as unknown as MediaStreamTrack;
    expect(detectTrackFacingMode(envTrack)).toBe('environment');

    const labeledBackTrack = {
      label: 'camera2 0, facing back',
      getSettings: () => ({ deviceId: 'cam-back' }),
    } as unknown as MediaStreamTrack;
    expect(detectTrackFacingMode(labeledBackTrack)).toBe('environment');

    const deviceFallbackTrack = {
      label: '',
      getSettings: () => ({ deviceId: 'cam-front' }),
    } as unknown as MediaStreamTrack;
    expect(
      detectTrackFacingMode(deviceFallbackTrack, [
        makeDevice('cam-front', 'FaceTime HD Camera'),
      ])
    ).toBe('user');
  });

  it('pickDeviceForFacing prefers primary rear lens over macro/depth/telephoto lenses', () => {
    const devices = [
      makeDevice('front-1', 'camera2 1, facing front'),
      makeDevice('back-macro', 'camera2 4, facing back (macro)'),
      makeDevice('back-depth', 'camera2 5, facing back depth'),
      makeDevice('back-main', 'camera2 0, facing back'),
    ];

    expect(pickDeviceForFacing(devices, 'environment', 'front-1')?.deviceId).toBe(
      'back-main'
    );
  });

  it('pickDeviceForFacing falls back to the alternate camera on unlabeled 2-camera devices', () => {
    const devices = [makeDevice('cam-a', ''), makeDevice('cam-b', '')];
    expect(pickDeviceForFacing(devices, 'environment', 'cam-a')?.deviceId).toBe(
      'cam-b'
    );
  });

  it('stopVideoTracks stops video tracks without touching audio tracks', () => {
    const stopVideo = vi.fn();
    const stopAudio = vi.fn();
    const stream = {
      getVideoTracks: () => [{ stop: stopVideo }],
      getAudioTracks: () => [{ stop: stopAudio }],
    } as unknown as MediaStream;

    stopVideoTracks(stream);
    expect(stopVideo).toHaveBeenCalledTimes(1);
    expect(stopAudio).not.toHaveBeenCalled();
  });
});
