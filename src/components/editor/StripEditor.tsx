'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { nanoid } from 'nanoid';
import {
  ArrowCounterClockwise,
  ArrowLeft,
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
import { ExportShareModal } from './ExportShareModal';
import { StripEditorDock, type DockTab } from './StripEditorDock';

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
  const [savingRoll, setSavingRoll] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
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
  const isWideLayout = stageAspect >= 0.85;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 pt-24 pb-14 sm:px-6">
      {/* Top Machined Studio Toolbar */}
      <Reveal>
        <BezelCard
          variant="cream"
          radius="xl"
          innerClassName="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5 sm:py-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            {onBackToSelect && (
              <button
                type="button"
                onClick={onBackToSelect}
                className="inline-flex items-center gap-1.5 rounded-full bg-ivory px-3.5 py-2 text-xs font-medium text-ink ring-1 ring-ink/[0.08] transition-[background-color,color,transform] duration-500 ease-spring hover:bg-ink hover:text-ivory active:scale-[0.98]"
              >
                <ArrowLeft weight="light" className="h-3.5 w-3.5" />
                <span>Select Shots</span>
              </button>
            )}

            {onRetake && (
              <button
                type="button"
                onClick={onRetake}
                className="inline-flex items-center gap-1.5 rounded-full bg-ivory px-3.5 py-2 text-xs font-medium text-muted ring-1 ring-ink/[0.08] transition-[background-color,color,transform] duration-500 ease-spring hover:bg-ivory hover:text-ink hover:ring-ink/[0.18] active:scale-[0.98]"
              >
                <Camera weight="light" className="h-3.5 w-3.5" />
                <span>New Shoot</span>
              </button>
            )}

            <div className="flex items-center gap-0.5 rounded-full bg-ivory p-1 ring-1 ring-ink/[0.08] shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-[background-color,transform,opacity] duration-500 ease-spring hover:bg-cream active:scale-95 disabled:opacity-30"
              >
                <ArrowUUpLeft weight="light" className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-[background-color,transform,opacity] duration-500 ease-spring hover:bg-cream active:scale-95 disabled:opacity-30"
              >
                <ArrowUUpRight weight="light" className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleSaveToFilmRoll}
              disabled={savingRoll || shots.length === 0}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium ring-1 transition-[background-color,color,box-shadow,transform] duration-500 ease-spring active:scale-[0.98] disabled:opacity-45 ${
                savedToast
                  ? 'bg-brass/15 text-ink ring-brass/45'
                  : 'bg-ivory text-ink ring-ink/[0.08] hover:bg-ink hover:text-ivory'
              }`}
            >
              {savedToast ? (
                <>
                  <Check weight="light" className="h-3.5 w-3.5 text-brass" />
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
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_404px]">
        {/* Left/Center Live Strip Stage */}
        <Reveal delayMs={60}>
          <BezelCard
            as="section"
            variant="cream"
            radius="2xl"
            innerClassName="relative flex flex-col items-center justify-center px-4 py-7 sm:px-8 sm:py-10 lg:min-h-[calc(100dvh-13rem)]"
          >
            {/* Stage Top Pill Controls */}
            <div className="mb-6 flex flex-wrap items-center justify-center gap-2.5">
              <Eyebrow tone="light" dot>
                {editor.layout.replace('-', ' ')} · {mode}
              </Eyebrow>

              {hasLiveClips && (
                <button
                  type="button"
                  onClick={() => setIsPlayingLive((p) => !p)}
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium transition-[transform,background-color,color,box-shadow] duration-500 ease-spring active:scale-[0.98] ${
                    isPlayingLive
                      ? 'bg-coral text-ivory shadow-[0_12px_28px_-12px_rgba(217,75,56,0.55)]'
                      : 'bg-ivory text-ink ring-1 ring-ink/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] hover:ring-coral/40'
                  }`}
                >
                  {isPlayingLive ? (
                    <>
                      <Pause weight="light" className="h-3.5 w-3.5" />
                      <span>Live Playing</span>
                    </>
                  ) : (
                    <>
                      <Play weight="light" className="h-3.5 w-3.5" />
                      <span>Live Strip</span>
                    </>
                  )}
                </button>
              )}

              {activeTab === 'doodle' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-ivory px-3.5 py-1.5 text-xs font-medium text-ink ring-1 ring-brass/40">
                  {eraserActive ? (
                    <>
                      <Eraser weight="light" className="h-3.5 w-3.5 text-coral" />
                      <span>Eraser active — tap strokes to remove</span>
                    </>
                  ) : (
                    <>
                      <PenNib weight="light" className="h-3.5 w-3.5 text-brass" />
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
              }}
              className={`relative select-none rounded-md shadow-[0_32px_72px_-24px_rgba(22,19,17,0.22),0_8px_24px_-12px_rgba(22,19,17,0.10)] ring-1 ring-ink/[0.09] ${
                isWideLayout
                  ? 'w-full max-w-[520px]'
                  : 'h-[66dvh] max-h-[680px] w-auto max-w-full'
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

                  return (
                    <div
                      key={sticker.id}
                      onPointerDown={(e) => handleStickerPointerDown(e, sticker)}
                      style={{
                        left: `${sticker.x * 100}%`,
                        top: `${sticker.y * 100}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                        transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg)`,
                      }}
                      className={`absolute touch-none transition-[box-shadow,background-color] duration-300 ease-spring ${
                        isSelected
                          ? 'z-20 cursor-grab rounded-xl border-2 border-dashed border-coral bg-coral/5 active:cursor-grabbing'
                          : 'z-10 cursor-pointer rounded-xl border border-transparent hover:border-ink/25 hover:bg-ivory/10'
                      }`}
                    >
                      {isSelected && (
                        <>
                          {/* Delete handle */}
                          <button
                            type="button"
                            aria-label="Remove sticker"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              commitPatch({
                                type: 'sticker-remove',
                                id: sticker.id,
                              });
                              setSelectedStickerId(null);
                            }}
                            className="absolute -top-3 -right-3 flex h-6 w-6 items-center justify-center rounded-full bg-coral text-ivory ring-2 ring-ivory shadow-[0_10px_20px_-8px_rgba(217,75,56,0.5)] transition-transform duration-500 ease-spring hover:scale-110"
                          >
                            <X weight="light" className="h-3.5 w-3.5" />
                          </button>

                          {/* Corner resize & rotate handle */}
                          <button
                            type="button"
                            aria-label="Resize and rotate sticker"
                            title="Drag to resize & rotate"
                            onPointerDown={(e) =>
                              handleTransformPointerDown(e, sticker)
                            }
                            className="absolute -right-3 -bottom-3 flex h-6 w-6 cursor-nwse-resize items-center justify-center rounded-full bg-ivory text-ink ring-1 ring-ink/30 shadow-[0_10px_20px_-8px_rgba(22,19,17,0.22)] transition-transform duration-500 ease-spring hover:scale-110"
                          >
                            <ArrowCounterClockwise
                              weight="light"
                              className="h-3 w-3"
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
                    <span className="h-3.5 w-3.5 rounded-full bg-coral ring-2 ring-ivory shadow-[0_6px_16px_-4px_rgba(217,75,56,0.5)]" />
                    <span className="rounded-full bg-ink px-2.5 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap text-ivory shadow-[0_8px_18px_-6px_rgba(22,19,17,0.3)]">
                      {partnerCursor.city?.trim()
                        ? `${partnerCursor.name || 'Partner'} · ${partnerCursor.city.trim()}`
                        : partnerCursor.name || 'Partner'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <p className="mt-5 text-center font-mono text-[11px] tracking-wide text-muted">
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

      {/* Export & Share Modal */}
      <ExportShareModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        editor={editor}
        shots={shots}
        selectedIndices={selectedIndices}
        mode={mode}
        boothStyle={boothStyle}
        recordId={savedRecordId}
        onSavedRecordId={setSavedRecordId}
      />
    </div>
  );
}
