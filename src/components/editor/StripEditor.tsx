'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import dynamic from 'next/dynamic';
import { nanoid } from 'nanoid';
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowsInSimple,
  ArrowsOutSimple,
  ArrowUUpLeft,
  ArrowUUpRight,
  ArrowUpRight,
  Camera,
  Check,
  Eraser,
  FilmStrip,
  Pause,
  PenNib,
  Play,
  ShareNetwork,
  X,
} from '@phosphor-icons/react';
import type {
  BoothStyleId,
  CapturedShot,
  DoodleStroke,
  EditorPatch,
  EditorState,
  PartnerCursor,
  StickerInstance,
} from '@/types/booth';
import { getStickerById } from '@/lib/stickers';
import {
  getActiveShots,
  getLayoutSpec,
  hasAnyLiveFrames,
  renderStripToCanvas,
} from '@/lib/stripRenderer';
import { saveStripSnapshot } from '@/lib/galleryDb';
import { playPhotoDrop } from '@/lib/sound';
import {
  BezelCard,
  Eyebrow,
  IslandButton,
  Reveal,
} from '@/components/ui/StudioPrimitives';
import { StripEditorDock, type DockTab } from './StripEditorDock';

const ExportShareModal = dynamic(
  () => import('./ExportShareModal').then((m) => m.ExportShareModal),
  { ssr: false }
);

export interface StripEditorProps {
  editor: EditorState;
  shots: CapturedShot[];
  selectedIndices: number[];
  mode: 'solo' | 'duo' | 'upload';
  boothStyle: BoothStyleId;
  initialRecordId?: string;
  partnerCursor?: PartnerCursor | null;
  onPatch: (patch: EditorPatch) => void;
  onCursorMove?: (cursor: { x: number; y: number; active: boolean }) => void;
  onRetake?: () => void;
  onBackToSelect?: () => void;
}

const MAX_HISTORY = 40;
const STICKER_BASE_UNIT_FRAC = 0.22;

const clamp = (val: number, min: number, max: number) =>
  Math.min(max, Math.max(min, val));

function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function strokeHitTest(
  stroke: DoodleStroke,
  x: number,
  y: number,
  threshold = 0.032
): boolean {
  const pts = stroke.points;
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    return Math.hypot(x - pts[0].x, y - pts[0].y) <= threshold;
  }
  for (let i = 1; i < pts.length; i++) {
    const d = distPointToSegment(
      x,
      y,
      pts[i - 1].x,
      pts[i - 1].y,
      pts[i].x,
      pts[i].y
    );
    if (d <= threshold) return true;
  }
  return false;
}

