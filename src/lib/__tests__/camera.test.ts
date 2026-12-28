import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCameraConstraintCandidates,
  classifyCameraError,
  detectTrackFacingMode,
  getCameraUnblockHint,
  isPermissionDeniedError,
  pickDeviceForFacing,
  pickNextCameraDevice,
  queryCameraPermission,
  startCameraStream,
  stopVideoTracks,
  switchBoothCameraStream,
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

function makeFakeTrack(opts: {
  kind: 'video' | 'audio';
  id?: string;
  deviceId?: string;
  facingMode?: string;
  label?: string;
  readyState?: MediaStreamTrackState;
  onStop?: () => void;
}): MediaStreamTrack {
  let state: MediaStreamTrackState = opts.readyState ?? 'live';
  const track = {
    id: opts.id ?? `${opts.kind}-${Math.random()}`,
    kind: opts.kind,
    label: opts.label ?? '',
    get readyState() {
      return state;
    },
    stop: vi.fn(() => {
      state = 'ended';
      opts.onStop?.();
    }),
    getSettings: () => ({
      ...(opts.deviceId ? { deviceId: opts.deviceId } : {}),
      ...(opts.facingMode ? { facingMode: opts.facingMode } : {}),
    }),
  };
  return track as unknown as MediaStreamTrack;
}

function makeFakeStream(tracks: MediaStreamTrack[]): MediaStream {
  return {
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
    getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
  } as unknown as MediaStream;
}

