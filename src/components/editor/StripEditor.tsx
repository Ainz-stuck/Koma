'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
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
  CircleNotch,
  Eraser,
  FilmStrip,
  FrameCorners,
  Newspaper,
  Pause,
  PenNib,
  Play,
  ShareNetwork,
  SlidersHorizontal,
  Sparkle,
  Sticker as StickerIcon,
  TextT,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import type {
  BoothStyleId,
  CaptionFontId,
  CapturedShot,
  DoodleStroke,
  EditorPatch,
  EditorState,
  LayoutId,
  PartnerCursor,
  StickerInstance,
} from '@/types/booth';
import {
  FILTERS,
  FRAME_THEMES,
  type FrameThemeDef,
} from '@/lib/presets';
import {
  STICKER_CATEGORIES,
  STICKERS,
  getStickerById,
  getStickerDataUrl,
  type StickerCategoryId,
} from '@/lib/stickers';
import {
  prepareCustomSticker,
  type CustomStickerShape,
} from '@/lib/customSticker';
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

type DockTab = 'frames' | 'filters' | 'stickers' | 'doodle' | 'caption';

const LAYOUT_OPTIONS: Array<{ id: LayoutId; label: string; sub: string }> = [
  { id: 'strip-1x4', label: '1×4', sub: 'Classic' },
  { id: 'grid-2x2', label: '2×2', sub: 'Grid' },
  { id: 'strip-1x3', label: '1×3', sub: 'Trio' },
  { id: 'polaroid-1x1', label: '1×1', sub: 'Polaroid' },
  { id: 'newspaper-front', label: 'Press', sub: '3-cut' },
  { id: 'magazine-cover', label: 'Cover', sub: '1-cut' },
];

const CUSTOM_STICKER_SHAPES: Array<{ id: CustomStickerShape; label: string }> =
  [
    { id: 'original', label: 'Original' },
    { id: 'circle', label: 'Circle' },
    { id: 'polaroid', label: 'Polaroid' },
  ];

const MAX_CUSTOM_STICKERS = 20;

const DOODLE_COLORS = [
  { name: 'Ink', hex: '#161311' },
  { name: 'Ivory', hex: '#FDFBF7' },
  { name: 'Coral', hex: '#D94B38' },
  { name: 'Brass', hex: '#C69B52' },
  { name: 'Rose', hex: '#F48BA9' },
  { name: 'Cobalt', hex: '#4C7CF3' },
  { name: 'Mint', hex: '#3EB489' },
  { name: 'Neon Violet', hex: '#B066FF' },
];

const DOODLE_SIZES: Array<{ label: string; size: number }> = [
  { label: 'S', size: 4 },
  { label: 'M', size: 8 },
  { label: 'L', size: 15 },
];

const CUSTOM_FRAME_SWATCHES = [
  '#FDFBF7',
  '#141210',
  '#F9DCE4',
  '#DCEBFA',
  '#E5EEDB',
  '#3B1117',
];

const CAPTION_FONTS: Array<{
  id: CaptionFontId;
  label: string;
  sampleClass: string;
}> = [
  { id: 'serif', label: 'Serif', sampleClass: 'font-display' },
  { id: 'handwritten', label: 'Handwritten', sampleClass: 'font-hand text-base' },
  { id: 'mono', label: 'Mono', sampleClass: 'font-mono text-xs tracking-wider' },
];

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

