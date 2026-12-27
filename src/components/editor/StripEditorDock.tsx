'use client';

import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { nanoid } from 'nanoid';
import {
  Check,
  CircleNotch,
  Eraser,
  FrameCorners,
  Newspaper,
  PenNib,
  SlidersHorizontal,
  Sparkle,
  Sticker as StickerIcon,
  TextT,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react';
import {
  MAX_CUSTOM_STICKERS,
  MAX_STICKERS,
  type CaptionFontId,
  type EditorPatch,
  type EditorState,
  type LayoutId,
  type StickerInstance,
} from '@/types/booth';
import { FILTERS, FRAME_THEMES, type FrameThemeDef } from '@/lib/presets';
import {
  STICKER_CATEGORIES,
  STICKERS,
  getStickerDataUrl,
  type StickerCategoryId,
} from '@/lib/stickers';
import {
  prepareCustomSticker,
  type CustomStickerShape,
} from '@/lib/customSticker';
import { BezelCard, Reveal } from '@/components/ui/StudioPrimitives';

export type DockTab = 'frames' | 'filters' | 'stickers' | 'doodle' | 'caption';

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
  { id: 'serif', label: 'Serif', sampleClass: 'font-serif' },
  { id: 'handwritten', label: 'Handwritten', sampleClass: 'font-hand text-base' },
  { id: 'mono', label: 'Mono', sampleClass: 'font-mono text-xs tracking-wider' },
];