export function StripEditor({
  editor,
  shots,
  selectedIndices,
  mode,
  boothStyle,
  initialRecordId,
  partnerCursor,
  onPatch,
  onCursorMove,
  onRetake,
  onBackToSelect,
}: StripEditorProps) {
  const [activeTab, setActiveTab] = useState<DockTab>('frames');
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(
    null
  );
  const [mobileStageExpanded, setMobileStageExpanded] = useState(false);

  // Doodle tool state
  const [doodleColor, setDoodleColor] = useState('#161311');
  const [doodleSize, setDoodleSize] = useState(8);
  const [doodleMode, setDoodleMode] = useState<'ink' | 'neon'>('ink');
  const [eraserActive, setEraserActive] = useState(false);
  const [liveStroke, setLiveStroke] = useState<Array<{
    x: number;
    y: number;
  }> | null>(null);

  // Live strip animation playback
  const [isPlayingLive, setIsPlayingLive] = useState(false);
  const [liveFrameIndex, setLiveFrameIndex] = useState(0);

  // Undo / redo stacks
  const [undoStack, setUndoStack] = useState<EditorState[]>([]);
  const [redoStack, setRedoStack] = useState<EditorState[]>([]);

  // Save & Export states
  const [exportOpen, setExportOpen] = useState(false);
  const closeExport = useCallback(() => setExportOpen(false), []);
  const [savingRoll, setSavingRoll] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [savedRecordId, setSavedRecordId] = useState<string | null>(
    initialRecordId ?? null
  );

  useEffect(() => {
    setSavedRecordId(initialRecordId ?? null);
  }, [initialRecordId]);

  // Stage & canvas refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const renderSeqRef = useRef(0);
  const lastCursorSentRef = useRef(0);

  // Active sticker drag / transform gesture
  const gestureRef = useRef<
    | {
        kind: 'drag';
        stickerId: string;
        pointerId: number;
        offsetX: number;
        offsetY: number;
        lastEmit: number;
        startSnapshot: EditorState;
        pushedUndo: boolean;
        moved: boolean;
        pendingChanges?: Partial<Omit<StickerInstance, 'id'>>;
      }
    | {
        kind: 'transform';
        stickerId: string;
        pointerId: number;
        centerX: number;
        centerY: number;
        startDist: number;
        startAngle: number;
        startScale: number;
        startRotation: number;
        lastEmit: number;
        startSnapshot: EditorState;
        pushedUndo: boolean;
        moved: boolean;
        pendingChanges?: Partial<Omit<StickerInstance, 'id'>>;
      }
    | null
  >(null);

  const drawingPointerIdRef = useRef<number | null>(null);
  const liveStrokeRef = useRef<Array<{ x: number; y: number }>>([]);
  const eraseSnapshotTakenRef = useRef(false);

  const spec = useMemo(() => getLayoutSpec(editor.layout), [editor.layout]);

  const activeShots = useMemo(
    () => getActiveShots(shots, selectedIndices, editor.layout),
    [shots, selectedIndices, editor.layout]
  );

  const hasLiveClips = useMemo(
    () => hasAnyLiveFrames(editor, shots, selectedIndices),
    [editor, shots, selectedIndices]
  );

  const filterPreviewSrc = activeShots[0]?.dataUrl ?? shots[0]?.dataUrl ?? null;

  const pushUndoSnapshot = useCallback((snapshot: EditorState) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snapshot]);
    setRedoStack([]);
  }, []);

  const commitPatch = useCallback(
    (patch: EditorPatch, recordUndo = true) => {
      if (recordUndo) {
        pushUndoSnapshot(editor);
      }
      onPatch(patch);
    },
    [editor, onPatch, pushUndoSnapshot]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((stack) => stack.slice(0, -1));
    setRedoStack((stack) => [...stack.slice(-(MAX_HISTORY - 1)), editor]);
    onPatch({ type: 'replace-state', state: prev });
  }, [undoStack, editor, onPatch]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((stack) => stack.slice(0, -1));
    setUndoStack((stack) => [...stack.slice(-(MAX_HISTORY - 1)), editor]);
    onPatch({ type: 'replace-state', state: next });
  }, [redoStack, editor, onPatch]);

  // Clear selection if selected sticker was deleted remotely or via undo
  useEffect(() => {
    if (
      selectedStickerId &&
      !editor.stickers.some((s) => s.id === selectedStickerId)
    ) {
      setSelectedStickerId(null);
    }
  }, [editor.stickers, selectedStickerId]);

  // Keyboard shortcuts: Ctrl+Z / Ctrl+Y / Delete selected sticker
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          if (isTextInput) return;
          e.preventDefault();
          handleUndo();
          return;
        }
        if (key === 'y' || (key === 'z' && e.shiftKey)) {
          if (isTextInput) return;
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (
        !isTextInput &&
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedStickerId
      ) {
        e.preventDefault();
        commitPatch({ type: 'sticker-remove', id: selectedStickerId });
        setSelectedStickerId(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, selectedStickerId, commitPatch]);

  // Live Strip ~10fps animation interval
  useEffect(() => {
    if (!isPlayingLive || !hasLiveClips) {
      setLiveFrameIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setLiveFrameIndex((i) => i + 1);
    }, 100);
    return () => window.clearInterval(timer);
  }, [isPlayingLive, hasLiveClips]);

  // Render preview canvas whenever editor, shots, selectedIndices, or liveFrameIndex change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const seq = ++renderSeqRef.current;
    const previewScale = Math.min(
      0.55,
      1100 / Math.max(spec.width, spec.height)
    );

    void renderStripToCanvas(canvas, editor, shots, {
      scale: previewScale,
      selectedIndices,
      liveFrameIndex: isPlayingLive && hasLiveClips ? liveFrameIndex : undefined,
      shouldCancel: () => renderSeqRef.current !== seq,
    }).catch(() => {
      // Ignore transient image decode cancellations
    });

    return () => {
      if (renderSeqRef.current === seq) {
        renderSeqRef.current += 1;
      }
    };
  }, [
    editor,
    shots,
    selectedIndices,
    spec.width,
    spec.height,
    isPlayingLive,
    hasLiveClips,
    liveFrameIndex,
  ]);

  // Normalized stage coordinates helper
  const getNormalizedPoint = useCallback((clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return { x: 0.5, y: 0.5, rect: null as DOMRect | null };
    const rect = el.getBoundingClientRect();
    const x = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const y = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    return { x, y, rect };
  }, []);

  // Partner cursor emission (~30Hz)
  const emitLocalCursor = useCallback(
    (clientX: number, clientY: number, active: boolean) => {
      if (!onCursorMove) return;
      const now = performance.now();
      if (active && now - lastCursorSentRef.current < 33) return;
      lastCursorSentRef.current = now;
      const { x, y } = getNormalizedPoint(clientX, clientY);
      onCursorMove({ x, y, active });
    },
    [onCursorMove, getNormalizedPoint]
  );

  // Save to Film Roll button handler
  const handleSaveToFilmRoll = async () => {
    if (savingRoll || shots.length === 0) return;
    setSavingRoll(true);
    setSaveError(null);
    try {
      const id = await saveStripSnapshot({
        id: savedRecordId,
        mode,
        boothStyle,
        shots,
        selectedIndices,
        editor,
      });
      setSavedRecordId(id);
      playPhotoDrop();
      setSavedToast(true);
      window.setTimeout(() => setSavedToast(false), 2200);
    } catch {
      const msg =
        'Could not save to local Film Roll (storage may be full or restricted). Use Export & Share to download.';
      setSaveError(msg);
      setStatusMessage(msg);
    } finally {
      setSavingRoll(false);
    }
  };

  // Sticker drag pointer down
  const handleStickerPointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    sticker: StickerInstance
  ) => {
    if (activeTab === 'doodle') return;
    e.stopPropagation();
    const { x, y } = getNormalizedPoint(e.clientX, e.clientY);
    setSelectedStickerId(sticker.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    gestureRef.current = {
      kind: 'drag',
      stickerId: sticker.id,
      pointerId: e.pointerId,
      offsetX: sticker.x - x,
      offsetY: sticker.y - y,
      lastEmit: 0,
      startSnapshot: editor,
      pushedUndo: false,
      moved: false,
    };
  };

  // Sticker corner handle resize + rotate pointer down
  const handleTransformPointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    sticker: StickerInstance
  ) => {
    e.stopPropagation();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const centerX = rect.left + sticker.x * rect.width;
    const centerY = rect.top + sticker.y * rect.height;
    const startDist = Math.max(
      12,
      Math.hypot(e.clientX - centerX, e.clientY - centerY)
    );
    const startAngle = Math.atan2(e.clientY - centerY, e.clientX - centerX);

    setSelectedStickerId(sticker.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    gestureRef.current = {
      kind: 'transform',
      stickerId: sticker.id,
      pointerId: e.pointerId,
      centerX,
      centerY,
      startDist,
      startAngle,
      startScale: sticker.scale,
      startRotation: sticker.rotation,
      lastEmit: 0,
      startSnapshot: editor,
      pushedUndo: false,
      moved: false,
    };
  };

  const computeGestureChanges = (
    gesture: NonNullable<typeof gestureRef.current>,
    clientX: number,
    clientY: number
  ): Partial<Omit<StickerInstance, 'id'>> => {
    if (gesture.kind === 'drag') {
      const { x, y } = getNormalizedPoint(clientX, clientY);
      return {
        x: clamp(x + gesture.offsetX, 0.02, 0.98),
        y: clamp(y + gesture.offsetY, 0.02, 0.98),
      };
    }

    const curDist = Math.max(
      12,
      Math.hypot(clientX - gesture.centerX, clientY - gesture.centerY)
    );
    const curAngle = Math.atan2(
      clientY - gesture.centerY,
      clientX - gesture.centerX
    );
    const scale = clamp(
      gesture.startScale * (curDist / gesture.startDist),
      0.35,
      3
    );
    const deltaDeg = ((curAngle - gesture.startAngle) * 180) / Math.PI;
    const rotation = Math.round(gesture.startRotation + deltaDeg);
    return { scale, rotation };
  };

  // Shared sticker pointer move/up
  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    emitLocalCursor(e.clientX, e.clientY, true);

    const gesture = gestureRef.current;
    if (gesture && gesture.pointerId === e.pointerId) {
      const changes = computeGestureChanges(gesture, e.clientX, e.clientY);
      gesture.moved = true;
      gesture.pendingChanges = changes;

      if (!gesture.pushedUndo) {
        pushUndoSnapshot(gesture.startSnapshot);
        gesture.pushedUndo = true;
      }

      const now = performance.now();
      if (now - gesture.lastEmit < 33) return;
      gesture.lastEmit = now;
      gesture.pendingChanges = undefined;

      onPatch({
        type: 'sticker-update',
        id: gesture.stickerId,
        changes,
      });
      return;
    }

    // Doodle draw / erase move
    if (activeTab === 'doodle' && drawingPointerIdRef.current === e.pointerId) {
      const { x, y } = getNormalizedPoint(e.clientX, e.clientY);

      if (eraserActive) {
        const hit = editor.doodles.find((stroke) => strokeHitTest(stroke, x, y));
        if (hit) {
          if (!eraseSnapshotTakenRef.current) {
            pushUndoSnapshot(editor);
            eraseSnapshotTakenRef.current = true;
          }
          onPatch({ type: 'doodle-remove', id: hit.id });
        }
        return;
      }

      const pts = liveStrokeRef.current;
      const last = pts[pts.length - 1];
      if (
        pts.length < 2000 &&
        (!last || Math.hypot(x - last.x, y - last.y) >= 0.003)
      ) {
        const next = [...pts, { x, y }];
        liveStrokeRef.current = next;
        setLiveStroke(next);
      }
    }
  };

  const handleStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activeTab !== 'doodle') {
      setSelectedStickerId(null);
      return;
    }

    const { x, y } = getNormalizedPoint(e.clientX, e.clientY);
    drawingPointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (eraserActive) {
      eraseSnapshotTakenRef.current = false;
      const hit = editor.doodles.find((stroke) => strokeHitTest(stroke, x, y));
      if (hit) {
        pushUndoSnapshot(editor);
        eraseSnapshotTakenRef.current = true;
        onPatch({ type: 'doodle-remove', id: hit.id });
      }
      return;
    }

    const initial = [{ x, y }];
    liveStrokeRef.current = initial;
    setLiveStroke(initial);
  };

  const finishStagePointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (gesture && gesture.pointerId === e.pointerId) {
      gestureRef.current = null;
      if (gesture.moved) {
        const finalChanges =
          e.type === 'pointerup'
            ? computeGestureChanges(gesture, e.clientX, e.clientY)
            : gesture.pendingChanges;
        if (finalChanges) {
          onPatch({
            type: 'sticker-update',
            id: gesture.stickerId,
            changes: finalChanges,
          });
        }
      }
      return;
    }

    if (drawingPointerIdRef.current === e.pointerId) {
      drawingPointerIdRef.current = null;
      eraseSnapshotTakenRef.current = false;

      if (!eraserActive && liveStrokeRef.current.length > 0) {
        const stroke: DoodleStroke = {
          id: `ddl_${nanoid(8)}`,
          color: doodleColor,
          size: doodleSize,
          mode: doodleMode,
          points: liveStrokeRef.current,
        };
        commitPatch({ type: 'doodle-add', stroke });
      }
      liveStrokeRef.current = [];
      setLiveStroke(null);
    }
  };

  const selectedSticker = useMemo(
    () => editor.stickers.find((s) => s.id === selectedStickerId) ?? null,
    [editor.stickers, selectedStickerId]
  );

  const stageAspect = spec.width / spec.height;
  const stageAspectCss = Number(stageAspect.toFixed(6));
  const isWideLayout = stageAspect >= 0.85;

  return (
    <div
      className={`mx-auto flex w-full max-w-7xl flex-col gap-4 px-3.5 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:gap-6 sm:px-6 sm:pb-14 ${
        mode === 'duo'
          ? 'pt-4 sm:pt-5'
          : 'pt-[calc(5rem+env(safe-area-inset-top))] sm:pt-[calc(6rem+env(safe-area-inset-top))]'
      }`}
    >
      {/* Top Studio Toolbar */}
      <Reveal>
        <BezelCard
          variant="cream"
          radius="xl"
          innerClassName="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-5 sm:py-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            {onBackToSelect && (
              <button
                type="button"
                onClick={onBackToSelect}
                className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-[background-color,color,border-color,transform] duration-500 ease-spring hover:border-ink hover:bg-ink hover:text-canvas active:scale-[0.98] sm:px-3.5 sm:py-2"
              >
                <ArrowLeft weight="light" className="h-3.5 w-3.5" />
                <span>Select Shots</span>
              </button>
            )}

            {onRetake && (
              <button
                type="button"
                onClick={onRetake}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-[background-color,color,border-color,transform] duration-500 ease-spring hover:border-line-strong hover:text-ink active:scale-[0.98] sm:px-3.5 sm:py-2"
              >
                <Camera weight="light" className="h-3.5 w-3.5" />
                <span>New Shoot</span>
              </button>
            )}

            <div className="flex items-center gap-0.5 rounded-full border border-line bg-surface p-1">
              <button
                type="button"
                onClick={() => {
                  handleUndo();
                  setStatusMessage('Undid last change.');
                }}
                disabled={undoStack.length === 0}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-full text-ink transition-[background-color,transform,opacity] duration-500 ease-spring hover:bg-subtle active:scale-95 disabled:opacity-30 after:absolute after:-inset-1 sm:h-8 sm:w-8 sm:after:inset-0"
              >
                <ArrowUUpLeft weight="light" className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  handleRedo();
                  setStatusMessage('Redid change.');
                }}
                disabled={redoStack.length === 0}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-full text-ink transition-[background-color,transform,opacity] duration-500 ease-spring hover:bg-subtle active:scale-95 disabled:opacity-30 after:absolute after:-inset-1 sm:h-8 sm:w-8 sm:after:inset-0"
              >
                <ArrowUUpRight weight="light" className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleSaveToFilmRoll}
              disabled={savingRoll || shots.length === 0}
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition-[background-color,color,border-color,transform] duration-500 ease-spring active:scale-[0.98] disabled:opacity-45 ${
                savedToast
                  ? 'border-accent/40 bg-accent/10 text-accent-fg'
                  : 'border-line-strong bg-surface text-ink hover:border-ink hover:bg-ink hover:text-canvas'
              }`}
            >
              {savedToast ? (
                <>
                  <Check weight="light" className="h-3.5 w-3.5 text-accent-fg" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <FilmStrip weight="light" className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Save to Film Roll</span>
                  <span className="sm:hidden">Save</span>
                </>
              )}
            </button>

            <IslandButton
              variant="coral"
              size="sm"
              leadingIcon={<ShareNetwork weight="light" className="h-3.5 w-3.5" />}
              icon={<ArrowUpRight weight="light" className="h-3.5 w-3.5" />}
              onClick={() => setExportOpen(true)}
            >
              Export &amp; Share
            </IslandButton>
          </div>
        </BezelCard>
      </Reveal>

      {/* Main Workspace: Editorial Print Stage + Right Tabbed Control Dock */}
      {saveError && (
        <div
          role="alert"
          className="rounded-xl border border-accent/35 bg-accent/10 px-4 py-2.5 text-xs font-medium text-accent-fg"
        >
          {saveError}
        </div>
      )}
      <div className="grid grid-cols-1 items-start gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_404px]">
        {/* Left/Center Live Strip Stage (sticky compact preview on tall mobile/tablet viewports) */}
        <Reveal
          delayMs={60}
          className="[@media(min-height:560px)]:sticky [@media(min-height:560px)]:top-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] [@media(min-height:560px)]:z-20 lg:static lg:z-auto"
        >
          <BezelCard
            as="section"
            variant="cream"
            radius="2xl"
            innerClassName="relative flex flex-col items-center justify-center px-3 py-3 sm:px-6 sm:py-5 lg:min-h-[calc(100dvh-13rem)] lg:px-8 lg:py-10"
          >
            {/* Stage Top Pill Controls */}
            <div className="mb-2.5 flex flex-wrap items-center justify-center gap-2 sm:mb-4 lg:mb-6 lg:gap-2.5">
              <Eyebrow tone="light">
                {editor.layout.replace('-', ' ')} · {mode}
              </Eyebrow>

              <button
                type="button"
                aria-pressed={mobileStageExpanded}
                aria-label={
                  mobileStageExpanded
                    ? 'Compact strip preview height'
                    : 'Expand strip preview height'
                }
                onClick={() => setMobileStageExpanded((v) => !v)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 py-1 text-[11px] font-medium text-ink transition-[background-color,border-color,transform] duration-300 ease-spring hover:border-ink/40 active:scale-[0.97] lg:hidden"
              >
                {mobileStageExpanded ? (
                  <>
                    <ArrowsInSimple
                      weight="light"
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <span>Compact</span>
                  </>
                ) : (
                  <>
                    <ArrowsOutSimple
                      weight="light"
                      className="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <span>Expand</span>
                  </>
                )}
              </button>

              {hasLiveClips && (
                <button
                  type="button"
                  aria-pressed={isPlayingLive}
                  aria-label={isPlayingLive ? 'Pause live strip motion' : 'Play live strip motion'}
                  onClick={() => {
                    setIsPlayingLive((p) => {
                      setStatusMessage(!p ? 'Live strip motion playing.' : 'Live strip motion paused.');
                      return !p;
                    });
                  }}
                  className={`inline-flex min-h-[34px] items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-medium transition-[transform,background-color,color,border-color,box-shadow] duration-500 ease-spring active:scale-[0.98] sm:min-h-[38px] sm:px-4 sm:py-1.5 ${
                    isPlayingLive
                      ? 'border-accent bg-accent text-[#FAFAFA] shadow-[0_12px_28px_-12px_rgba(204,50,34,0.55)]'
                      : 'border-line-strong bg-surface text-ink hover:border-accent/50'
                  }`}
                >
                  {isPlayingLive ? (
                    <>
                      <Pause weight="light" className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Live Playing</span>
                    </>
                  ) : (
                    <>
                      <Play weight="light" className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Live Strip</span>
                    </>
                  )}
                </button>
              )}

              {activeTab === 'doodle' && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3.5 py-1.5 text-xs font-medium text-ink">
                  {eraserActive ? (
                    <>
                      <Eraser weight="light" className="h-3.5 w-3.5 text-accent-fg" />
                      <span>Eraser active - tap strokes to remove</span>
                    </>
                  ) : (
                    <>
                      <PenNib weight="light" className="h-3.5 w-3.5 text-accent-fg" />
                      <span>Draw directly on strip</span>
                    </>
                  )}
                </span>
              )}
            </div>

            {/* Interactive Strip Canvas + Overlay */}
            <div
              ref={stageRef}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={finishStagePointer}
              onPointerCancel={finishStagePointer}
              onPointerLeave={(e) => emitLocalCursor(e.clientX, e.clientY, false)}
              style={{
                aspectRatio: `${spec.width} / ${spec.height}`,
                maxWidth: isWideLayout
                  ? `min(100%, 520px, calc(var(--stage-h) * ${stageAspectCss}))`
                  : `min(100%, calc(var(--stage-h) * ${stageAspectCss}))`,
              }}
              className={`relative h-auto w-full select-none rounded-md border border-line-strong shadow-[0_28px_64px_-24px_rgba(0,0,0,0.22),0_8px_20px_-10px_rgba(0,0,0,0.10)] dark:shadow-[0_28px_64px_-20px_rgba(0,0,0,0.65)] ${
                isWideLayout
                  ? mobileStageExpanded
                    ? '[--stage-h:min(54dvh,480px)] lg:[--stage-h:520px]'
                    : '[--stage-h:min(34dvh,290px)] sm:[--stage-h:min(38dvh,340px)] lg:[--stage-h:520px]'
                  : mobileStageExpanded
                    ? '[--stage-h:min(58dvh,540px)] lg:[--stage-h:min(66dvh,680px)]'
                    : '[--stage-h:min(36dvh,320px)] sm:[--stage-h:min(40dvh,370px)] lg:[--stage-h:min(66dvh,680px)]'
              } ${
                activeTab === 'doodle'
                  ? 'cursor-crosshair touch-none'
                  : 'cursor-default'
              }`}
            >
              <canvas
                ref={canvasRef}
                className="block h-full w-full rounded-md"
              />

              {/* Live In-Progress Doodle Preview Overlay */}
              {liveStroke && liveStroke.length > 0 && (
                <svg
                  viewBox={`0 0 ${spec.width} ${spec.height}`}
                  className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                >
                  {liveStroke.length === 1 ? (
                    <circle
                      cx={liveStroke[0].x * spec.width}
                      cy={liveStroke[0].y * spec.height}
                      r={Math.max(2, doodleSize * (spec.width / 600)) * 0.5}
                      fill={doodleColor}
                      style={
                        doodleMode === 'neon'
                          ? { filter: `drop-shadow(0 0 8px ${doodleColor})` }
                          : undefined
                      }
                    />
                  ) : (
                    <polyline
                      fill="none"
                      stroke={doodleColor}
                      strokeWidth={Math.max(2, doodleSize * (spec.width / 600))}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={
                        doodleMode === 'neon'
                          ? { filter: `drop-shadow(0 0 8px ${doodleColor})` }
                          : undefined
                      }
                      points={liveStroke
                        .map(
                          (p) =>
                            `${(p.x * spec.width).toFixed(1)},${(p.y * spec.height).toFixed(1)}`
                        )
                        .join(' ')}
                    />
                  )}
                </svg>
              )}

              {/* Interactive Sticker Selection & Transform Handles (stickers draw once on canvas) */}
              <div
                className={`absolute inset-0 ${
                  activeTab === 'doodle' ? 'pointer-events-none' : ''
                }`}
              >
                {editor.stickers.map((sticker) => {
                  const isCustom = Boolean(sticker.customSrc);
                  const def = isCustom
                    ? null
                    : getStickerById(sticker.stickerId);
                  const aspect = isCustom
                    ? (sticker.customAspect ?? 1)
                    : (def?.aspect ?? 1);
                  const baseUnit = Math.min(spec.width, spec.height);
                  const drawW = baseUnit * STICKER_BASE_UNIT_FRAC * sticker.scale;
                  const drawH = drawW / Math.max(0.25, aspect);
                  const widthPct = (drawW / spec.width) * 100;
                  const heightPct = (drawH / spec.height) * 100;
                  const isSelected = selectedStickerId === sticker.id;

                  const stickerName = isCustom
                    ? 'Custom photo'
                    : (def?.name ?? 'Sticker');

                  const handleStickerKeyDown = (
                    e: ReactKeyboardEvent<HTMLDivElement>
                  ) => {
                    if (e.target !== e.currentTarget) return;
                    const step = e.shiftKey ? 0.005 : 0.02;

                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedStickerId(sticker.id);
                      setStatusMessage(`Selected ${stickerName} sticker.`);
                      return;
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedStickerId(null);
                      return;
                    }
                    if (e.key === 'Delete' || e.key === 'Backspace') {
                      e.preventDefault();
                      e.stopPropagation();
                      commitPatch({ type: 'sticker-remove', id: sticker.id });
                      setSelectedStickerId(null);
                      setStatusMessage(`Removed ${stickerName} sticker.`);
                      return;
                    }

                    let changes: Partial<Omit<StickerInstance, 'id'>> | null = null;
                    let note = '';
                    if (e.key === 'ArrowLeft') {
                      changes = { x: clamp(sticker.x - step, 0.04, 0.96) };
                      note = 'Moved sticker left.';
                    } else if (e.key === 'ArrowRight') {
                      changes = { x: clamp(sticker.x + step, 0.04, 0.96) };
                      note = 'Moved sticker right.';
                    } else if (e.key === 'ArrowUp') {
                      changes = { y: clamp(sticker.y - step, 0.04, 0.96) };
                      note = 'Moved sticker up.';
                    } else if (e.key === 'ArrowDown') {
                      changes = { y: clamp(sticker.y + step, 0.04, 0.96) };
                      note = 'Moved sticker down.';
                    } else if (e.key === '+' || e.key === '=') {
                      const nextScale = clamp(Number((sticker.scale + 0.1).toFixed(2)), 0.35, 2.4);
                      changes = { scale: nextScale };
                      note = `Sticker size ${Math.round(nextScale * 100)} percent.`;
                    } else if (e.key === '-' || e.key === '_') {
                      const nextScale = clamp(Number((sticker.scale - 0.1).toFixed(2)), 0.35, 2.4);
                      changes = { scale: nextScale };
                      note = `Sticker size ${Math.round(nextScale * 100)} percent.`;
                    } else if (e.key === '[') {
                      const nextRot = ((sticker.rotation - 10 + 180) % 360 + 360) % 360 - 180;
                      changes = { rotation: Math.round(nextRot) };
                      note = `Rotated sticker to ${Math.round(nextRot)} degrees.`;
                    } else if (e.key === ']') {
                      const nextRot = ((sticker.rotation + 10 + 180) % 360 + 360) % 360 - 180;
                      changes = { rotation: Math.round(nextRot) };
                      note = `Rotated sticker to ${Math.round(nextRot)} degrees.`;
                    }

                    if (changes) {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedStickerId(sticker.id);
                      commitPatch({
                        type: 'sticker-update',
                        id: sticker.id,
                        changes,
                      });
                      setStatusMessage(note);
                    }
                  };

                  return (
                    <div
                      key={sticker.id}
                      role="button"
                      tabIndex={activeTab === 'doodle' ? -1 : 0}
                      aria-pressed={isSelected}
                      aria-label={`${stickerName} sticker. Use arrow keys to move, plus or minus to resize, bracket keys to rotate, Delete to remove.`}
                      onFocus={() => setSelectedStickerId(sticker.id)}
                      onKeyDown={handleStickerKeyDown}
                      onPointerDown={(e) => handleStickerPointerDown(e, sticker)}
                      style={{
                        left: `${sticker.x * 100}%`,
                        top: `${sticker.y * 100}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                        transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg)`,
                      }}
                      className={`absolute touch-none transition-[box-shadow,background-color] duration-300 ease-spring focus-visible:outline-2 focus-visible:outline-accent ${
                        isSelected
                          ? 'z-20 cursor-grab rounded-xl border-2 border-dashed border-accent bg-accent/5 active:cursor-grabbing'
                          : 'z-10 cursor-pointer rounded-xl border border-transparent hover:border-line-strong hover:bg-surface/10'
                      }`}
                    >
                      {isSelected && (
                        <>
                          {/* Delete handle (expanded mobile touch area) */}
                          <button
                            type="button"
                            aria-label={`Remove ${stickerName} sticker`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              commitPatch({
                                type: 'sticker-remove',
                                id: sticker.id,
                              });
                              setSelectedStickerId(null);
                              setStatusMessage(`Removed ${stickerName} sticker.`);
                            }}
                            className="absolute -top-3.5 -right-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-accent text-[#FAFAFA] ring-2 ring-surface shadow-md transition-transform duration-500 ease-spring hover:scale-110 after:absolute after:-inset-2 sm:after:inset-0"
                          >
                            <X weight="light" className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          {/* Corner resize & rotate handle (expanded mobile touch area) */}
                          <button
                            type="button"
                            aria-label={`Resize and rotate ${stickerName} sticker`}
                            title="Drag to resize & rotate"
                            onPointerDown={(e) =>
                              handleTransformPointerDown(e, sticker)
                            }
                            className="absolute -right-3.5 -bottom-3.5 flex h-7 w-7 cursor-nwse-resize items-center justify-center rounded-full border border-line-strong bg-surface text-ink shadow-md transition-transform duration-500 ease-spring hover:scale-110 after:absolute after:-inset-2 sm:after:inset-0"
                          >
                            <ArrowCounterClockwise
                              weight="light"
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Partner Co-Editing Floating Cursor */}
              {partnerCursor?.active && (
                <div
                  style={{
                    left: `${clamp(partnerCursor.x, 0, 1) * 100}%`,
                    top: `${clamp(partnerCursor.y, 0, 1) * 100}%`,
                  }}
                  className="pointer-events-none absolute z-30 -translate-x-1 -translate-y-1 transition-opacity duration-300 ease-spring"
                >
                  <div className="flex items-start gap-1.5">
                    <span className="h-3.5 w-3.5 rounded-full bg-accent ring-2 ring-surface shadow-md" />
                    <span className="rounded-full bg-ink px-2.5 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap text-canvas shadow-md">
                      {partnerCursor.city?.trim()
                        ? `${partnerCursor.name || 'Partner'} · ${partnerCursor.city.trim()}`
                        : partnerCursor.name || 'Partner'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <p
              className={`${
                mobileStageExpanded || activeTab === 'doodle'
                  ? 'mt-2.5'
                  : 'hidden'
              } text-center font-mono text-[11px] tracking-wide text-muted lg:mt-5 lg:block`}
            >
              {activeTab === 'doodle'
                ? 'Switch between Ink and Neon glow, or tap Undo anytime.'
                : 'Tap any sticker on the strip to move, resize, rotate, or delete.'}
            </p>
          </BezelCard>
        </Reveal>

        {/* Right 5-Tab Control Dock */}
        <StripEditorDock
          editor={editor}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          filterPreviewSrc={filterPreviewSrc}
          selectedSticker={selectedSticker}
          onSelectSticker={setSelectedStickerId}
          doodleColor={doodleColor}
          onDoodleColorChange={setDoodleColor}
          doodleSize={doodleSize}
          onDoodleSizeChange={setDoodleSize}
          doodleMode={doodleMode}
          onDoodleModeChange={setDoodleMode}
          eraserActive={eraserActive}
          onEraserToggle={setEraserActive}
          onPatch={onPatch}
          commitPatch={commitPatch}
          pushUndoSnapshot={pushUndoSnapshot}
        />
      </div>

      {/* Export & Share Modal (loaded lazily on first open) */}
      {exportOpen && (
        <ExportShareModal
          open={exportOpen}
          onClose={closeExport}
          editor={editor}
          shots={shots}
          selectedIndices={selectedIndices}
          mode={mode}
          boothStyle={boothStyle}
          recordId={savedRecordId}
          onSavedRecordId={setSavedRecordId}
        />
      )}

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {savedToast ? 'Saved strip to Film Roll.' : statusMessage}
      </div>
    </div>
  );
}