function getFramePreviewStyle(theme: FrameThemeDef): React.CSSProperties {
  const pattern: string = theme.pattern;
  switch (pattern) {
    case 'checkered':
      return {
        backgroundColor: '#FFF7F0',
        backgroundImage:
          'linear-gradient(45deg, #DF473B 25%, transparent 25%), linear-gradient(-45deg, #DF473B 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #DF473B 75%), linear-gradient(-45deg, transparent 75%, #DF473B 75%)',
        backgroundSize: '12px 12px',
        backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0',
      };
    case 'clouds':
      return {
        background:
          'linear-gradient(180deg, #D7E8FC 0%, #ECF2FD 55%, #FCE7F0 100%)',
      };
    case 'velvet-gold':
      return {
        background:
          'repeating-linear-gradient(90deg, #3B1117 0px, #581822 6px, #3B1117 12px)',
        boxShadow: 'inset 0 0 0 2px #C69B52',
      };
    case 'chrome':
      return {
        background:
          'linear-gradient(135deg, #BCC6DC 0%, #F4F7FC 35%, #E8DCF5 68%, #AAB6D0 100%)',
      };
    case 'sprockets':
      return {
        backgroundColor: '#171513',
        backgroundImage:
          'radial-gradient(#EAE4D9 1.6px, transparent 1.6px), radial-gradient(#EAE4D9 1.6px, transparent 1.6px)',
        backgroundSize: '26px 10px',
        backgroundPosition: '3px 2px, calc(100% - 3px) 2px',
      };
    case 'receipt':
      return {
        backgroundColor: '#F8F6F1',
        backgroundImage:
          'repeating-linear-gradient(180deg, transparent 0px, transparent 5px, rgba(27,25,23,0.16) 5px, rgba(27,25,23,0.16) 6px), linear-gradient(90deg, transparent 14%, rgba(27,25,23,0.62) 14%, rgba(27,25,23,0.62) 20%, transparent 20%, transparent 28%, rgba(27,25,23,0.62) 28%, rgba(27,25,23,0.62) 37%, transparent 37%, transparent 45%, rgba(27,25,23,0.62) 45%, rgba(27,25,23,0.62) 50%, transparent 50%, transparent 57%, rgba(27,25,23,0.62) 57%, rgba(27,25,23,0.62) 68%, transparent 68%, transparent 75%, rgba(27,25,23,0.62) 75%, rgba(27,25,23,0.62) 82%, transparent 82%)',
        backgroundSize: '100% 100%, 100% 8px',
        backgroundPosition: '0 0, 0 calc(100% - 3px)',
        backgroundRepeat: 'no-repeat',
        boxShadow: 'inset 0 0 0 1px #D4CFC5',
      };
    case 'blossom':
      return {
        backgroundColor: '#FDF3F5',
        backgroundImage:
          'radial-gradient(circle at 25% 28%, rgba(244,167,185,0.78) 0 3.2px, transparent 3.6px), radial-gradient(circle at 73% 34%, rgba(240,150,175,0.7) 0 2.8px, transparent 3.2px), radial-gradient(circle at 52% 72%, rgba(244,167,185,0.74) 0 3.4px, transparent 3.8px), radial-gradient(circle at 27% 72%, rgba(198,155,82,0.58) 0 1.4px, transparent 1.8px), linear-gradient(145deg, #FFF7F9 0%, #FBE4EA 100%)',
        boxShadow: 'inset 0 0 0 1px #F0C7D2',
      };
    case 'botanical':
      return {
        backgroundColor: '#F4F2EC',
        backgroundImage:
          'radial-gradient(ellipse 3.5px 2px at 30% 30%, rgba(76,104,82,0.56) 60%, transparent 100%), radial-gradient(ellipse 2px 3.5px at 68% 42%, rgba(76,104,82,0.5) 60%, transparent 100%), radial-gradient(ellipse 3.5px 2px at 42% 68%, rgba(102,126,106,0.52) 60%, transparent 100%), linear-gradient(135deg, transparent 46%, rgba(76,104,82,0.28) 48%, rgba(76,104,82,0.28) 51%, transparent 53%), linear-gradient(180deg, #F7F5EF 0%, #EAE6DC 100%)',
        boxShadow: 'inset 0 0 0 1px #D4D9CF',
      };
    default:
      return {
        backgroundColor: theme.bg,
        boxShadow: `inset 0 0 0 1px ${theme.borderColor}`,
      };
  }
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
  const [stickerCategory, setStickerCategory] = useState<
    StickerCategoryId | 'all'
  >('all');

  // Custom sticker upload state
  const [customShape, setCustomShape] =
    useState<CustomStickerShape>('original');
  const [uploadingSticker, setUploadingSticker] = useState(false);
  const [stickerUploadError, setStickerUploadError] = useState<string | null>(
    null
  );
  const customStickerInputRef = useRef<HTMLInputElement | null>(null);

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

  // Snapshot helper for undo stack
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

  // Add sticker near center with subtle jitter
  const handleAddSticker = (stickerId: string) => {
    const newSticker: StickerInstance = {
      id: `stk_${nanoid(8)}`,
      stickerId,
      x: clamp(0.5 + (Math.random() - 0.5) * 0.22, 0.14, 0.86),
      y: clamp(0.46 + (Math.random() - 0.5) * 0.28, 0.12, 0.84),
      scale: 1,
      rotation: Math.round((Math.random() - 0.5) * 16),
    };
    commitPatch({ type: 'sticker-add', sticker: newSticker });
    setSelectedStickerId(newSticker.id);
  };

  const customStickerCount = useMemo(
    () => editor.stickers.filter((s) => Boolean(s.customSrc)).length,
    [editor.stickers]
  );
  const reachedCustomStickerCap = customStickerCount >= MAX_CUSTOM_STICKERS;

  const handleCustomStickerUpload = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (reachedCustomStickerCap) {
      setStickerUploadError(
        `Maximum of ${MAX_CUSTOM_STICKERS} custom stickers reached. Remove one on the strip to add another.`
      );
      return;
    }

    setStickerUploadError(null);
    setUploadingSticker(true);
    try {
      const prepared = await prepareCustomSticker(file, customShape);
      const newSticker: StickerInstance = {
        id: `stk_${nanoid(8)}`,
        stickerId: 'custom',
        customSrc: prepared.dataUrl,
        customAspect: prepared.aspect,
        x: clamp(0.5 + (Math.random() - 0.5) * 0.22, 0.14, 0.86),
        y: clamp(0.46 + (Math.random() - 0.5) * 0.28, 0.12, 0.84),
        scale: 1,
        rotation: Math.round((Math.random() - 0.5) * 16),
      };
      commitPatch({ type: 'sticker-add', sticker: newSticker });
      setSelectedStickerId(newSticker.id);
    } catch (err) {
      setStickerUploadError(
        err instanceof Error
          ? err.message
          : 'Could not prepare custom sticker. Try another image.'
      );
    } finally {
      setUploadingSticker(false);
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

  const filteredStickers = useMemo(() => {
    if (stickerCategory === 'all') return STICKERS;
    return STICKERS.filter((s) => s.category === stickerCategory);
  }, [stickerCategory]);

  const selectedSticker = useMemo(
    () => editor.stickers.find((s) => s.id === selectedStickerId) ?? null,
    [editor.stickers, selectedStickerId]
  );

  const stageAspect = spec.width / spec.height;
  const isWideLayout = stageAspect >= 0.85;
  const isPressEdition =
    editor.layout === 'newspaper-front' || editor.layout === 'magazine-cover';

  const dockTabs: Array<{
    id: DockTab;
    label: string;
    icon: typeof FrameCorners;
  }> = [
    { id: 'frames', label: 'Frames', icon: FrameCorners },
    { id: 'filters', label: 'Filters', icon: SlidersHorizontal },
    { id: 'stickers', label: 'Stickers', icon: StickerIcon },
    { id: 'doodle', label: 'Doodle', icon: PenNib },
    { id: 'caption', label: 'Caption', icon: TextT },
  ];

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

              {/* Interactive Sticker Selection & Transform Handles */}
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
                      {sticker.customSrc && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={sticker.customSrc}
                          alt="Custom sticker"
                          draggable={false}
                          className="pointer-events-none h-full w-full select-none object-contain"
                        />
                      )}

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
        <Reveal delayMs={120} className="lg:sticky lg:top-24">
          <BezelCard
            as="aside"
            variant="light"
            radius="2xl"
            innerClassName="flex flex-col overflow-hidden lg:max-h-[calc(100dvh-7.5rem)]"
          >
            {/* Refined Pill Tab Rail */}
            <div
              role="tablist"
              aria-label="Strip editor tools"
              className="grid grid-cols-5 gap-1 border-b border-ink/[0.06] bg-cream/70 p-2"
            >
              {dockTabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-[11px] font-medium transition-[background-color,color,box-shadow,transform] duration-500 ease-spring active:scale-[0.97] ${
                      isActive
                        ? 'bg-ink text-ivory shadow-[0_12px_24px_-12px_rgba(22,19,17,0.38)]'
                        : 'text-muted hover:bg-ivory/90 hover:text-ink'
                    }`}
                  >
                    <Icon weight="light" className="h-4 w-4" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Dock Tab Body */}
            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              {/* FRAMES TAB */}
              {activeTab === 'frames' && (
                <>
                  <div>
                    <label className="mb-3 block font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                      Strip Layout
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {LAYOUT_OPTIONS.map((opt) => {
                        const active = editor.layout === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              commitPatch({
                                type: 'set-layout',
                                layout: opt.id,
                              })
                            }
                            className={`flex flex-col items-center justify-center rounded-2xl px-2 py-2.5 text-center ring-1 transition-[background-color,color,box-shadow,transform] duration-500 ease-spring active:scale-[0.98] ${
                              active
                                ? 'bg-ink text-ivory ring-ink shadow-[0_12px_24px_-14px_rgba(22,19,17,0.4)]'
                                : 'bg-cream/55 text-ink ring-ink/[0.08] hover:bg-cream hover:ring-ink/[0.18]'
                            }`}
                          >
                            <span className="whitespace-nowrap font-mono text-xs font-semibold">
                              {opt.label}
                            </span>
                            <span
                              className={`mt-0.5 whitespace-nowrap text-[10px] ${
                                active ? 'text-ivory/80' : 'text-muted'
                              }`}
                            >
                              {opt.sub}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="mb-3 block font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                      Frame Packs
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {FRAME_THEMES.map((theme) => {
                        const active =
                          editor.frameTheme === theme.id &&
                          !editor.customFrameColor;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() =>
                              commitPatch({
                                type: 'set-frame',
                                frameTheme: theme.id,
                                customFrameColor: undefined,
                              })
                            }
                            className={`flex items-center gap-2.5 rounded-2xl p-2.5 text-left ring-1 transition-[background-color,box-shadow,transform] duration-500 ease-spring active:scale-[0.98] ${
                              active
                                ? 'bg-coral/[0.07] ring-coral/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]'
                                : 'bg-cream/45 ring-ink/[0.07] hover:bg-cream/85 hover:ring-ink/[0.16]'
                            }`}
                          >
                            <span
                              style={getFramePreviewStyle(theme)}
                              className="h-9 w-9 shrink-0 rounded-xl ring-1 ring-ink/[0.12]"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-ink">
                                {theme.name}
                              </div>
                              <div className="font-mono text-[10px] text-muted capitalize">
                                {theme.pattern.replace('-', ' ')}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-cream/60 p-4 ring-1 ring-ink/[0.06]">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="custom-frame-color"
                        className="font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase"
                      >
                        Custom Frame Tint
                      </label>
                      {editor.customFrameColor && (
                        <button
                          type="button"
                          onClick={() =>
                            commitPatch({
                              type: 'set-frame',
                              frameTheme: editor.frameTheme,
                              customFrameColor: undefined,
                            })
                          }
                          className="font-mono text-[10px] font-medium tracking-wider text-coral uppercase transition-opacity duration-300 ease-spring hover:opacity-75"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2.5">
                      <label className="relative flex h-8 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-ivory ring-1 ring-ink/[0.16] transition-transform duration-500 ease-spring hover:scale-110">
                        <input
                          id="custom-frame-color"
                          type="color"
                          value={editor.customFrameColor || '#FDFBF7'}
                          onChange={(e) =>
                            commitPatch({
                              type: 'set-frame',
                              frameTheme: editor.frameTheme,
                              customFrameColor: e.target.value,
                            })
                          }
                          className="absolute inset-0 h-12 w-12 cursor-pointer opacity-0"
                        />
                        <span
                          className="h-full w-full"
                          style={{
                            background:
                              editor.customFrameColor ||
                              'conic-gradient(#D94B38, #C69B52, #89C98E, #99B8F5, #F48BA9, #D94B38)',
                          }}
                        />
                      </label>

                      {CUSTOM_FRAME_SWATCHES.map((hex) => {
                        const active = editor.customFrameColor === hex;
                        return (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Set frame color ${hex}`}
                            onClick={() =>
                              commitPatch({
                                type: 'set-frame',
                                frameTheme: editor.frameTheme,
                                customFrameColor: hex,
                              })
                            }
                            style={{ backgroundColor: hex }}
                            className={`h-7 w-7 rounded-full ring-1 transition-transform duration-500 ease-spring hover:scale-110 ${
                              active
                                ? 'scale-110 ring-2 ring-coral ring-offset-2 ring-offset-cream'
                                : 'ring-ink/[0.18]'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* FILTERS TAB */}
              {activeTab === 'filters' && (
                <>
                  <div>
                    <label className="mb-3 block font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                      Analog Color Grades
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {FILTERS.map((f) => {
                        const active = editor.filter === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() =>
                              commitPatch({ type: 'set-filter', filter: f.id })
                            }
                            className={`group overflow-hidden rounded-2xl text-left ring-1 transition-[box-shadow,transform] duration-500 ease-spring active:scale-[0.98] ${
                              active
                                ? 'ring-coral/70 shadow-[0_14px_28px_-16px_rgba(217,75,56,0.35)]'
                                : 'ring-ink/[0.08] hover:ring-ink/[0.2]'
                            }`}
                          >
                            <div className="relative h-16 w-full overflow-hidden bg-darkroom">
                              {filterPreviewSrc ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={filterPreviewSrc}
                                  alt=""
                                  style={{ filter: f.cssFilter }}
                                  className="h-full w-full object-cover transition-transform duration-700 ease-spring group-hover:scale-105"
                                />
                              ) : (
                                <div
                                  style={{ filter: f.cssFilter }}
                                  className="h-full w-full bg-gradient-to-br from-cream via-brass/40 to-coral/50"
                                />
                              )}
                              {f.overlayColor && (
                                <div
                                  style={{ backgroundColor: f.overlayColor }}
                                  className="absolute inset-0"
                                />
                              )}
                            </div>
                            <div
                              className={`flex items-center justify-between px-3 py-2 text-xs font-medium ${
                                active
                                  ? 'bg-coral/[0.08] text-ink'
                                  : 'bg-cream/55 text-ink'
                              }`}
                            >
                              <span className="truncate">{f.name}</span>
                              {active && (
                                <Check
                                  weight="light"
                                  className="h-3.5 w-3.5 shrink-0 text-coral"
                                />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Film Grain Toggle */}
                  <div className="flex items-center justify-between rounded-2xl bg-cream/65 px-4 py-3.5 ring-1 ring-ink/[0.06]">
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-medium text-ink">
                        <Sparkle weight="light" className="h-4 w-4 text-brass" />
                        <span>35mm Film Grain</span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        Adds crisp organic silver-halide texture
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={editor.grain}
                      onClick={() =>
                        commitPatch({ type: 'set-grain', grain: !editor.grain })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-500 ease-spring ${
                        editor.grain ? 'bg-coral' : 'bg-ink/20'
                      }`}
                    >
                      <span
                        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-ivory shadow-[0_2px_6px_rgba(22,19,17,0.18)] transition-transform duration-500 ease-spring ${
                          editor.grain ? 'translate-x-5.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </>
              )}

              {/* STICKERS TAB */}
              {activeTab === 'stickers' && (
                <>
                  {/* Upload Custom Sticker Card */}
                  <div className="rounded-2xl bg-cream/65 p-3.5 ring-1 ring-ink/[0.08]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-ink/75 uppercase">
                        Upload Custom Sticker
                      </span>
                      <span
                        className={`font-mono text-[10px] font-medium ${
                          reachedCustomStickerCap
                            ? 'text-coral'
                            : 'text-muted'
                        }`}
                      >
                        {customStickerCount}/{MAX_CUSTOM_STICKERS}
                      </span>
                    </div>

                    <div
                      role="group"
                      aria-label="Custom sticker shape"
                      className="mt-2.5 grid grid-cols-3 gap-1.5"
                    >
                      {CUSTOM_STICKER_SHAPES.map((shape) => {
                        const active = customShape === shape.id;
                        return (
                          <button
                            key={shape.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setCustomShape(shape.id);
                              setStickerUploadError(null);
                            }}
                            className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium ring-1 transition-[background-color,color,box-shadow,transform] duration-500 ease-spring active:scale-[0.98] ${
                              active
                                ? 'bg-ink text-ivory ring-ink shadow-[0_8px_18px_-10px_rgba(22,19,17,0.4)]'
                                : 'bg-ivory text-ink ring-ink/[0.09] hover:ring-ink/[0.22]'
                            }`}
                          >
                            {shape.label}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      ref={customStickerInputRef}
                      id="custom-sticker-file"
                      type="file"
                      accept="image/*"
                      disabled={uploadingSticker || reachedCustomStickerCap}
                      onChange={handleCustomStickerUpload}
                      className="sr-only"
                    />

                    <button
                      type="button"
                      disabled={uploadingSticker || reachedCustomStickerCap}
                      onClick={() => customStickerInputRef.current?.click()}
                      className="mt-2.5 inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ivory px-4 py-2 text-xs font-medium text-ink ring-1 ring-ink/[0.12] transition-[background-color,color,box-shadow,transform,opacity] duration-500 ease-spring hover:bg-ink hover:text-ivory hover:ring-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {uploadingSticker ? (
                        <>
                          <CircleNotch
                            weight="light"
                            className="h-3.5 w-3.5 animate-spin"
                          />
                          <span>Preparing Sticker...</span>
                        </>
                      ) : reachedCustomStickerCap ? (
                        <span>Sticker Limit Reached ({MAX_CUSTOM_STICKERS}/{MAX_CUSTOM_STICKERS})</span>
                      ) : (
                        <>
                          <UploadSimple
                            weight="light"
                            className="h-3.5 w-3.5"
                          />
                          <span>Upload Image Sticker</span>
                        </>
                      )}
                    </button>

                    {reachedCustomStickerCap && !stickerUploadError && (
                      <p className="mt-2 text-[11px] leading-relaxed text-muted">
                        You have placed all {MAX_CUSTOM_STICKERS} custom stickers
                        for this strip. Remove one on the stage to upload another.
                      </p>
                    )}

                    {stickerUploadError && (
                      <p
                        role="alert"
                        className="mt-2 rounded-xl bg-coral/10 px-3 py-2 text-[11px] font-medium leading-snug text-coral ring-1 ring-coral/25"
                      >
                        {stickerUploadError}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStickerCategory('all')}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-500 ease-spring active:scale-[0.97] ${
                        stickerCategory === 'all'
                          ? 'bg-ink text-ivory'
                          : 'bg-cream/65 text-muted ring-1 ring-ink/[0.07] hover:text-ink'
                      }`}
                    >
                      All ({STICKERS.length})
                    </button>
                    {STICKER_CATEGORIES.map((cat) => {
                      const active = stickerCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setStickerCategory(cat.id)}
                          className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-500 ease-spring active:scale-[0.97] ${
                            active
                              ? 'bg-ink text-ivory'
                              : 'bg-cream/65 text-muted ring-1 ring-ink/[0.07] hover:text-ink'
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Sticker Quick Controls */}
                  {selectedSticker && (
                    <div className="rounded-2xl bg-coral/[0.06] p-3.5 ring-1 ring-coral/35">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-coral uppercase">
                          Selected Sticker
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            commitPatch({
                              type: 'sticker-remove',
                              id: selectedSticker.id,
                            });
                            setSelectedStickerId(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-coral px-2.5 py-1 text-[11px] font-medium text-ivory transition-transform duration-500 ease-spring hover:bg-coral-dark active:scale-[0.97]"
                        >
                          <Trash weight="light" className="h-3 w-3" />
                          <span>Remove</span>
                        </button>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        <label className="text-[11px] font-medium text-muted">
                          Size ({Math.round(selectedSticker.scale * 100)}%)
                          <input
                            type="range"
                            min={0.35}
                            max={2.4}
                            step={0.05}
                            value={selectedSticker.scale}
                            onChange={(e) =>
                              onPatch({
                                type: 'sticker-update',
                                id: selectedSticker.id,
                                changes: { scale: Number(e.target.value) },
                              })
                            }
                            className="mt-1.5 w-full accent-coral"
                          />
                        </label>
                        <label className="text-[11px] font-medium text-muted">
                          Rotate ({Math.round(selectedSticker.rotation)}°)
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            step={1}
                            value={selectedSticker.rotation}
                            onChange={(e) =>
                              onPatch({
                                type: 'sticker-update',
                                id: selectedSticker.id,
                                changes: { rotation: Number(e.target.value) },
                              })
                            }
                            className="mt-1.5 w-full accent-coral"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-4 gap-2">
                    {filteredStickers.map((sticker) => (
                      <button
                        key={sticker.id}
                        type="button"
                        title={`Add ${sticker.name}`}
                        onClick={() => handleAddSticker(sticker.id)}
                        className="flex aspect-square items-center justify-center rounded-2xl bg-cream/60 p-2 ring-1 ring-ink/[0.06] transition-[transform,background-color,box-shadow] duration-500 ease-spring hover:-translate-y-0.5 hover:bg-ivory hover:ring-coral/45 hover:shadow-[0_12px_24px_-14px_rgba(22,19,17,0.18)] active:scale-95"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={getStickerDataUrl(sticker)}
                          alt={sticker.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* DOODLE TAB */}
              {activeTab === 'doodle' && (
                <>
                  <div>
                    <label className="mb-3 block font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                      Pen Color
                    </label>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {DOODLE_COLORS.map((c) => {
                        const active = !eraserActive && doodleColor === c.hex;
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            title={c.name}
                            aria-label={c.name}
                            onClick={() => {
                              setDoodleColor(c.hex);
                              setEraserActive(false);
                            }}
                            style={{ backgroundColor: c.hex }}
                            className={`h-8 w-8 rounded-full ring-1 transition-transform duration-500 ease-spring hover:scale-110 ${
                              active
                                ? 'scale-110 ring-2 ring-coral ring-offset-2 ring-offset-ivory'
                                : 'ring-ink/[0.2]'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-2.5 block font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                        Brush Size
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {DOODLE_SIZES.map((s) => {
                          const active = !eraserActive && doodleSize === s.size;
                          return (
                            <button
                              key={s.label}
                              type="button"
                              onClick={() => {
                                setDoodleSize(s.size);
                                setEraserActive(false);
                              }}
                              className={`rounded-xl py-2 font-mono text-xs font-semibold ring-1 transition-[background-color,color,transform] duration-500 ease-spring active:scale-[0.97] ${
                                active
                                  ? 'bg-ink text-ivory ring-ink'
                                  : 'bg-cream/60 text-ink ring-ink/[0.07] hover:ring-ink/[0.18]'
                              }`}
                            >
                              {s.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="mb-2.5 block font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                        Brush Finish
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setDoodleMode('ink');
                            setEraserActive(false);
                          }}
                          className={`rounded-xl py-2 text-xs font-medium ring-1 transition-[background-color,color,transform] duration-500 ease-spring active:scale-[0.97] ${
                            !eraserActive && doodleMode === 'ink'
                              ? 'bg-ink text-ivory ring-ink'
                              : 'bg-cream/60 text-ink ring-ink/[0.07] hover:ring-ink/[0.18]'
                          }`}
                        >
                          Ink
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDoodleMode('neon');
                            setEraserActive(false);
                          }}
                          className={`rounded-xl py-2 text-xs font-medium ring-1 transition-[background-color,color,box-shadow,transform] duration-500 ease-spring active:scale-[0.97] ${
                            !eraserActive && doodleMode === 'neon'
                              ? 'bg-coral text-ivory ring-coral shadow-[0_8px_20px_-6px_rgba(217,75,56,0.55)]'
                              : 'bg-cream/60 text-ink ring-ink/[0.07] hover:ring-ink/[0.18]'
                          }`}
                        >
                          Neon
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEraserActive((v) => !v)}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-medium ring-1 transition-[background-color,color,transform] duration-500 ease-spring active:scale-[0.98] ${
                        eraserActive
                          ? 'bg-coral text-ivory ring-coral'
                          : 'bg-cream/65 text-ink ring-ink/[0.08] hover:ring-ink/[0.2]'
                      }`}
                    >
                      <Eraser weight="light" className="h-4 w-4" />
                      <span>{eraserActive ? 'Eraser On' : 'Eraser Tool'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={editor.doodles.length === 0}
                      onClick={() => commitPatch({ type: 'doodle-clear' })}
                      className="inline-flex items-center gap-1.5 rounded-full bg-ivory px-4 py-2.5 text-xs font-medium text-coral ring-1 ring-ink/[0.08] transition-[background-color,transform,opacity] duration-500 ease-spring hover:bg-coral/10 active:scale-[0.98] disabled:opacity-35"
                    >
                      <Trash weight="light" className="h-3.5 w-3.5" />
                      <span>Clear ({editor.doodles.length})</span>
                    </button>
                  </div>
                </>
              )}

              {/* CAPTION TAB */}
              {activeTab === 'caption' && (
                <>
                  {isPressEdition && (
                    <div className="space-y-3.5 rounded-2xl bg-cream/65 p-4 ring-1 ring-ink/[0.08]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Newspaper
                            weight="light"
                            className="h-4 w-4 text-brass"
                          />
                          <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-ink uppercase">
                            Editorial Press Copy
                          </span>
                        </div>
                        <span className="rounded-full bg-ivory px-2.5 py-0.5 font-mono text-[10px] text-muted ring-1 ring-ink/[0.08]">
                          {editor.layout === 'magazine-cover'
                            ? 'Magazine'
                            : 'Broadsheet'}
                        </span>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="press-masthead-input"
                          className="font-mono text-[10px] font-medium tracking-[0.16em] text-ink/80 uppercase"
                        >
                          Masthead
                        </label>
                        <input
                          id="press-masthead-input"
                          type="text"
                          maxLength={48}
                          value={editor.pressMasthead ?? ''}
                          placeholder={
                            editor.layout === 'magazine-cover'
                              ? 'KOMA'
                              : 'THE KOMA TIMES'
                          }
                          onChange={(e) =>
                            commitPatch(
                              {
                                type: 'set-caption',
                                pressMasthead: e.target.value,
                              },
                              false
                            )
                          }
                          className="w-full rounded-xl bg-ivory px-3.5 py-2.5 text-sm font-medium text-ink ring-1 ring-ink/[0.1] transition-[background-color,box-shadow] duration-500 ease-spring placeholder:text-muted/60 focus:ring-ink/40 focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="press-headline-input"
                          className="font-mono text-[10px] font-medium tracking-[0.16em] text-ink/80 uppercase"
                        >
                          Front-Page Headline
                        </label>
                        <input
                          id="press-headline-input"
                          type="text"
                          maxLength={80}
                          value={editor.pressHeadline ?? ''}
                          placeholder={
                            editor.layout === 'magazine-cover'
                              ? 'THE DUO ISSUE'
                              : 'CAUGHT IN THE SAME FRAME'
                          }
                          onChange={(e) =>
                            commitPatch(
                              {
                                type: 'set-caption',
                                pressHeadline: e.target.value,
                              },
                              false
                            )
                          }
                          className="w-full rounded-xl bg-ivory px-3.5 py-2.5 text-sm font-medium text-ink ring-1 ring-ink/[0.1] transition-[background-color,box-shadow] duration-500 ease-spring placeholder:text-muted/60 focus:ring-ink/40 focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="press-dateline-input"
                          className="font-mono text-[10px] font-medium tracking-[0.16em] text-ink/80 uppercase"
                        >
                          Dateline / Issue
                        </label>
                        <input
                          id="press-dateline-input"
                          type="text"
                          maxLength={64}
                          value={editor.pressDateline ?? ''}
                          placeholder={
                            editor.layout === 'magazine-cover'
                              ? 'ISSUE NO. 01 · SEOUL ↔ NYC'
                              : 'SEOUL ↔ NYC'
                          }
                          onChange={(e) =>
                            commitPatch(
                              {
                                type: 'set-caption',
                                pressDateline: e.target.value,
                              },
                              false
                            )
                          }
                          className="w-full rounded-xl bg-ivory px-3.5 py-2.5 font-mono text-xs text-ink ring-1 ring-ink/[0.1] transition-[background-color,box-shadow] duration-500 ease-spring placeholder:text-muted/60 focus:ring-ink/40 focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="press-subline-input"
                          className="font-mono text-[10px] font-medium tracking-[0.16em] text-ink/80 uppercase"
                        >
                          Edition Subline
                        </label>
                        <input
                          id="press-subline-input"
                          type="text"
                          maxLength={96}
                          value={editor.pressSubline ?? ''}
                          placeholder={
                            editor.layout === 'magazine-cover'
                              ? 'EXCLUSIVE STUDIO PORTRAIT'
                              : 'ARCHIVAL 300 DPI · KOMA AUTOMAT PRESS'
                          }
                          onChange={(e) =>
                            commitPatch(
                              {
                                type: 'set-caption',
                                pressSubline: e.target.value,
                              },
                              false
                            )
                          }
                          className="w-full rounded-xl bg-ivory px-3.5 py-2.5 text-xs font-medium text-ink ring-1 ring-ink/[0.1] transition-[background-color,box-shadow] duration-500 ease-spring placeholder:text-muted/60 focus:ring-ink/40 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="strip-title-input"
                      className="font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase"
                    >
                      Strip Title
                    </label>
                    <input
                      id="strip-title-input"
                      type="text"
                      maxLength={60}
                      value={editor.title}
                      placeholder="KOMA STUDIO"
                      onChange={(e) =>
                        commitPatch(
                          { type: 'set-caption', title: e.target.value },
                          false
                        )
                      }
                      className="w-full rounded-2xl bg-cream/60 px-4 py-3 text-sm font-medium text-ink ring-1 ring-ink/[0.08] transition-[background-color,box-shadow] duration-500 ease-spring placeholder:text-muted/60 focus:bg-ivory focus:ring-ink/35 focus:outline-none"
                    />
                  </div>

                  <div className="rounded-2xl bg-cream/60 p-4 ring-1 ring-ink/[0.06]">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                        Date Stamp
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={editor.showDate}
                        onClick={() =>
                          commitPatch({
                            type: 'set-caption',
                            showDate: !editor.showDate,
                          })
                        }
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-500 ease-spring ${
                          editor.showDate ? 'bg-coral' : 'bg-ink/20'
                        }`}
                      >
                        <span
                          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-ivory shadow-[0_2px_6px_rgba(22,19,17,0.18)] transition-transform duration-500 ease-spring ${
                            editor.showDate ? 'translate-x-5.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {editor.showDate && (
                      <input
                        type="text"
                        maxLength={32}
                        value={editor.dateText}
                        aria-label="Date stamp text"
                        onChange={(e) =>
                          commitPatch(
                            { type: 'set-caption', dateText: e.target.value },
                            false
                          )
                        }
                        className="mt-3 w-full rounded-xl bg-ivory px-3.5 py-2.5 font-mono text-xs text-ink ring-1 ring-ink/[0.08] transition-[box-shadow] duration-500 ease-spring focus:ring-ink/35 focus:outline-none"
                      />
                    )}
                  </div>

                  <div>
                    <label className="mb-2.5 block font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                      Caption Typeface
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {CAPTION_FONTS.map((f) => {
                        const active = editor.captionFont === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() =>
                              commitPatch({
                                type: 'set-caption',
                                captionFont: f.id,
                              })
                            }
                            className={`flex flex-col items-center justify-center rounded-2xl px-2 py-3 ring-1 transition-[background-color,color,box-shadow,transform] duration-500 ease-spring active:scale-[0.97] ${
                              active
                                ? 'bg-ink text-ivory ring-ink shadow-[0_12px_24px_-14px_rgba(22,19,17,0.4)]'
                                : 'bg-cream/55 text-ink ring-ink/[0.07] hover:bg-cream hover:ring-ink/[0.16]'
                            }`}
                          >
                            <span
                              className={`${f.sampleClass} text-sm leading-tight`}
                            >
                              Aa
                            </span>
                            <span
                              className={`mt-1 text-[11px] ${
                                active ? 'text-ivory/80' : 'text-muted'
                              }`}
                            >
                              {f.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </BezelCard>
        </Reveal>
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