describe('camera constraint, facing & switch helpers', () => {
  const originalMediaDevices = navigator.mediaDevices;
  const originalMediaStream = globalThis.MediaStream;

  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: originalMediaDevices,
    });
    if (originalMediaStream) {
      globalThis.MediaStream = originalMediaStream;
    } else {
      // @ts-expect-error test cleanup when MediaStream is undefined in Node
      delete globalThis.MediaStream;
    }
    vi.restoreAllMocks();
  });

  function installFakeMediaStreamCtor() {
    globalThis.MediaStream = class FakeMediaStream {
      private tracks: MediaStreamTrack[];
      constructor(tracks: MediaStreamTrack[] = []) {
        this.tracks = [...tracks];
      }
      getTracks() {
        return this.tracks;
      }
      getVideoTracks() {
        return this.tracks.filter((t) => t.kind === 'video');
      }
      getAudioTracks() {
        return this.tracks.filter((t) => t.kind === 'audio');
      }
    } as unknown as typeof MediaStream;
  }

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
    const fakeStream = makeFakeStream([]);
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

  it('detectTrackFacingMode uses track settings first, falls back to rear/front labels, and does not misclassify external USB webcams', () => {
    const envTrack = makeFakeTrack({
      kind: 'video',
      label: 'Camera',
      facingMode: 'environment',
      deviceId: 'cam-2',
    });
    expect(detectTrackFacingMode(envTrack)).toBe('environment');

    const labeledBackTrack = makeFakeTrack({
      kind: 'video',
      label: 'camera2 0, facing back',
      deviceId: 'cam-back',
    });
    expect(detectTrackFacingMode(labeledBackTrack)).toBe('environment');

    const externalWebcam = makeFakeTrack({
      kind: 'video',
      label: 'Logitech External USB Webcam',
      deviceId: 'usb-1',
    });
    expect(detectTrackFacingMode(externalWebcam)).toBeNull();

    const deviceFallbackTrack = makeFakeTrack({
      kind: 'video',
      label: '',
      deviceId: 'cam-front',
    });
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

  it('pickNextCameraDevice cycles round-robin across 2+ cameras and ignores empty stubs', () => {
    const threeCams = [
      makeDevice('cam-a', 'Built-in Webcam'),
      makeDevice('', ''),
      makeDevice('cam-b', 'Logitech USB'),
      makeDevice('cam-c', 'OBS Virtual Camera'),
    ];
    expect(pickNextCameraDevice(threeCams, 'cam-a')?.deviceId).toBe('cam-b');
    expect(pickNextCameraDevice(threeCams, 'cam-b')?.deviceId).toBe('cam-c');
    expect(pickNextCameraDevice(threeCams, 'cam-c')?.deviceId).toBe('cam-a');
    expect(pickNextCameraDevice([makeDevice('cam-only', 'Built-in')], 'cam-only')).toBeNull();
  });

  it('switchBoothCameraStream cycles desktop webcams round-robin without falsely setting hintFacing to environment', async () => {
    const oldVideo = makeFakeTrack({ kind: 'video', deviceId: 'cam-a' });
    const usbVideo = makeFakeTrack({
      kind: 'video',
      deviceId: 'cam-b',
      label: 'Logitech USB Webcam',
    });
    const getUserMedia = vi
      .fn()
      // exact HD + bare exact + non-exact facingMode fail/stay on cam-a
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      // round-robin deviceId switch opens Logitech USB
      .mockResolvedValueOnce(makeFakeStream([usbVideo]));

    const desktopDevices = [
      makeDevice('cam-a', 'Integrated Webcam'),
      makeDevice('cam-b', 'Logitech USB Webcam'),
      makeDevice('cam-c', 'OBS Virtual Camera'),
    ];
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: vi.fn(async () => desktopDevices),
      },
    });

    const result = await switchBoothCameraStream({
      target: { kind: 'facing', facingMode: 'environment' },
      prevStream: makeFakeStream([oldVideo]),
      prevDeviceId: 'cam-a',
      prevFacingMode: 'user',
      knownDevices: desktopDevices,
      wantAudio: false,
      releaseDelayMs: 0,
    });

    expect(result?.recovered).toBe(false);
    expect(result?.hintFacing).toBeUndefined();
    expect(result?.stream.getVideoTracks()).toEqual([usbVideo]);
  });

  it('switchBoothCameraStream rejects wrong-facing default webcam in non-exact fallback so 3-webcam desktop cycles to camera 3 without un-mirroring', async () => {
    const usbVideo = makeFakeTrack({
      kind: 'video',
      deviceId: 'cam-b',
      label: 'Logitech USB Webcam',
    });
    const defaultFrontAgain = makeFakeTrack({
      kind: 'video',
      deviceId: 'cam-a',
      label: 'Integrated Webcam',
    });
    const obsVideo = makeFakeTrack({
      kind: 'video',
      deviceId: 'cam-c',
      label: 'OBS Virtual Camera',
    });

    const desktopDevices = [
      makeDevice('cam-a', 'Integrated Webcam'),
      makeDevice('cam-b', 'Logitech USB Webcam'),
      makeDevice('cam-c', 'OBS Virtual Camera'),
    ];
    const getUserMedia = vi
      .fn()
      // exact HD + bare exact fail
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      // non-exact returns OS default Integrated Webcam ('user' != 'environment') -> rejected & stopped
      .mockResolvedValueOnce(makeFakeStream([defaultFrontAgain]))
      // round-robin pickNextCameraDevice advances cam-b -> cam-c
      .mockResolvedValueOnce(makeFakeStream([obsVideo]));

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: vi.fn(async () => desktopDevices),
      },
    });

    const result = await switchBoothCameraStream({
      target: { kind: 'facing', facingMode: 'environment' },
      prevStream: makeFakeStream([usbVideo]),
      prevDeviceId: 'cam-b',
      prevFacingMode: 'user',
      knownDevices: desktopDevices,
      wantAudio: false,
      releaseDelayMs: 0,
    });

    expect(defaultFrontAgain.stop).toHaveBeenCalledTimes(1);
    expect(result?.recovered).toBe(false);
    expect(result?.hintFacing).toBeUndefined();
    expect(result?.stream.getVideoTracks()).toEqual([obsVideo]);
  });

  it('stopVideoTracks stops video tracks without touching audio tracks', () => {
    const videoTrack = makeFakeTrack({ kind: 'video' });
    const audioTrack = makeFakeTrack({ kind: 'audio' });
    const stream = makeFakeStream([videoTrack, audioTrack]);

    stopVideoTracks(stream);
    expect(videoTrack.stop).toHaveBeenCalledTimes(1);
    expect(audioTrack.stop).not.toHaveBeenCalled();
  });

  it('switchBoothCameraStream stops old video BEFORE calling getUserMedia and preserves live Duo audio without re-requesting mic', async () => {
    installFakeMediaStreamCtor();
    const events: string[] = [];

    const oldVideo = makeFakeTrack({
      kind: 'video',
      deviceId: 'front-1',
      facingMode: 'user',
      onStop: () => events.push('stop-old-video'),
    });
    const liveAudio = makeFakeTrack({ kind: 'audio', id: 'mic-1' });
    const prevStream = makeFakeStream([oldVideo, liveAudio]);

    const newBackVideo = makeFakeTrack({
      kind: 'video',
      deviceId: 'back-1',
      facingMode: 'environment',
    });
    const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
      events.push('getUserMedia');
      expect(constraints.audio).toBe(false);
      return makeFakeStream([newBackVideo]);
    });

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia, enumerateDevices: vi.fn(async () => []) },
    });

    const result = await switchBoothCameraStream({
      target: { kind: 'facing', facingMode: 'environment' },
      prevStream,
      prevDeviceId: 'front-1',
      prevFacingMode: 'user',
      wantAudio: true,
      releaseDelayMs: 0,
    });

    expect(events).toEqual(['stop-old-video', 'getUserMedia']);
    expect(result?.recovered).toBe(false);
    expect(result?.stream.getVideoTracks()).toEqual([newBackVideo]);
    expect(result?.stream.getAudioTracks()).toEqual([liveAudio]);
    expect(liveAudio.stop).not.toHaveBeenCalled();
  });

  it('switchBoothCameraStream never re-requests audio during explicit switch when prevStream had no audio', async () => {
    const oldVideo = makeFakeTrack({ kind: 'video', deviceId: 'front-1' });
    const newVideo = makeFakeTrack({ kind: 'video', deviceId: 'back-1' });
    const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
      expect(constraints.audio).toBe(false);
      return makeFakeStream([newVideo]);
    });

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia, enumerateDevices: vi.fn(async () => []) },
    });

    const result = await switchBoothCameraStream({
      target: { kind: 'facing', facingMode: 'environment' },
      prevStream: makeFakeStream([oldVideo]),
      prevDeviceId: 'front-1',
      prevFacingMode: 'user',
      wantAudio: true,
      releaseDelayMs: 0,
    });

    expect(result?.recovered).toBe(false);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('switchBoothCameraStream falls back to verified non-exact facingMode on non-English multi-lens devices', async () => {
    const oldVideo = makeFakeTrack({ kind: 'video', deviceId: 'cam-front' });
    const rearVideo = makeFakeTrack({ kind: 'video', deviceId: 'cam-rear-jp' });

    const getUserMedia = vi
      .fn()
      // exact HD + exact bare fail on Android WebView
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      // non-exact facingMode succeeds and opens a different deviceId
      .mockResolvedValueOnce(makeFakeStream([rearVideo]));

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: vi.fn(async () => [
          makeDevice('cam-front', '前面カメラ'),
          makeDevice('cam-rear-jp', '背面カメラ 0'),
          makeDevice('cam-rear-jp-2', '背面カメラ 1'),
        ]),
      },
    });

    const result = await switchBoothCameraStream({
      target: { kind: 'facing', facingMode: 'environment' },
      prevStream: makeFakeStream([oldVideo]),
      prevDeviceId: 'cam-front',
      prevFacingMode: 'user',
      wantAudio: false,
      releaseDelayMs: 0,
    });

    expect(result?.recovered).toBe(false);
    expect(result?.stream.getVideoTracks()).toEqual([rearVideo]);
  });

  it('switchBoothCameraStream rejects silent front-camera return on non-exact fallback and auto-recovers previous camera', async () => {
    installFakeMediaStreamCtor();
    const oldVideo = makeFakeTrack({ kind: 'video', deviceId: 'front-1' });
    const liveAudio = makeFakeTrack({ kind: 'audio', id: 'mic-1' });
    const sameFrontAgain = makeFakeTrack({ kind: 'video', deviceId: 'front-1' });
    const recoveredFront = makeFakeTrack({ kind: 'video', deviceId: 'front-1' });

    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      // non-exact silently returns the same front camera -> must be rejected & stopped
      .mockResolvedValueOnce(makeFakeStream([sameFrontAgain]))
      // auto-recovery re-opens previous camera
      .mockResolvedValueOnce(makeFakeStream([recoveredFront]));

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia, enumerateDevices: vi.fn(async () => []) },
    });

    const result = await switchBoothCameraStream({
      target: { kind: 'facing', facingMode: 'environment' },
      prevStream: makeFakeStream([oldVideo, liveAudio]),
      prevDeviceId: 'front-1',
      prevFacingMode: 'user',
      wantAudio: true,
      releaseDelayMs: 0,
    });

    expect(sameFrontAgain.stop).toHaveBeenCalledTimes(1);
    expect(result?.recovered).toBe(true);
    expect(result?.switchError).toContain('switched back');
    expect(result?.stream.getVideoTracks()).toEqual([recoveredFront]);
    expect(result?.stream.getAudioTracks()).toEqual([liveAudio]);
  });

  it('startCameraStream short-circuits on video-only NotAllowedError without hammering generic fallback, but still falls back from audio-denied in Duo mode', async () => {
    const denied = Object.assign(new Error('Permission denied'), {
      name: 'NotAllowedError',
    });

    // Solo (video-only): stops after 1 attempt instead of also calling { video: true }
    const soloGum = vi.fn().mockRejectedValue(denied);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: soloGum },
    });
    await expect(startCameraStream({ audio: false })).rejects.toThrow(
      'Permission denied'
    );
    expect(soloGum).toHaveBeenCalledTimes(1);

    // Duo (audio + video): audio denied -> falls back to video-only and succeeds
    const camOnlyStream = makeFakeStream([makeFakeTrack({ kind: 'video' })]);
    const duoGum = vi
      .fn()
      .mockRejectedValueOnce(denied)
      .mockResolvedValueOnce(camOnlyStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: duoGum },
    });
    await expect(startCameraStream({ audio: true })).resolves.toBe(
      camOnlyStream
    );
    expect(duoGum).toHaveBeenCalledTimes(2);
    expect(duoGum).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ audio: false })
    );
  });

  it('classifyCameraError maps permission, hardware, busy, insecure-context, and unsupported failures', () => {
    const denied = Object.assign(new Error('Permission denied'), {
      name: 'NotAllowedError',
    });
    expect(isPermissionDeniedError(denied)).toBe(true);
    expect(classifyCameraError(denied, { isSecureContext: true }).kind).toBe(
      'permission-denied'
    );

    expect(
      classifyCameraError(new Error('Camera access is not supported'), {
        isSecureContext: false,
      }).kind
    ).toBe('insecure-context');

    expect(
      classifyCameraError(new Error('Camera access is not supported'), {
        isSecureContext: true,
      }).kind
    ).toBe('unsupported');

    expect(
      classifyCameraError(
        Object.assign(new Error('Requested device not found'), {
          name: 'NotFoundError',
        }),
        { isSecureContext: true }
      ).kind
    ).toBe('not-found');

    expect(
      classifyCameraError(
        Object.assign(new Error('Could not start video source'), {
          name: 'NotReadableError',
        }),
        { isSecureContext: true }
      ).kind
    ).toBe('in-use');
  });

  it('getCameraUnblockHint tailors steps by platform and browser', () => {
    expect(
      getCameraUnblockHint(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
      )
    ).toContain('Website Settings');

    expect(
      getCameraUnblockHint(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36'
      )
    ).toContain('Permissions');

    expect(
      getCameraUnblockHint(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0'
      )
    ).toContain('crossed-out camera');

    expect(
      getCameraUnblockHint(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
      )
    ).toContain('Settings for This Website');

    expect(
      getCameraUnblockHint(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36'
      )
    ).toContain('reconnect automatically');
  });

  it('queryCameraPermission returns PermissionStatus when supported and null on failure', async () => {
    const originalPermissions = navigator.permissions;
    try {
      const fakeStatus = { state: 'denied' } as PermissionStatus;
      Object.defineProperty(navigator, 'permissions', {
        configurable: true,
        value: { query: vi.fn(async () => fakeStatus) },
      });
      expect(await queryCameraPermission()).toBe(fakeStatus);

      Object.defineProperty(navigator, 'permissions', {
        configurable: true,
        value: { query: vi.fn(async () => Promise.reject(new TypeError())) },
      });
      expect(await queryCameraPermission()).toBeNull();
    } finally {
      Object.defineProperty(navigator, 'permissions', {
        configurable: true,
        value: originalPermissions,
      });
    }
  });
});
