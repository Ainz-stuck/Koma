'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { drawSourceCover } from '@/lib/camera';
import {
  createFaceLandmarker,
  drawFaceProp,
  type FaceLandmarkerHandle,
} from '@/lib/faceProps';
import {
  createSelfieSegmenter,
  renderSegmentedScene,
  type SelfieSegmenterHandle,
} from '@/lib/segmentation';
import type { FacePropId, SplitSceneId } from '@/types/booth';

export type VisionModelStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

/**
 * Lazily loads MediaPipe SelfieSegmenter and FaceLandmarker only when needed,
 * and closes both cleanly on unmount.
 */
export function useMediaPipeHandles(
  needSegmenter: boolean,
  needFaceLandmarker: boolean
): {
  segmenter: SelfieSegmenterHandle | null;
  segmenterStatus: VisionModelStatus;
  faceLandmarker: FaceLandmarkerHandle | null;
  faceLandmarkerStatus: VisionModelStatus;
} {
  const [segmenter, setSegmenter] = useState<SelfieSegmenterHandle | null>(
    null
  );
  const segmenterRef = useRef<SelfieSegmenterHandle | null>(null);
  const [segmenterStatus, setSegmenterStatus] =
    useState<VisionModelStatus>('idle');

  const [faceLandmarker, setFaceLandmarker] =
    useState<FaceLandmarkerHandle | null>(null);
  const faceLandmarkerRef = useRef<FaceLandmarkerHandle | null>(null);
  const [faceLandmarkerStatus, setFaceLandmarkerStatus] =
    useState<VisionModelStatus>('idle');

  useEffect(() => {
    return () => {
      segmenterRef.current?.close();
      segmenterRef.current = null;
      faceLandmarkerRef.current?.close();
      faceLandmarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!needSegmenter) return;
    if (segmenterRef.current) {
      setSegmenterStatus('ready');
      return;
    }

    let cancelled = false;
    setSegmenterStatus('loading');

    createSelfieSegmenter()
      .then((handle) => {
        if (cancelled) {
          handle?.close();
          return;
        }
        if (handle) {
          segmenterRef.current = handle;
          setSegmenter(handle);
          setSegmenterStatus('ready');
        } else {
          setSegmenterStatus('unavailable');
        }
      })
      .catch(() => {
        if (!cancelled) setSegmenterStatus('unavailable');
      });

    return () => {
      cancelled = true;
    };
  }, [needSegmenter]);

  useEffect(() => {
    if (!needFaceLandmarker) return;
    if (faceLandmarkerRef.current) {
      setFaceLandmarkerStatus('ready');
      return;
    }

    let cancelled = false;
    setFaceLandmarkerStatus('loading');

    createFaceLandmarker()
      .then((handle) => {
        if (cancelled) {
          handle?.close();
          return;
        }
        if (handle) {
          faceLandmarkerRef.current = handle;
          setFaceLandmarker(handle);
          setFaceLandmarkerStatus('ready');
        } else {
          setFaceLandmarkerStatus('unavailable');
        }
      })
      .catch(() => {
        if (!cancelled) setFaceLandmarkerStatus('unavailable');
      });

    return () => {
      cancelled = true;
    };
  }, [needFaceLandmarker]);

  return {
    segmenter,
    segmenterStatus,
    faceLandmarker,
    faceLandmarkerStatus,
  };
}

export interface LiveCanvasPreviewOptions {
  enabled: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  targetWidth: number;
  targetHeight: number;
  mirror: boolean;
  showSegmented: boolean;
  segmenter: SelfieSegmenterHandle | null;
  splitScene: SplitSceneId;
  side: 'full' | 'left' | 'right';
  showFaceProp: boolean;
  faceLandmarker: FaceLandmarkerHandle | null;
  faceProp: FacePropId;
}

/**
 * Shared requestAnimationFrame loop compositing AI background cutout and/or AR face props.
 * Skips redundant inference when video.currentTime has not advanced (saves 50-75% GPU/CPU on 60-144Hz screens).
 */
export function useLiveCanvasPreview({
  enabled,
  videoRef,
  canvasRef,
  targetWidth,
  targetHeight,
  mirror,
  showSegmented,
  segmenter,
  splitScene,
  side,
  showFaceProp,
  faceLandmarker,
  faceProp,
}: LiveCanvasPreviewOptions): void {
  useEffect(() => {
    if (!enabled) return;
    let rafId = 0;
    let lastVideoTime = -1;

    const render = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2) {
        const videoTime = video.currentTime;
        const frameChanged = lastVideoTime < 0 || videoTime !== lastVideoTime;

        if (frameChanged) {
          lastVideoTime = videoTime;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
              canvas.width = targetWidth;
              canvas.height = targetHeight;
            }
            const ts = performance.now();
            if (showSegmented && segmenter) {
              renderSegmentedScene(ctx, video, segmenter, {
                width: targetWidth,
                height: targetHeight,
                mirror,
                sceneId: splitScene,
                side,
                timestampMs: ts,
              });
            } else {
              drawSourceCover(ctx, video, targetWidth, targetHeight, mirror);
            }

            if (showFaceProp && faceLandmarker) {
              const faces = faceLandmarker.detectForVideo(video, ts);
              if (faces && faces.length > 0) {
                drawFaceProp(ctx, faceProp, faces, {
                  width: targetWidth,
                  height: targetHeight,
                  srcWidth: video.videoWidth,
                  srcHeight: video.videoHeight,
                  mirror,
                });
              }
            }
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [
    enabled,
    videoRef,
    canvasRef,
    targetWidth,
    targetHeight,
    mirror,
    showSegmented,
    segmenter,
    splitScene,
    side,
    showFaceProp,
    faceLandmarker,
    faceProp,
  ]);
}