const DOCK_TABS: Array<{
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

const clamp = (val: number, min: number, max: number) =>
  Math.min(max, Math.max(min, val));

function getFramePreviewStyle(theme: FrameThemeDef): CSSProperties {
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

export interface StripEditorDockProps {
  editor: EditorState;
  activeTab: DockTab;
  onSelectTab: (tab: DockTab) => void;
  filterPreviewSrc: string | null;
  selectedSticker: StickerInstance | null;
  onSelectSticker: (id: string | null) => void;
  doodleColor: string;
  onDoodleColorChange: (color: string) => void;
  doodleSize: number;
  onDoodleSizeChange: (size: number) => void;
  doodleMode: 'ink' | 'neon';
  onDoodleModeChange: (mode: 'ink' | 'neon') => void;
  eraserActive: boolean;
  onEraserToggle: (active: boolean) => void;
  onPatch: (patch: EditorPatch) => void;
  commitPatch: (patch: EditorPatch, recordUndo?: boolean) => void;
  pushUndoSnapshot: (snapshot: EditorState) => void;
}

export function StripEditorDock({
  editor,
  activeTab,
  onSelectTab,
  filterPreviewSrc,
  selectedSticker,
  onSelectSticker,
  doodleColor,
  onDoodleColorChange,
  doodleSize,
  onDoodleSizeChange,
  doodleMode,
  onDoodleModeChange,
  eraserActive,
  onEraserToggle,
  onPatch,
  commitPatch,
  pushUndoSnapshot,
}: StripEditorDockProps) {
  const [stickerCategory, setStickerCategory] = useState<
    StickerCategoryId | 'all'
  >('all');
  const [customShape, setCustomShape] =
    useState<CustomStickerShape>('original');
  const [uploadingSticker, setUploadingSticker] = useState(false);
  const [stickerUploadError, setStickerUploadError] = useState<string | null>(
    null
  );
  const customStickerInputRef = useRef<HTMLInputElement | null>(null);
  const sliderSnapshotPushedRef = useRef(false);

  const customStickerCount = useMemo(
    () => editor.stickers.filter((s) => Boolean(s.customSrc)).length,
    [editor.stickers]
  );
  const reachedCustomStickerCap = customStickerCount >= MAX_CUSTOM_STICKERS;
  const reachedTotalStickerCap = editor.stickers.length >= MAX_STICKERS;

  const filteredStickers = useMemo(() => {
    if (stickerCategory === 'all') return STICKERS;
    return STICKERS.filter((s) => s.category === stickerCategory);
  }, [stickerCategory]);

  const isPressEdition =
    editor.layout === 'newspaper-front' || editor.layout === 'magazine-cover';

  const handleAddSticker = (stickerId: string) => {
    if (reachedTotalStickerCap) {
      setStickerUploadError(
        `Maximum of ${MAX_STICKERS} stickers reached on this strip. Remove one to add another.`
      );
      return;
    }
    setStickerUploadError(null);
    const newSticker: StickerInstance = {
      id: `stk_${nanoid(8)}`,
      stickerId,
      x: clamp(0.5 + (Math.random() - 0.5) * 0.22, 0.14, 0.86),
      y: clamp(0.46 + (Math.random() - 0.5) * 0.28, 0.12, 0.84),
      scale: 1,
      rotation: Math.round((Math.random() - 0.5) * 16),
    };
    commitPatch({ type: 'sticker-add', sticker: newSticker });
    onSelectSticker(newSticker.id);
  };

  const handleCustomStickerUpload = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (reachedTotalStickerCap) {
      setStickerUploadError(
        `Maximum of ${MAX_STICKERS} stickers reached on this strip. Remove one to add another.`
      );
      return;
    }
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
      onSelectSticker(newSticker.id);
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

  const handleSliderEnd = () => {
    sliderSnapshotPushedRef.current = false;
  };

  const handleSliderChange = (
    stickerId: string,
    changes: Partial<Omit<StickerInstance, 'id'>>
  ) => {
    if (!sliderSnapshotPushedRef.current) {
      pushUndoSnapshot(editor);
      sliderSnapshotPushedRef.current = true;
    }
    onPatch({ type: 'sticker-update', id: stickerId, changes });
  };

  const handleDockTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % DOCK_TABS.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + DOCK_TABS.length) % DOCK_TABS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = DOCK_TABS.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      const nextTab = DOCK_TABS[nextIdx].id;
      onSelectTab(nextTab);
      document.getElementById(`dock-tab-${nextTab}`)?.focus();
    }
  };

  return (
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
          className="grid grid-cols-5 gap-1 border-b border-line bg-subtle p-1.5 sm:p-2"
        >
          {DOCK_TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`dock-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls="dock-tabpanel"
                tabIndex={isActive ? 0 : -1}
                onClick={() => onSelectTab(tab.id)}
                onKeyDown={(e) => handleDockTabKeyDown(e, idx)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-medium transition-[background-color,color,box-shadow,transform] duration-500 ease-spring active:scale-[0.97] sm:text-[11px] ${
                  isActive
                    ? 'bg-ink text-canvas shadow-sm'
                    : 'text-muted hover:bg-surface hover:text-ink'
                }`}
              >
                <Icon weight="light" className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="max-w-full truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Dock Tab Body */}
        <div
          id="dock-tabpanel"
          role="tabpanel"
          aria-labelledby={`dock-tab-${activeTab}`}
          className="flex-1 space-y-5 overflow-y-auto p-4 sm:space-y-6 sm:p-5"
        >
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
                        className={`flex flex-col items-center justify-center rounded-2xl border px-2 py-2.5 text-center transition-[background-color,color,border-color,transform] duration-500 ease-spring active:scale-[0.98] ${
                          active
                            ? 'border-ink bg-ink text-canvas'
                            : 'border-line bg-subtle text-ink hover:border-line-strong hover:bg-surface'
                        }`}
                      >
                        <span className="whitespace-nowrap font-mono text-xs font-semibold">
                          {opt.label}
                        </span>
                        <span
                          className={`mt-0.5 whitespace-nowrap text-[10px] ${
                            active ? 'text-canvas/75' : 'text-muted'
                          }`}
                        >
                          {opt.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {editor.layout === 'magazine-cover' ? (
                <div className="rounded-2xl border border-line bg-subtle p-4">
                  <p className="font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                    Full-Bleed Print
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink">
                    Magazine Cover prints edge-to-edge with no outer border. Switch
                    to Strip, Grid, Polaroid, or Newspaper to apply Frame Packs and
                    custom frame tints.
                  </p>
                </div>
              ) : (
                <>
                  <div>
                    <label className="mb-3 block font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                      Frame Packs
                    </label>
                    <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2">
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
                            className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition-[background-color,border-color,transform] duration-500 ease-spring active:scale-[0.98] ${
                              active
                                ? 'border-accent/70 bg-accent/10'
                                : 'border-line bg-subtle hover:border-line-strong hover:bg-surface'
                            }`}
                          >
                            <span
                              style={getFramePreviewStyle(theme)}
                              className="h-9 w-9 shrink-0 rounded-xl border border-line-strong"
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

                  <div className="rounded-2xl border border-line bg-subtle p-4">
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
                          className="font-mono text-[10px] font-medium tracking-wider text-accent-fg uppercase transition-opacity duration-300 ease-spring hover:opacity-75"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2.5">
                      <label className="relative flex h-8 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface transition-transform duration-500 ease-spring hover:scale-110">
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
                          style={
                            editor.customFrameColor
                              ? { backgroundColor: editor.customFrameColor }
                              : {
                                  backgroundImage:
                                    'conic-gradient(#D94B38, #C69B52, #89C98E, #99B8F5, #F48BA9, #D94B38)',
                                }
                          }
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
                            className={`h-7 w-7 rounded-full transition-transform duration-500 ease-spring hover:scale-110 ${
                              active
                                ? 'scale-110 ring-2 ring-accent ring-offset-2 ring-offset-subtle'
                                : 'border border-line-strong'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {/* FILTERS TAB */}
          {activeTab === 'filters' && (
            <>
              <div>
                <label className="mb-3 block font-mono text-[10px] font-medium tracking-[0.2em] text-muted uppercase">
                  Analog Color Grades
                </label>
                <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2">
                  {FILTERS.map((f) => {
                    const active = editor.filter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          commitPatch({ type: 'set-filter', filter: f.id })
                        }
                        className={`group overflow-hidden rounded-2xl border text-left transition-[border-color,transform] duration-500 ease-spring active:scale-[0.98] ${
                          active
                            ? 'border-accent/80'
                            : 'border-line hover:border-line-strong'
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
                              className="h-full w-full bg-gradient-to-br from-subtle via-accent/25 to-accent/50"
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
                              ? 'bg-accent/10 text-ink'
                              : 'bg-subtle text-ink'
                          }`}
                        >
                          <span className="truncate">{f.name}</span>
                          {active && (
                            <Check
                              weight="light"
                              className="h-3.5 w-3.5 shrink-0 text-accent-fg"
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Film Grain Toggle */}
              <div className="flex items-center justify-between rounded-2xl border border-line bg-subtle px-4 py-3.5">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-medium text-ink">
                    <Sparkle weight="light" className="h-4 w-4 text-accent-fg" />
                    <span>35mm Film Grain</span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted">
                    Adds crisp organic silver-halide texture
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Toggle 35mm film grain"
                  aria-checked={editor.grain}
                  onClick={() =>
                    commitPatch({ type: 'set-grain', grain: !editor.grain })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-500 ease-spring ${
                    editor.grain ? 'bg-accent' : 'bg-ink/20'
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform duration-500 ease-spring ${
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
              <div className="rounded-2xl border border-line bg-subtle p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-ink uppercase">
                    Upload Custom Sticker
                  </span>
                  <span
                    className={`font-mono text-[10px] font-medium ${
                      reachedCustomStickerCap ? 'text-accent-fg' : 'text-muted'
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
                        className={`whitespace-nowrap rounded-full border px-2.5 py-1.5 text-xs font-medium transition-[background-color,color,border-color,transform] duration-500 ease-spring active:scale-[0.98] ${
                          active
                            ? 'border-ink bg-ink text-canvas'
                            : 'border-line bg-surface text-ink hover:border-line-strong'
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
                  disabled={
                    uploadingSticker ||
                    reachedCustomStickerCap ||
                    reachedTotalStickerCap
                  }
                  onChange={handleCustomStickerUpload}
                  className="sr-only"
                />

                <button
                  type="button"
                  disabled={
                    uploadingSticker ||
                    reachedCustomStickerCap ||
                    reachedTotalStickerCap
                  }
                  onClick={() => customStickerInputRef.current?.click()}
                  className="mt-2.5 inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full border border-line-strong bg-surface px-4 py-2 text-xs font-medium text-ink transition-[background-color,color,border-color,transform,opacity] duration-500 ease-spring hover:border-ink hover:bg-ink hover:text-canvas active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {uploadingSticker ? (
                    <>
                      <CircleNotch
                        weight="light"
                        className="h-3.5 w-3.5 animate-spin"
                      />
                      <span>Preparing Sticker...</span>
                    </>
                  ) : reachedTotalStickerCap ? (
                    <span>
                      Strip Sticker Limit Reached ({MAX_STICKERS}/{MAX_STICKERS})
                    </span>
                  ) : reachedCustomStickerCap ? (
                    <span>
                      Sticker Limit Reached ({MAX_CUSTOM_STICKERS}/
                      {MAX_CUSTOM_STICKERS})
                    </span>
                  ) : (
                    <>
                      <UploadSimple weight="light" className="h-3.5 w-3.5" />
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
                    className="mt-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-[11px] font-medium leading-snug text-accent-fg"
                  >
                    {stickerUploadError}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setStickerCategory('all')}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-[background-color,color,border-color,transform] duration-500 ease-spring active:scale-[0.97] ${
                    stickerCategory === 'all'
                      ? 'border-ink bg-ink text-canvas'
                      : 'border-line bg-subtle text-muted hover:border-line-strong hover:text-ink'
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
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-[background-color,color,border-color,transform] duration-500 ease-spring active:scale-[0.97] ${
                        active
                          ? 'border-ink bg-ink text-canvas'
                          : 'border-line bg-subtle text-muted hover:border-line-strong hover:text-ink'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Selected Sticker Quick Controls */}
              {selectedSticker && (
                <div className="rounded-2xl border border-accent/35 bg-accent/10 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-accent-fg uppercase">
                      Selected Sticker
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        commitPatch({
                          type: 'sticker-remove',
                          id: selectedSticker.id,
                        });
                        onSelectSticker(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[11px] font-medium text-[#FAFAFA] transition-[background-color,transform] duration-500 ease-spring hover:bg-accent-hover active:scale-[0.97]"
                    >
                      <Trash weight="light" className="h-3 w-3" />
                      <span>Remove</span>
                    </button>
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
                    <label className="text-[11px] font-medium text-muted">
                      Size ({Math.round(selectedSticker.scale * 100)}%)
                      <input
                        type="range"
                        min={0.35}
                        max={2.4}
                        step={0.05}
                        value={selectedSticker.scale}
                        onChange={(e) =>
                          handleSliderChange(selectedSticker.id, {
                            scale: Number(e.target.value),
                          })
                        }
                        onPointerUp={handleSliderEnd}
                        onPointerCancel={handleSliderEnd}
                        onBlur={handleSliderEnd}
                        className="mt-1.5 w-full accent-accent"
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
                          handleSliderChange(selectedSticker.id, {
                            rotation: Number(e.target.value),
                          })
                        }
                        onPointerUp={handleSliderEnd}
                        onPointerCancel={handleSliderEnd}
                        onBlur={handleSliderEnd}
                        className="mt-1.5 w-full accent-accent"
                      />
                    </label>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 min-[380px]:grid-cols-4">
                {filteredStickers.map((sticker) => (
                  <button
                    key={sticker.id}
                    type="button"
                    title={`Add ${sticker.name}`}
                    onClick={() => handleAddSticker(sticker.id)}
                    className="koma-cv-auto flex aspect-square items-center justify-center rounded-2xl border border-line bg-subtle p-2 transition-[transform,background-color,border-color] duration-500 ease-spring hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface active:scale-95"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={getStickerDataUrl(sticker)}
                      alt={sticker.name}
                      loading="lazy"
                      decoding="async"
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
                          onDoodleColorChange(c.hex);
                          onEraserToggle(false);
                        }}
                        style={{ backgroundColor: c.hex }}
                        className={`h-8 w-8 rounded-full transition-transform duration-500 ease-spring hover:scale-110 ${
                          active
                            ? 'scale-110 ring-2 ring-accent ring-offset-2 ring-offset-surface'
                            : 'border border-line-strong'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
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
                            onDoodleSizeChange(s.size);
                            onEraserToggle(false);
                          }}
                          className={`rounded-xl border py-2 font-mono text-xs font-semibold transition-[background-color,color,border-color,transform] duration-500 ease-spring active:scale-[0.97] ${
                            active
                              ? 'border-ink bg-ink text-canvas'
                              : 'border-line bg-subtle text-ink hover:border-line-strong'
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
                        onDoodleModeChange('ink');
                        onEraserToggle(false);
                      }}
                      className={`rounded-xl border py-2 text-xs font-medium transition-[background-color,color,border-color,transform] duration-500 ease-spring active:scale-[0.97] ${
                        !eraserActive && doodleMode === 'ink'
                          ? 'border-ink bg-ink text-canvas'
                          : 'border-line bg-subtle text-ink hover:border-line-strong'
                      }`}
                    >
                      Ink
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDoodleModeChange('neon');
                        onEraserToggle(false);
                      }}
                      className={`rounded-xl border py-2 text-xs font-medium transition-[background-color,color,border-color,box-shadow,transform] duration-500 ease-spring active:scale-[0.97] ${
                        !eraserActive && doodleMode === 'neon'
                          ? 'border-accent bg-accent text-[#FAFAFA] shadow-[0_8px_20px_-6px_rgba(204,50,34,0.55)]'
                          : 'border-line bg-subtle text-ink hover:border-line-strong'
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
                  onClick={() => onEraserToggle(!eraserActive)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-full border py-2.5 text-xs font-medium transition-[background-color,color,border-color,transform] duration-500 ease-spring active:scale-[0.98] ${
                    eraserActive
                      ? 'border-accent bg-accent text-[#FAFAFA]'
                      : 'border-line-strong bg-subtle text-ink hover:bg-surface'
                  }`}
                >
                  <Eraser weight="light" className="h-4 w-4" />
                  <span>{eraserActive ? 'Eraser On' : 'Eraser Tool'}</span>
                </button>

                <button
                  type="button"
                  disabled={editor.doodles.length === 0}
                  onClick={() => commitPatch({ type: 'doodle-clear' })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2.5 text-xs font-medium text-accent-fg transition-[background-color,border-color,transform,opacity] duration-500 ease-spring hover:border-accent/40 hover:bg-accent/10 active:scale-[0.98] disabled:opacity-35"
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
                <div className="space-y-3.5 rounded-2xl border border-line bg-subtle p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Newspaper
                        weight="light"
                        className="h-4 w-4 text-accent-fg"
                      />
                      <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-ink uppercase">
                        Editorial Press Copy
                      </span>
                    </div>
                    <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-[10px] text-muted">
                      {editor.layout === 'magazine-cover'
                        ? 'Magazine'
                        : 'Broadsheet'}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="press-masthead-input"
                      className="font-mono text-[10px] font-medium tracking-[0.16em] text-ink uppercase"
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
                      className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm font-medium text-ink transition-[border-color] duration-300 ease-spring placeholder:text-muted/70 focus:border-ink focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="press-headline-input"
                      className="font-mono text-[10px] font-medium tracking-[0.16em] text-ink uppercase"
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
                      className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm font-medium text-ink transition-[border-color] duration-300 ease-spring placeholder:text-muted/70 focus:border-ink focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="press-dateline-input"
                      className="font-mono text-[10px] font-medium tracking-[0.16em] text-ink uppercase"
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
                      className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 font-mono text-xs text-ink transition-[border-color] duration-300 ease-spring placeholder:text-muted/70 focus:border-ink focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="press-subline-input"
                      className="font-mono text-[10px] font-medium tracking-[0.16em] text-ink uppercase"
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
                      className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-xs font-medium text-ink transition-[border-color] duration-300 ease-spring placeholder:text-muted/70 focus:border-ink focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {!isPressEdition && (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="strip-title-input"
                    className="font-mono text-[10px] font-medium tracking-[0.2em] text-ink uppercase"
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
                    className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-sm font-medium text-ink transition-[border-color] duration-300 ease-spring placeholder:text-muted/70 focus:border-ink focus:outline-none"
                  />
                </div>
              )}

              <div className="rounded-2xl border border-line bg-subtle p-4">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="strip-date-input"
                    className="font-mono text-[10px] font-medium tracking-[0.2em] text-ink uppercase"
                  >
                    Date Stamp
                  </label>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Toggle date stamp"
                    aria-checked={editor.showDate}
                    onClick={() =>
                      commitPatch({
                        type: 'set-caption',
                        showDate: !editor.showDate,
                      })
                    }
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-500 ease-spring ${
                      editor.showDate ? 'bg-accent' : 'bg-ink/20'
                    }`}
                  >
                    <span
                      className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform duration-500 ease-spring ${
                        editor.showDate ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {editor.showDate && (
                  <input
                    id="strip-date-input"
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
                    className="mt-3 w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 font-mono text-xs text-ink transition-[border-color] duration-300 ease-spring focus:border-ink focus:outline-none"
                  />
                )}
              </div>

              {!isPressEdition && (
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
                          className={`flex flex-col items-center justify-center rounded-2xl border px-2 py-3 transition-[background-color,color,border-color,transform] duration-500 ease-spring active:scale-[0.97] ${
                            active
                              ? 'border-ink bg-ink text-canvas'
                              : 'border-line bg-subtle text-ink hover:border-line-strong hover:bg-surface'
                          }`}
                        >
                          <span
                            className={`${f.sampleClass} text-sm leading-tight`}
                          >
                            Aa
                          </span>
                          <span
                            className={`mt-1 text-[11px] ${
                              active ? 'text-canvas/75' : 'text-muted'
                            }`}
                          >
                            {f.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </BezelCard>
    </Reveal>
  );
}
