import type {
  BoothStyleId,
  FilterId,
  FrameThemeId,
  SplitSceneId,
} from '@/types/booth';

// ─── BOOTH STYLES ─────────────────────────────────────────────────────────────

export interface BoothStyleDef {
  id: BoothStyleId;
  name: string;
  tagline: string;
  accent: string;
  swatches: [string, string, string];
  filter: FilterId;
  frameTheme: FrameThemeId;
  splitScene: SplitSceneId;
  posePrompts: boolean;
}

export const BOOTH_STYLES: BoothStyleDef[] = [
  {
    id: 'classic',
    name: 'Classic Studio',
    tagline: 'Warm analog strips on crisp archival ivory paper',
    accent: '#E84E3C',
    swatches: ['#FAF6F0', '#E84E3C', '#181512'],
    filter: 'warm-film',
    frameTheme: 'ivory-classic',
    splitScene: 'none',
    posePrompts: false,
  },
  {
    id: 'velvet',
    name: '1930s Velvet Automat',
    tagline: 'High-contrast silver noir behind crimson velvet drapes',
    accent: '#C99A4E',
    swatches: ['#3B1117', '#C99A4E', '#141210'],
    filter: 'noir-1930',
    frameTheme: 'velvet-gold',
    splitScene: 'velvet-curtain',
    posePrompts: false,
  },
  {
    id: 'k-trend',
    name: 'Korean Trend',
    tagline: 'Luminous Seoul Life4Cuts glow, soft clouds & cute poses',
    accent: '#E8839B',
    swatches: ['#FCE8EF', '#E8839B', '#A9C8F5'],
    filter: 'seoul-soft',
    frameTheme: 'pastel-clouds',
    splitScene: 'seoul-laundromat',
    posePrompts: true,
  },
  {
    id: 'meme',
    name: 'Meme & Pose Booth',
    tagline: 'Hard 35mm party flash, checkered borders & synced poses',
    accent: '#D93D32',
    swatches: ['#D93D32', '#FAF6F0', '#201917'],
    filter: 'flash-35mm',
    frameTheme: 'cherry-check',
    splitScene: 'karaoke-neon',
    posePrompts: true,
  },
  {
    id: 'upload',
    name: 'Upload & Craft',
    tagline: 'Drop your favorite camera-roll shots onto instant strips',
    accent: '#5A7B68',
    swatches: ['#F5F1E8', '#5A7B68', '#C99A4E'],
    filter: 'original',
    frameTheme: 'polaroid-paper',
    splitScene: 'none',
    posePrompts: false,
  },
];

export function getBoothStyleById(id: BoothStyleId): BoothStyleDef {
  return BOOTH_STYLES.find((s) => s.id === id) ?? BOOTH_STYLES[0];
}

// ─── FILTERS ──────────────────────────────────────────────────────────────────

export interface FilterDef {
  id: FilterId;
  name: string;
  cssFilter: string;
  overlayColor?: string;
  grainAmount: number; // 0..1
  vignette: number; // 0..1
}

export const FILTERS: FilterDef[] = [
  {
    id: 'original',
    name: 'Original',
    cssFilter: 'none',
    grainAmount: 0,
    vignette: 0,
  },
  {
    id: 'warm-film',
    name: 'Warm Film',
    cssFilter: 'contrast(1.06) saturate(1.12) sepia(0.14) brightness(1.02)',
    overlayColor: 'rgba(255, 214, 165, 0.08)',
    grainAmount: 0.22,
    vignette: 0.18,
  },
  {
    id: 'seoul-soft',
    name: 'Seoul Soft',
    cssFilter: 'brightness(1.08) contrast(0.94) saturate(1.06) hue-rotate(-3deg)',
    overlayColor: 'rgba(255, 224, 236, 0.10)',
    grainAmount: 0.08,
    vignette: 0.06,
  },
  {
    id: 'noir-1930',
    name: 'Noir 1930',
    cssFilter: 'grayscale(1) contrast(1.28) brightness(0.97)',
    overlayColor: 'rgba(20, 18, 16, 0.06)',
    grainAmount: 0.36,
    vignette: 0.42,
  },
  {
    id: 'vintage-sepia',
    name: 'Vintage Sepia',
    cssFilter: 'sepia(0.58) contrast(1.08) brightness(0.96) saturate(0.88)',
    overlayColor: 'rgba(182, 134, 78, 0.12)',
    grainAmount: 0.32,
    vignette: 0.35,
  },
  {
    id: 'flash-35mm',
    name: 'Flash 35mm',
    cssFilter: 'contrast(1.22) saturate(1.18) brightness(1.06)',
    overlayColor: 'rgba(255, 250, 235, 0.05)',
    grainAmount: 0.26,
    vignette: 0.3,
  },
  {
    id: 'dreamy-pastel',
    name: 'Dreamy Pastel',
    cssFilter: 'brightness(1.07) contrast(0.91) saturate(1.14) sepia(0.08) hue-rotate(-6deg)',
    overlayColor: 'rgba(218, 200, 255, 0.11)',
    grainAmount: 0.12,
    vignette: 0.1,
  },
  {
    id: 'night-neon',
    name: 'Night Neon',
    cssFilter: 'contrast(1.24) saturate(1.38) brightness(0.95) hue-rotate(8deg)',
    overlayColor: 'rgba(120, 40, 220, 0.12)',
    grainAmount: 0.28,
    vignette: 0.38,
  },
];

export function getFilterById(id: FilterId): FilterDef {
  return FILTERS.find((f) => f.id === id) ?? FILTERS[0];
}

// ─── FRAME THEMES ─────────────────────────────────────────────────────────────

export type FramePattern =
  | 'solid'
  | 'checkered'
  | 'sprockets'
  | 'clouds'
  | 'velvet-gold'
  | 'chrome'
  | 'polaroid'
  | 'receipt'
  | 'blossom'
  | 'botanical';

export interface FrameThemeDef {
  id: FrameThemeId;
  name: string;
  bg: string;
  textColor: string;
  mutedTextColor: string;
  borderColor: string;
  pattern: FramePattern;
}

export const FRAME_THEMES: FrameThemeDef[] = [
  {
    id: 'ivory-classic',
    name: 'Ivory Classic',
    bg: '#FAF6F0',
    textColor: '#181512',
    mutedTextColor: '#756A60',
    borderColor: '#E5DDD1',
    pattern: 'solid',
  },
  {
    id: 'midnight-noir',
    name: 'Midnight Noir',
    bg: '#141210',
    textColor: '#FAF6F0',
    mutedTextColor: '#A3988C',
    borderColor: '#2E2924',
    pattern: 'solid',
  },
  {
    id: 'cherry-check',
    name: 'Cherry Check',
    bg: '#FFF7F0',
    textColor: '#8E1D17',
    mutedTextColor: '#B44B42',
    borderColor: '#D93D32',
    pattern: 'checkered',
  },
  {
    id: 'film-35mm',
    name: 'Film 35mm',
    bg: '#171513',
    textColor: '#F3B45C',
    mutedTextColor: '#B5894B',
    borderColor: '#2D2924',
    pattern: 'sprockets',
  },
  {
    id: 'pastel-clouds',
    name: 'Pastel Clouds',
    bg: '#E8F1FD',
    textColor: '#3A4668',
    mutedTextColor: '#7482A6',
    borderColor: '#C5D8F5',
    pattern: 'clouds',
  },
  {
    id: 'velvet-gold',
    name: 'Velvet Gold',
    bg: '#3B1117',
    textColor: '#F1D494',
    mutedTextColor: '#C99A4E',
    borderColor: '#C99A4E',
    pattern: 'velvet-gold',
  },
  {
    id: 'y2k-chrome',
    name: 'Y2K Chrome',
    bg: '#D9DFEA',
    textColor: '#1E2333',
    mutedTextColor: '#56607A',
    borderColor: '#98A4BE',
    pattern: 'chrome',
  },
  {
    id: 'polaroid-paper',
    name: 'Polaroid Paper',
    bg: '#F5F1E8',
    textColor: '#24201C',
    mutedTextColor: '#7B7268',
    borderColor: '#DFD7C8',
    pattern: 'polaroid',
  },
  {
    id: 'thermal-receipt',
    name: 'Thermal Receipt',
    bg: '#F8F6F1',
    textColor: '#1B1917',
    mutedTextColor: '#6A655E',
    borderColor: '#D4CFC5',
    pattern: 'receipt',
  },
  {
    id: 'cherry-blossom',
    name: 'Cherry Blossom',
    bg: '#FDF3F5',
    textColor: '#4A2330',
    mutedTextColor: '#916070',
    borderColor: '#F0C7D2',
    pattern: 'blossom',
  },
  {
    id: 'pressed-botanical',
    name: 'Pressed Botanical',
    bg: '#F4F2EC',
    textColor: '#253328',
    mutedTextColor: '#667569',
    borderColor: '#D4D9CF',
    pattern: 'botanical',
  },
];

export function getFrameThemeById(id: FrameThemeId): FrameThemeDef {
  return FRAME_THEMES.find((t) => t.id === id) ?? FRAME_THEMES[0];
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * Draws crisp, resolution-independent frame background artwork for any strip or print size.
 */
export function drawFrameBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: FrameThemeDef,
  customColor?: string
): void {
  const baseBg = customColor || theme.bg;
  const u = Math.min(width, height);

  ctx.save();
  ctx.fillStyle = baseBg;
  ctx.fillRect(0, 0, width, height);

  switch (theme.pattern) {
    case 'solid': {
      // Subtle paper sheen + archival hairline frame
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, 'rgba(255,255,255,0.06)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.05)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      const inset = Math.max(8, u * 0.016);
      ctx.strokeStyle = theme.borderColor;
      ctx.lineWidth = Math.max(1.5, u * 0.0022);
      ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
      break;
    }

    case 'checkered': {
      const tile = Math.max(18, Math.round(u * 0.042));
      const accent = customColor ? 'rgba(217, 61, 50, 0.24)' : '#DF473B';
      ctx.fillStyle = accent;
      const cols = Math.ceil(width / tile);
      const rows = Math.ceil(height / tile);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if ((r + c) % 2 === 0) {
            ctx.fillRect(c * tile, r * tile, tile, tile);
          }
        }
      }
      // Subtle inner cream paper mat behind footer caption area
      const footerH = Math.round(height * 0.11);
      ctx.fillStyle = 'rgba(255, 248, 241, 0.92)';
      ctx.fillRect(tile * 0.7, height - footerH, width - tile * 1.4, footerH - tile * 0.6);
      ctx.strokeStyle = '#D93D32';
      ctx.lineWidth = Math.max(2, u * 0.003);
      ctx.strokeRect(tile * 0.7, height - footerH, width - tile * 1.4, footerH - tile * 0.6);
      break;
    }

    case 'sprockets': {
      // 35mm cinema negative rails with crisp rounded perforations & amber edge code
      const railW = Math.max(18, u * 0.048);
      const holeW = railW * 0.52;
      const holeH = holeW * 1.38;
      const step = holeH * 1.72;
      const holeR = holeW * 0.24;

      // Subtle glossy film sheen
      const sheen = ctx.createLinearGradient(0, 0, width, 0);
      sheen.addColorStop(0, 'rgba(255,255,255,0.05)');
      sheen.addColorStop(0.12, 'rgba(255,255,255,0)');
      sheen.addColorStop(0.88, 'rgba(255,255,255,0)');
      sheen.addColorStop(1, 'rgba(255,255,255,0.05)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, width, height);

      // Sprocket holes left & right
      const startY = step * 0.55;
      for (let y = startY; y < height - holeH * 0.8; y += step) {
        const leftX = (railW - holeW) * 0.52;
        const rightX = width - railW + (railW - holeW) * 0.48;
        ctx.fillStyle = '#EAE4D9';
        drawRoundedRectPath(ctx, leftX, y, holeW, holeH, holeR);
        ctx.fill();
        drawRoundedRectPath(ctx, rightX, y, holeW, holeH, holeR);
        ctx.fill();

        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = Math.max(1, u * 0.0015);
        ctx.stroke();
      }

      // Film stock edge markings
      ctx.save();
      ctx.fillStyle = 'rgba(243, 180, 92, 0.72)';
      ctx.font = `700 ${Math.max(9, Math.round(u * 0.015))}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const marks = ['KOMA 400', '▸ 01A', 'KOMA 400', '▸ 02A', 'KOMA 400', '▸ 03A'];
      marks.forEach((label, i) => {
        const my = ((i + 0.5) / marks.length) * height;
        ctx.save();
        ctx.translate(railW * 0.96, my);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText(label, 0, 0);
        ctx.restore();
      });
      ctx.restore();
      break;
    }

    case 'clouds': {
      // Soft sky-to-blush pastel wash + fluffy layered vector clouds + tiny stars
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      if (customColor) {
        sky.addColorStop(0, customColor);
        sky.addColorStop(1, '#FCECF2');
      } else {
        sky.addColorStop(0, '#D7E8FC');
        sky.addColorStop(0.55, '#ECF2FD');
        sky.addColorStop(1, '#FCE7F0');
      }
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      const drawCloud = (cx: number, cy: number, s: number, alpha: number) => {
        ctx.save();
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.42, 0, Math.PI * 2);
        ctx.arc(cx - s * 0.36, cy + s * 0.08, s * 0.3, 0, Math.PI * 2);
        ctx.arc(cx + s * 0.38, cy + s * 0.09, s * 0.32, 0, Math.PI * 2);
        ctx.arc(cx + s * 0.14, cy - s * 0.14, s * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      const cloudPositions: Array<[number, number, number, number]> = [
        [0.14, 0.05, 0.16, 0.85],
        [0.86, 0.09, 0.18, 0.8],
        [0.1, 0.34, 0.15, 0.72],
        [0.9, 0.46, 0.17, 0.78],
        [0.12, 0.72, 0.16, 0.8],
        [0.85, 0.82, 0.19, 0.82],
        [0.25, 0.94, 0.18, 0.88],
        [0.78, 0.95, 0.17, 0.88],
      ];
      for (const [nx, ny, ns, alpha] of cloudPositions) {
        drawCloud(width * nx, height * ny, u * ns, alpha);
      }

      // Tiny brass-gold sparkles
      ctx.fillStyle = 'rgba(227, 181, 95, 0.78)';
      const starSpots: Array<[number, number, number]> = [
        [0.07, 0.16, 0.014],
        [0.93, 0.24, 0.016],
        [0.08, 0.56, 0.015],
        [0.92, 0.68, 0.014],
        [0.12, 0.92, 0.015],
        [0.89, 0.91, 0.016],
      ];
      for (const [nx, ny, nr] of starSpots) {
        drawFourPointStar(ctx, width * nx, height * ny, u * nr, u * nr * 0.34);
        ctx.fill();
      }
      break;
    }

    case 'velvet-gold': {
      // Rich crushed-velvet vertical folds + Art Deco double brass frame & corner ornaments
      const folds = 10;
      for (let i = 0; i < folds; i++) {
        const x0 = (i / folds) * width;
        const w = width / folds;
        const foldGrad = ctx.createLinearGradient(x0, 0, x0 + w, 0);
        foldGrad.addColorStop(0, 'rgba(0,0,0,0.22)');
        foldGrad.addColorStop(0.45, 'rgba(255,195,180,0.06)');
        foldGrad.addColorStop(1, 'rgba(0,0,0,0.24)');
        ctx.fillStyle = foldGrad;
        ctx.fillRect(x0, 0, w + 1, height);
      }

      const m1 = Math.max(10, u * 0.02);
      const m2 = m1 + Math.max(5, u * 0.01);
      ctx.strokeStyle = '#C99A4E';
      ctx.lineWidth = Math.max(2, u * 0.004);
      ctx.strokeRect(m1, m1, width - m1 * 2, height - m1 * 2);

      ctx.strokeStyle = 'rgba(241, 212, 148, 0.65)';
      ctx.lineWidth = Math.max(1, u * 0.0018);
      ctx.strokeRect(m2, m2, width - m2 * 2, height - m2 * 2);

      // Corner Art Deco diamonds
      const corners: Array<[number, number]> = [
        [m1, m1],
        [width - m1, m1],
        [m1, height - m1],
        [width - m1, height - m1],
      ];
      const cs = Math.max(6, u * 0.013);
      ctx.fillStyle = '#F1D494';
      for (const [cx, cy] of corners) {
        drawFourPointStar(ctx, cx, cy, cs, cs * 0.45);
        ctx.fill();
      }
      break;
    }

    case 'chrome': {
      // Y2K brushed metallic iridescent chrome with specular bands & sharp stars
      const metal = ctx.createLinearGradient(0, 0, width, height);
      if (customColor) {
        metal.addColorStop(0, customColor);
        metal.addColorStop(0.5, '#F5F7FC');
        metal.addColorStop(1, customColor);
      } else {
        metal.addColorStop(0, '#BCC6DC');
        metal.addColorStop(0.22, '#F4F7FC');
        metal.addColorStop(0.46, '#C5CCE4');
        metal.addColorStop(0.66, '#E8DCF5');
        metal.addColorStop(0.84, '#F7FAFF');
        metal.addColorStop(1, '#AAB6D0');
      }
      ctx.fillStyle = metal;
      ctx.fillRect(0, 0, width, height);

      // Specular diagonal ribbons
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#FFFFFF';
      for (let i = 0; i < 4; i++) {
        const y = height * (0.12 + i * 0.24);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y - u * 0.25);
        ctx.lineTo(width, y - u * 0.14);
        ctx.lineTo(0, y + u * 0.11);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Chrome beveled outline
      const inset = Math.max(8, u * 0.015);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(2, u * 0.003);
      ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);

      // Sharp chrome stars
      const stars: Array<[number, number, number]> = [
        [0.08, 0.05, 0.022],
        [0.92, 0.12, 0.018],
        [0.07, 0.5, 0.016],
        [0.93, 0.72, 0.02],
        [0.12, 0.94, 0.024],
        [0.88, 0.93, 0.018],
      ];
      for (const [nx, ny, nr] of stars) {
        drawFourPointStar(ctx, width * nx, height * ny, u * nr, u * nr * 0.22);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#6D7A9C';
        ctx.lineWidth = Math.max(1, u * 0.0018);
        ctx.stroke();
      }
      break;
    }

    case 'polaroid': {
      // Warm tactile instant-film paper with subtle top light falloff & gentle embossed edge
      const paperGrad = ctx.createLinearGradient(0, 0, 0, height);
      paperGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
      paperGrad.addColorStop(0.75, 'rgba(0,0,0,0)');
      paperGrad.addColorStop(1, 'rgba(130,110,85,0.09)');
      ctx.fillStyle = paperGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle paper fiber flecks (deterministic PRNG so renders never flicker)
      let seed = 4219;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      ctx.fillStyle = 'rgba(120, 104, 84, 0.07)';
      const dotCount = Math.min(260, Math.round((width * height) / 14000));
      for (let i = 0; i < dotCount; i++) {
        const px = rand() * width;
        const py = rand() * height;
        const pr = 0.8 + rand() * 1.8;
        ctx.fillRect(px, py, pr, pr);
      }

      // Soft bevel border
      ctx.strokeStyle = 'rgba(150, 136, 118, 0.35)';
      ctx.lineWidth = Math.max(2, u * 0.003);
      ctx.strokeRect(1, 1, width - 2, height - 2);
      break;
    }

    case 'receipt': {
      // Subtle thermal paper roll sheen (gentle horizontal curl shading + vertical fade)
      const curlGrad = ctx.createLinearGradient(0, 0, width, 0);
      curlGrad.addColorStop(0, 'rgba(130, 122, 110, 0.09)');
      curlGrad.addColorStop(0.08, 'rgba(255, 255, 255, 0.08)');
      curlGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.04)');
      curlGrad.addColorStop(0.92, 'rgba(255, 255, 255, 0.08)');
      curlGrad.addColorStop(1, 'rgba(130, 122, 110, 0.09)');
      ctx.fillStyle = curlGrad;
      ctx.fillRect(0, 0, width, height);

      const vertGrad = ctx.createLinearGradient(0, 0, 0, height);
      vertGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      vertGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
      vertGrad.addColorStop(1, 'rgba(120, 112, 100, 0.08)');
      ctx.fillStyle = vertGrad;
      ctx.fillRect(0, 0, width, height);

      // Crisp serrated zigzag tear edges at top and bottom
      const toothH = Math.max(5, Math.min(14, u * 0.009));
      const toothW = Math.max(10, Math.min(26, u * 0.018));
      const teeth = Math.max(12, Math.ceil(width / toothW));
      const stepW = width / teeth;

      // Top notched cutouts
      ctx.fillStyle = 'rgba(27, 25, 23, 0.08)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let i = 0; i < teeth; i++) {
        ctx.lineTo(i * stepW + stepW * 0.5, toothH);
        ctx.lineTo((i + 1) * stepW, 0);
      }
      ctx.lineTo(width, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = theme.borderColor;
      ctx.lineWidth = Math.max(1.2, u * 0.0014);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let i = 0; i < teeth; i++) {
        ctx.lineTo(i * stepW + stepW * 0.5, toothH);
        ctx.lineTo((i + 1) * stepW, 0);
      }
      ctx.stroke();

      // Bottom notched cutouts
      ctx.fillStyle = 'rgba(27, 25, 23, 0.08)';
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let i = 0; i < teeth; i++) {
        ctx.lineTo(i * stepW + stepW * 0.5, height - toothH);
        ctx.lineTo((i + 1) * stepW, height);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = theme.borderColor;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let i = 0; i < teeth; i++) {
        ctx.lineTo(i * stepW + stepW * 0.5, height - toothH);
        ctx.lineTo((i + 1) * stepW, height);
      }
      ctx.stroke();

      // Subtle KOMA AUTOMAT · RECEIPT monospace header stamp + dotted rule
      const marginX = Math.max(24, u * 0.055);
      const stampFontSize = Math.max(9, Math.min(20, Math.round(u * 0.0145)));
      const stampY = toothH + Math.max(14, Math.min(28, u * 0.02));
      ctx.save();
      ctx.fillStyle = 'rgba(27, 25, 23, 0.58)';
      ctx.font = `600 ${stampFontSize}px ui-monospace, SFMono-Regular, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('KOMA AUTOMAT · RECEIPT', width / 2, stampY, width - marginX * 2);

      // Top dotted horizontal rule
      const topRuleY = stampY + Math.max(11, Math.min(20, u * 0.014));
      ctx.strokeStyle = 'rgba(27, 25, 23, 0.28)';
      ctx.lineWidth = Math.max(1.2, u * 0.0014);
      ctx.setLineDash([Math.max(3, u * 0.004), Math.max(4, u * 0.0055)]);
      ctx.beginPath();
      ctx.moveTo(marginX, topRuleY);
      ctx.lineTo(width - marginX, topRuleY);
      ctx.stroke();

      // Bottom dotted rule + crisp thermal barcode near bottom margin
      const barH = Math.max(14, Math.min(28, Math.round(u * 0.02)));
      const barBottom = height - toothH - Math.max(6, Math.min(12, u * 0.008));
      const barTop = barBottom - barH;
      const botRuleY = barTop - Math.max(8, Math.min(14, u * 0.009));

      ctx.beginPath();
      ctx.moveTo(marginX, botRuleY);
      ctx.lineTo(width - marginX, botRuleY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Deterministic POS thermal barcode pattern
      const barWeights = [
        2, 1, 1, 2, 3, 1, 1, 2, 1, 3, 1, 1, 2, 1, 2, 2, 1, 1, 3, 1, 2, 1, 1, 2,
        1, 2, 3, 1, 1, 2, 1, 1, 2, 2, 1, 3, 1, 1, 2, 1, 2, 1, 1, 2, 2, 1, 1, 2,
      ];
      const totalUnits = barWeights.reduce((acc, w) => acc + w, 0);
      const barcodeW = Math.min(width - marginX * 2, width * 0.42);
      const unitW = barcodeW / totalUnits;
      let bx = (width - barcodeW) / 2;
      ctx.fillStyle = 'rgba(27, 25, 23, 0.78)';
      for (let i = 0; i < barWeights.length; i++) {
        const w = barWeights[i] * unitW;
        if (i % 2 === 0) {
          ctx.fillRect(bx, barTop, Math.max(1, w), barH);
        }
        bx += w;
      }
      ctx.restore();
      break;
    }

    case 'blossom': {
      // Soft sakura blush radial glow
      const wash = ctx.createLinearGradient(0, 0, width, height);
      if (customColor) {
        wash.addColorStop(0, customColor);
        wash.addColorStop(1, '#FCE7EE');
      } else {
        wash.addColorStop(0, '#FFF7F9');
        wash.addColorStop(0.5, '#FDF1F4');
        wash.addColorStop(1, '#FAE3EA');
      }
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, width, height);

      const glowA = ctx.createRadialGradient(
        width * 0.12,
        height * 0.08,
        u * 0.02,
        width * 0.12,
        height * 0.08,
        u * 0.55
      );
      glowA.addColorStop(0, 'rgba(247, 192, 210, 0.34)');
      glowA.addColorStop(1, 'rgba(247, 192, 210, 0)');
      ctx.fillStyle = glowA;
      ctx.fillRect(0, 0, width, height);

      const glowB = ctx.createRadialGradient(
        width * 0.88,
        height * 0.92,
        u * 0.02,
        width * 0.88,
        height * 0.92,
        u * 0.58
      );
      glowB.addColorStop(0, 'rgba(243, 182, 204, 0.36)');
      glowB.addColorStop(1, 'rgba(243, 182, 204, 0)');
      ctx.fillStyle = glowB;
      ctx.fillRect(0, 0, width, height);

      // Delicate hairline blush border
      const inset = Math.max(10, u * 0.015);
      ctx.strokeStyle = 'rgba(229, 166, 187, 0.55)';
      ctx.lineWidth = Math.max(1.5, u * 0.002);
      ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);

      // Helper to paint a delicate 5-petal notched sakura blossom + champagne-gold stamens
      const drawSakura = (cx: number, cy: number, r: number, rot: number, alpha: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.globalAlpha = alpha;

        for (let p = 0; p < 5; p++) {
          ctx.save();
          ctx.rotate((p * Math.PI * 2) / 5);
          const pGrad = ctx.createLinearGradient(0, 0, 0, -r);
          pGrad.addColorStop(0, '#F29FB8');
          pGrad.addColorStop(0.45, '#F9CCD9');
          pGrad.addColorStop(1, '#FFF5F8');
          ctx.fillStyle = pGrad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-r * 0.48, -r * 0.22, -r * 0.44, -r * 0.82, -r * 0.12, -r * 0.96);
          ctx.lineTo(0, -r * 0.82);
          ctx.lineTo(r * 0.12, -r * 0.96);
          ctx.bezierCurveTo(r * 0.44, -r * 0.82, r * 0.48, -r * 0.22, 0, 0);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(214, 132, 160, 0.32)';
          ctx.lineWidth = Math.max(0.8, r * 0.03);
          ctx.stroke();
          ctx.restore();
        }

        // Champagne-gold center & delicate stamen dots
        ctx.fillStyle = '#D9B166';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.11, 0, Math.PI * 2);
        ctx.fill();

        for (let s = 0; s < 6; s++) {
          const a = (s * Math.PI * 2) / 6 + 0.3;
          const sx = Math.cos(a) * r * 0.26;
          const sy = Math.sin(a) * r * 0.26;
          ctx.strokeStyle = 'rgba(196, 152, 82, 0.65)';
          ctx.lineWidth = Math.max(0.7, r * 0.025);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(sx, sy);
          ctx.stroke();

          ctx.fillStyle = '#E5C27A';
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1.2, r * 0.055), 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      };

      const drawLoosePetal = (cx: number, cy: number, r: number, rot: number, alpha: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#F7BACD';
        ctx.beginPath();
        ctx.moveTo(0, r * 0.5);
        ctx.bezierCurveTo(-r * 0.55, r * 0.1, -r * 0.45, -r * 0.6, -r * 0.1, -r * 0.72);
        ctx.lineTo(0, -r * 0.55);
        ctx.lineTo(r * 0.1, -r * 0.72);
        ctx.bezierCurveTo(r * 0.45, -r * 0.6, r * 0.55, r * 0.1, 0, r * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };

      // Blossoms placed delicately around the outer margins
      const blossoms: Array<[number, number, number, number, number]> = [
        [0.055, 0.032, 0.034, 0.25, 0.92],
        [0.945, 0.045, 0.03, -0.4, 0.88],
        [0.042, 0.27, 0.026, 0.8, 0.84],
        [0.958, 0.36, 0.028, -0.7, 0.85],
        [0.045, 0.62, 0.029, 0.35, 0.86],
        [0.955, 0.71, 0.026, -0.2, 0.84],
        [0.08, 0.955, 0.036, 0.5, 0.92],
        [0.92, 0.945, 0.034, -0.55, 0.9],
      ];
      for (const [nx, ny, nr, rot, alpha] of blossoms) {
        drawSakura(width * nx, height * ny, u * nr, rot, alpha);
      }

      // Drifting single petals & champagne-gold pollen flecks along margins
      const petals: Array<[number, number, number, number, number]> = [
        [0.24, 0.018, 0.018, 0.9, 0.72],
        [0.74, 0.02, 0.016, -0.6, 0.68],
        [0.03, 0.14, 0.015, 1.3, 0.68],
        [0.97, 0.21, 0.017, -1.1, 0.72],
        [0.032, 0.46, 0.016, 0.6, 0.65],
        [0.968, 0.54, 0.015, -0.8, 0.65],
        [0.035, 0.81, 0.018, 1.1, 0.74],
        [0.965, 0.84, 0.016, -0.4, 0.7],
        [0.19, 0.97, 0.017, 0.5, 0.72],
        [0.82, 0.972, 0.016, -0.9, 0.7],
      ];
      for (const [nx, ny, nr, rot, alpha] of petals) {
        drawLoosePetal(width * nx, height * ny, u * nr, rot, alpha);
      }

      ctx.fillStyle = 'rgba(217, 177, 102, 0.68)';
      const goldDots: Array<[number, number, number]> = [
        [0.14, 0.022, 0.0045],
        [0.86, 0.025, 0.004],
        [0.028, 0.35, 0.004],
        [0.972, 0.44, 0.0045],
        [0.03, 0.73, 0.004],
        [0.97, 0.63, 0.004],
        [0.15, 0.935, 0.0045],
        [0.85, 0.932, 0.0045],
      ];
      for (const [nx, ny, nr] of goldDots) {
        ctx.beginPath();
        ctx.arc(width * nx, height * ny, Math.max(1.5, u * nr), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'botanical': {
      // Soft cotton deckle paper texture
      const paper = ctx.createLinearGradient(0, 0, width, height);
      if (customColor) {
        paper.addColorStop(0, customColor);
        paper.addColorStop(1, '#ECEAE1');
      } else {
        paper.addColorStop(0, '#F7F5EF');
        paper.addColorStop(0.5, '#F3F1EA');
        paper.addColorStop(1, '#EAE7DD');
      }
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, width, height);

      // Deterministic cotton fiber flecks
      let seed = 8831;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      ctx.fillStyle = 'rgba(84, 98, 82, 0.065)';
      const fleckCount = Math.min(320, Math.round((width * height) / 11000));
      for (let i = 0; i < fleckCount; i++) {
        const fx = rand() * width;
        const fy = rand() * height;
        const fw = 0.8 + rand() * 2.2;
        const fh = 0.6 + rand() * 1.4;
        ctx.fillRect(fx, fy, fw, fh);
      }

      // Subtle deckle hairline border
      const inset = Math.max(12, u * 0.017);
      ctx.strokeStyle = 'rgba(122, 138, 120, 0.42)';
      ctx.lineWidth = Math.max(1.4, u * 0.0018);
      ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);

      // Helper to paint a delicate pressed eucalyptus sprig curving along margins
      const drawEucalyptusSprig = (
        startX: number,
        startY: number,
        len: number,
        angle: number,
        curve: number,
        leafCount: number
      ) => {
        ctx.save();
        ctx.translate(startX, startY);
        ctx.rotate(angle);

        const cpX = len * 0.5;
        const cpY = curve;
        const endX = len;
        const endY = 0;

        // Tapered stem
        ctx.strokeStyle = 'rgba(72, 95, 76, 0.58)';
        ctx.lineWidth = Math.max(1.4, u * 0.0022);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(cpX, cpY, endX, endY);
        ctx.stroke();

        // Paired opposite oval eucalyptus leaves along the quadratic stem
        for (let i = 1; i <= leafCount; i++) {
          const t = i / (leafCount + 0.6);
          const mt = 1 - t;
          const px = mt * mt * 0 + 2 * mt * t * cpX + t * t * endX;
          const py = mt * mt * 0 + 2 * mt * t * cpY + t * t * endY;
          const dx = 2 * mt * (cpX - 0) + 2 * t * (endX - cpX);
          const dy = 2 * mt * (cpY - 0) + 2 * t * (endY - cpY);
          const tangent = Math.atan2(dy, dx);

          const sizeFactor = 1 - t * 0.38;
          const leafRx = Math.max(4, u * 0.017 * sizeFactor);
          const leafRy = leafRx * 0.68;

          for (const side of [-1, 1]) {
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(tangent + side * 0.92);
            ctx.translate(leafRx * 0.95, 0);

            // Soft pressed eucalyptus wash
            ctx.fillStyle =
              (i + (side > 0 ? 1 : 0)) % 2 === 0
                ? 'rgba(116, 141, 118, 0.36)'
                : 'rgba(84, 110, 88, 0.28)';
            ctx.beginPath();
            ctx.ellipse(0, 0, leafRx, leafRy, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = 'rgba(60, 82, 65, 0.48)';
            ctx.lineWidth = Math.max(0.8, u * 0.0012);
            ctx.stroke();

            // Delicate central leaf midrib vein
            ctx.beginPath();
            ctx.moveTo(-leafRx * 0.75, 0);
            ctx.lineTo(leafRx * 0.72, 0);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Terminal tip leaf
        ctx.save();
        ctx.translate(endX, endY);
        const tipRx = Math.max(3.5, u * 0.012);
        ctx.fillStyle = 'rgba(116, 141, 118, 0.38)';
        ctx.beginPath();
        ctx.ellipse(tipRx * 0.8, 0, tipRx, tipRx * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(60, 82, 65, 0.45)';
        ctx.lineWidth = Math.max(0.8, u * 0.0011);
        ctx.stroke();
        ctx.restore();

        ctx.restore();
      };

      // Curving pressed eucalyptus stems framed cleanly along top, side, and bottom margins
      drawEucalyptusSprig(width * 0.02, height * 0.028, u * 0.24, 0.14, u * 0.028, 5);
      drawEucalyptusSprig(width * 0.98, height * 0.032, u * 0.22, Math.PI - 0.16, -u * 0.026, 5);
      drawEucalyptusSprig(width * 0.024, height * 0.34, u * 0.2, Math.PI / 2 - 0.06, -u * 0.02, 4);
      drawEucalyptusSprig(width * 0.976, height * 0.56, u * 0.21, Math.PI / 2 + 0.06, u * 0.022, 4);
      drawEucalyptusSprig(width * 0.025, height * 0.968, u * 0.26, -0.15, -u * 0.03, 6);
      drawEucalyptusSprig(width * 0.975, height * 0.962, u * 0.25, Math.PI + 0.14, u * 0.028, 6);
      break;
    }
  }

  ctx.restore();
}

// ─── SPLIT SCENES (VIRTUAL BACKDROPS) ─────────────────────────────────────────

export interface SplitSceneDef {
  id: SplitSceneId;
  name: string;
  tagline: string;
  previewColors: [string, string, string];
}

export const SPLIT_SCENES: SplitSceneDef[] = [
  {
    id: 'none',
    name: 'Natural Camera',
    tagline: 'Keep your real room background',
    previewColors: ['#2B2622', '#524942', '#FAF6F0'],
  },
  {
    id: 'velvet-curtain',
    name: 'Velvet Curtain',
    tagline: '1930s crimson theater drapes & brass spotlight',
    previewColors: ['#5E1621', '#2B090E', '#C99A4E'],
  },
  {
    id: 'paris-cafe',
    name: 'Paris Café',
    tagline: 'Twilight bistro windows, warm sconces & Eiffel glow',
    previewColors: ['#243055', '#E8B87D', '#C95A49'],
  },
  {
    id: 'seoul-laundromat',
    name: 'Seoul Laundromat',
    tagline: 'Pastel mint tiles, chrome washers & soft pink neon',
    previewColors: ['#CBE8E0', '#F59BB6', '#FAF6F0'],
  },
  {
    id: 'karaoke-neon',
    name: 'Midnight Karaoke',
    tagline: 'Electric violet & magenta noraebang glow tubes',
    previewColors: ['#1A0F3B', '#FF3B9A', '#32E6FF'],
  },
  {
    id: 'tokyo-subway',
    name: 'Tokyo Subway',
    tagline: 'Night skyline commuter car with hanging straps',
    previewColors: ['#18243E', '#DCE4EE', '#F4B858'],
  },
  {
    id: 'sunny-picnic',
    name: 'Sunny Picnic',
    tagline: 'Golden-hour meadow sky, daisies & gingham blanket',
    previewColors: ['#8EC9F5', '#93C47D', '#F3D27A'],
  },
];

export function getSplitSceneById(id: SplitSceneId): SplitSceneDef {
  return SPLIT_SCENES.find((s) => s.id === id) ?? SPLIT_SCENES[0];
}

/**
 * Paints rich, atmospheric procedural artwork spanning continuously across
 * left & right halves when side === 'left' or 'right', or full canvas when 'full'.
 */
export function drawSplitSceneBackdrop(
  ctx: CanvasRenderingContext2D,
  sceneId: SplitSceneId,
  width: number,
  height: number,
  side: 'full' | 'left' | 'right' = 'full'
): void {
  if (sceneId === 'none') return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();

  // Unified panoramic canvas space so left + right halves join seamlessly at x = W/2
  const W = side === 'full' ? width : width * 2;
  const H = height;
  if (side === 'right') {
    ctx.translate(-width, 0);
  }

  switch (sceneId) {
    case 'velvet-curtain': {
      // Rich burgundy base + pleated velvet folds
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#4E121B');
      bg.addColorStop(0.55, '#6D1826');
      bg.addColorStop(1, '#26080D');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const pleatCount = 16;
      const pw = W / pleatCount;
      for (let i = 0; i < pleatCount; i++) {
        const x = i * pw;
        const g = ctx.createLinearGradient(x, 0, x + pw, 0);
        g.addColorStop(0, 'rgba(15, 2, 5, 0.58)');
        g.addColorStop(0.32, 'rgba(180, 56, 74, 0.34)');
        g.addColorStop(0.55, 'rgba(255, 165, 150, 0.14)');
        g.addColorStop(1, 'rgba(15, 2, 5, 0.62)');
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, pw + 1, H);
      }

      // Top scalloped brass-trimmed valance spanning the entire stage
      const valH = H * 0.11;
      ctx.fillStyle = '#330B12';
      ctx.fillRect(0, 0, W, valH * 0.6);
      const scallops = 10;
      const sw = W / scallops;
      for (let i = 0; i < scallops; i++) {
        ctx.beginPath();
        ctx.arc(i * sw + sw / 2, valH * 0.55, sw * 0.54, 0, Math.PI);
        ctx.fillStyle = '#471019';
        ctx.fill();
        ctx.strokeStyle = '#C99A4E';
        ctx.lineWidth = Math.max(2, H * 0.006);
        ctx.stroke();
      }

      // Warm overhead spotlight cone centered across the seam
      const spot = ctx.createRadialGradient(W * 0.5, H * 0.12, H * 0.05, W * 0.5, H * 0.48, W * 0.52);
      spot.addColorStop(0, 'rgba(255, 224, 165, 0.28)');
      spot.addColorStop(0.55, 'rgba(201, 154, 78, 0.08)');
      spot.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, W, H);

      // Subtle floating gold dust motes
      ctx.fillStyle = 'rgba(246, 217, 148, 0.55)';
      const motes = [
        [0.18, 0.24, 2.5], [0.32, 0.38, 2], [0.46, 0.22, 3], [0.54, 0.3, 2.5],
        [0.68, 0.25, 2.2], [0.82, 0.4, 2.8], [0.26, 0.62, 1.8], [0.74, 0.58, 2.2],
      ];
      for (const [mx, my, mr] of motes) {
        ctx.beginPath();
        ctx.arc(W * mx, H * my, mr * (H / 500), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'paris-cafe': {
      // Warm cream bistro wall + wainscoting
      const wall = ctx.createLinearGradient(0, 0, 0, H);
      wall.addColorStop(0, '#F0DFC8');
      wall.addColorStop(0.74, '#DFC3A1');
      wall.addColorStop(1, '#5D3D2E');
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, W, H);

      // Lower wood wainscot
      ctx.fillStyle = '#4B2F24';
      ctx.fillRect(0, H * 0.74, W, H * 0.26);
      ctx.fillStyle = '#C99A4E';
      ctx.fillRect(0, H * 0.74, W, H * 0.014);

      // Giant arched Parisian twilight window centered across the split seam
      const winW = W * 0.54;
      const winX = (W - winW) / 2;
      const winTop = H * 0.1;
      const winBot = H * 0.72;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(winX, winBot);
      ctx.lineTo(winX, winTop + winW * 0.25);
      ctx.quadraticCurveTo(W * 0.5, winTop - H * 0.06, winX + winW, winTop + winW * 0.25);
      ctx.lineTo(winX + winW, winBot);
      ctx.closePath();
      ctx.clip();

      // Twilight Paris sky
      const sky = ctx.createLinearGradient(0, winTop, 0, winBot);
      sky.addColorStop(0, '#1B254B');
      sky.addColorStop(0.6, '#3B4272');
      sky.addColorStop(1, '#D88D73');
      ctx.fillStyle = sky;
      ctx.fillRect(winX, winTop, winW, winBot - winTop);

      // Distant Eiffel Tower silhouette right near the shared horizon
      ctx.fillStyle = '#1C1D33';
      ctx.beginPath();
      ctx.moveTo(W * 0.5, H * 0.22);
      ctx.lineTo(W * 0.515, H * 0.44);
      ctx.lineTo(W * 0.555, winBot);
      ctx.lineTo(W * 0.528, winBot);
      ctx.quadraticCurveTo(W * 0.5, H * 0.58, W * 0.472, winBot);
      ctx.lineTo(W * 0.445, winBot);
      ctx.lineTo(W * 0.485, H * 0.44);
      ctx.closePath();
      ctx.fill();

      // Sparkling tower lights & warm string fairy lights
      ctx.fillStyle = '#FFE6A3';
      for (let i = 0; i < 12; i++) {
        const lx = winX + ((i + 0.5) / 12) * winW;
        const sag = Math.sin((i / 11) * Math.PI) * H * 0.08;
        ctx.beginPath();
        ctx.arc(lx, H * 0.22 + sag, Math.max(2.5, H * 0.008), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Window mullions & arch border
      ctx.strokeStyle = '#3E271E';
      ctx.lineWidth = Math.max(4, H * 0.012);
      ctx.beginPath();
      ctx.moveTo(winX, winBot);
      ctx.lineTo(winX, winTop + winW * 0.25);
      ctx.quadraticCurveTo(W * 0.5, winTop - H * 0.06, winX + winW, winTop + winW * 0.25);
      ctx.lineTo(winX + winW, winBot);
      ctx.closePath();
      ctx.stroke();

      // Mullion grid lines
      ctx.lineWidth = Math.max(2, H * 0.006);
      ctx.beginPath();
      ctx.moveTo(W * 0.5, winTop + H * 0.05);
      ctx.lineTo(W * 0.5, winBot);
      ctx.moveTo(winX, H * 0.45);
      ctx.lineTo(winX + winW, H * 0.45);
      ctx.stroke();

      // Warm brass wall sconces on left & right walls
      for (const sx of [W * 0.11, W * 0.89]) {
        const glow = ctx.createRadialGradient(sx, H * 0.34, 4, sx, H * 0.34, W * 0.14);
        glow.addColorStop(0, 'rgba(255, 228, 160, 0.72)');
        glow.addColorStop(1, 'rgba(255, 210, 130, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(sx - W * 0.15, H * 0.18, W * 0.3, H * 0.36);

        ctx.fillStyle = '#FFF6DC';
        ctx.beginPath();
        ctx.arc(sx, H * 0.34, H * 0.036, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#C99A4E';
        ctx.fillRect(sx - H * 0.012, H * 0.37, H * 0.024, H * 0.065);
      }
      break;
    }

    case 'seoul-laundromat': {
      // Aesthetic pastel mint tiled wall + warm cream lower cabinet + row of chrome washers
      ctx.fillStyle = '#D5EFE8';
      ctx.fillRect(0, 0, W, H);

      // Subtle pastel tile grid
      const tile = Math.max(24, H * 0.075);
      ctx.strokeStyle = 'rgba(130, 178, 168, 0.32)';
      ctx.lineWidth = Math.max(1, H * 0.0025);
      for (let x = 0; x <= W; x += tile) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H * 0.56);
        ctx.stroke();
      }
      for (let y = 0; y <= H * 0.56; y += tile) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Soft pink neon sign centered across the seam ("24H COIN WASH")
      const signW = W * 0.34;
      const signH = H * 0.12;
      const signX = (W - signW) / 2;
      const signY = H * 0.1;
      const neonGlow = ctx.createRadialGradient(W * 0.5, signY + signH / 2, 10, W * 0.5, signY + signH / 2, signW * 0.85);
      neonGlow.addColorStop(0, 'rgba(255, 132, 176, 0.36)');
      neonGlow.addColorStop(1, 'rgba(255, 132, 176, 0)');
      ctx.fillStyle = neonGlow;
      ctx.fillRect(0, 0, W, H * 0.42);

      drawRoundedRectPath(ctx, signX, signY, signW, signH, signH * 0.28);
      ctx.fillStyle = 'rgba(34, 28, 42, 0.86)';
      ctx.fill();
      ctx.strokeStyle = '#FF7EB3';
      ctx.lineWidth = Math.max(3, H * 0.008);
      ctx.stroke();

      ctx.fillStyle = '#FFD1E6';
      ctx.font = `700 ${Math.round(H * 0.048)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('24H SEOUL WASH', W * 0.5, signY + signH * 0.52);

      // Cream washer bank spanning continuously left to right
      const bankY = H * 0.44;
      ctx.fillStyle = '#F7F3EC';
      ctx.fillRect(0, bankY, W, H - bankY);
      ctx.fillStyle = '#E6DFD3';
      ctx.fillRect(0, bankY, W, H * 0.022);

      const washerCount = 4;
      const slotW = W / washerCount;
      const drumR = Math.min(slotW * 0.34, H * 0.2);
      for (let i = 0; i < washerCount; i++) {
        const cx = slotW * (i + 0.5);
        const cy = H * 0.72;

        // Machine divider line
        if (i > 0) {
          ctx.strokeStyle = '#DBD2C5';
          ctx.lineWidth = Math.max(2, H * 0.004);
          ctx.beginPath();
          ctx.moveTo(i * slotW, bankY);
          ctx.lineTo(i * slotW, H);
          ctx.stroke();
        }

        // Control knobs above drum
        ctx.fillStyle = '#F59BB6';
        ctx.fillRect(cx - drumR * 0.85, bankY + H * 0.045, drumR * 0.55, H * 0.028);
        ctx.fillStyle = '#8BC4B8';
        ctx.beginPath();
        ctx.arc(cx + drumR * 0.58, bankY + H * 0.06, H * 0.018, 0, Math.PI * 2);
        ctx.fill();

        // Chrome porthole rim
        ctx.beginPath();
        ctx.arc(cx, cy, drumR, 0, Math.PI * 2);
        ctx.fillStyle = '#C9D3DC';
        ctx.fill();
        ctx.strokeStyle = '#8E9AA6';
        ctx.lineWidth = Math.max(3, H * 0.008);
        ctx.stroke();

        // Glass window + pastel suds swirl inside
        ctx.beginPath();
        ctx.arc(cx, cy, drumR * 0.76, 0, Math.PI * 2);
        const glass = ctx.createRadialGradient(cx - drumR * 0.2, cy - drumR * 0.2, 4, cx, cy, drumR * 0.8);
        glass.addColorStop(0, '#EBF7FA');
        glass.addColorStop(0.55, '#89B5C9');
        glass.addColorStop(1, '#44657C');
        ctx.fillStyle = glass;
        ctx.fill();

        // Glass glare arc
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = Math.max(3, H * 0.009);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, drumR * 0.58, -Math.PI * 0.82, -Math.PI * 0.35);
        ctx.stroke();
      }
      break;
    }

    case 'karaoke-neon': {
      // Deep midnight indigo noraebang booth with neon geometry & disco sparkles
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#120829');
      bg.addColorStop(0.5, '#1F0E45');
      bg.addColorStop(1, '#100724');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle diamond acoustic wall panels
      ctx.strokeStyle = 'rgba(134, 92, 224, 0.18)';
      ctx.lineWidth = Math.max(1.5, H * 0.003);
      const step = Math.max(44, H * 0.14);
      for (let x = -H; x < W + H; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + H, H);
        ctx.moveTo(x + H, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }

      // Glowing ambient washes (cyan left, magenta right, blending at center)
      const gLeft = ctx.createRadialGradient(W * 0.22, H * 0.4, 10, W * 0.22, H * 0.4, W * 0.42);
      gLeft.addColorStop(0, 'rgba(42, 230, 255, 0.26)');
      gLeft.addColorStop(1, 'rgba(42, 230, 255, 0)');
      ctx.fillStyle = gLeft;
      ctx.fillRect(0, 0, W, H);

      const gRight = ctx.createRadialGradient(W * 0.78, H * 0.45, 10, W * 0.78, H * 0.45, W * 0.42);
      gRight.addColorStop(0, 'rgba(255, 58, 162, 0.28)');
      gRight.addColorStop(1, 'rgba(255, 58, 162, 0)');
      ctx.fillStyle = gRight;
      ctx.fillRect(0, 0, W, H);

      // Continuous neon tubes spanning left to right
      const drawTube = (x1: number, y1: number, x2: number, y2: number, color: string) => {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = Math.max(14, H * 0.04);
        ctx.lineWidth = Math.max(5, H * 0.014);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.strokeStyle = '#FFFFFF';
        ctx.shadowBlur = 0;
        ctx.lineWidth = Math.max(2, H * 0.005);
        ctx.stroke();
        ctx.restore();
      };

      drawTube(W * 0.05, H * 0.16, W * 0.95, H * 0.16, '#32E6FF');
      drawTube(W * 0.14, H * 0.86, W * 0.86, H * 0.86, '#FF3B9A');

      // Shared glowing neon heart centered on the split seam!
      ctx.save();
      ctx.strokeStyle = '#FF4DB2';
      ctx.shadowColor = '#FF3B9A';
      ctx.shadowBlur = Math.max(18, H * 0.05);
      ctx.lineWidth = Math.max(4, H * 0.012);
      const hx = W * 0.5;
      const hy = H * 0.36;
      const hs = H * 0.16;
      ctx.beginPath();
      ctx.moveTo(hx, hy + hs * 0.85);
      ctx.bezierCurveTo(hx - hs * 1.15, hy + hs * 0.15, hx - hs * 0.9, hy - hs * 0.72, hx, hy - hs * 0.18);
      ctx.bezierCurveTo(hx + hs * 0.9, hy - hs * 0.72, hx + hs * 1.15, hy + hs * 0.15, hx, hy + hs * 0.85);
      ctx.stroke();
      ctx.restore();

      // Disco ball bokeh dots
      const dots: Array<[number, number, string]> = [
        [0.12, 0.32, '#32E6FF'], [0.24, 0.25, '#FF6AC1'], [0.38, 0.56, '#FFE270'],
        [0.62, 0.24, '#32E6FF'], [0.76, 0.34, '#FFE270'], [0.88, 0.58, '#FF6AC1'],
        [0.18, 0.72, '#B678FF'], [0.84, 0.74, '#32E6FF'],
      ];
      for (const [dx, dy, color] of dots) {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.arc(W * dx, H * dy, Math.max(3, H * 0.01), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      break;
    }

    case 'tokyo-subway': {
      // Clean retro-modern Tokyo metro interior with wide night skyline window & commuter straps
      ctx.fillStyle = '#E4E9EF';
      ctx.fillRect(0, 0, W, H);

      // Upper ad / route strip band
      ctx.fillStyle = '#CFD8E3';
      ctx.fillRect(0, 0, W, H * 0.16);
      ctx.fillStyle = '#E84E3C';
      ctx.fillRect(0, H * 0.15, W, H * 0.018);

      // Station route dots along header
      const stops = 9;
      ctx.strokeStyle = '#31445E';
      ctx.lineWidth = Math.max(2, H * 0.005);
      ctx.beginPath();
      ctx.moveTo(W * 0.08, H * 0.08);
      ctx.lineTo(W * 0.92, H * 0.08);
      ctx.stroke();
      for (let i = 0; i < stops; i++) {
        const sx = W * (0.08 + (i / (stops - 1)) * 0.84);
        ctx.beginPath();
        ctx.arc(sx, H * 0.08, H * 0.016, 0, Math.PI * 2);
        ctx.fillStyle = i === 4 ? '#E84E3C' : '#FAF6F0';
        ctx.fill();
        ctx.stroke();
      }

      // Panoramic metro window with Tokyo twilight skyline
      const wx = W * 0.05;
      const wy = H * 0.22;
      const ww = W * 0.9;
      const wh = H * 0.44;
      ctx.save();
      drawRoundedRectPath(ctx, wx, wy, ww, wh, H * 0.035);
      ctx.clip();

      const night = ctx.createLinearGradient(0, wy, 0, wy + wh);
      night.addColorStop(0, '#0F1930');
      night.addColorStop(0.68, '#1E3156');
      night.addColorStop(1, '#3B486B');
      ctx.fillStyle = night;
      ctx.fillRect(wx, wy, ww, wh);

      // Stylized city skyline blocks + glowing apartment windows
      const buildings: Array<[number, number, number]> = [
        [0.05, 0.11, 0.46], [0.15, 0.09, 0.58], [0.23, 0.12, 0.42], [0.34, 0.08, 0.66],
        [0.41, 0.1, 0.52], [0.5, 0.12, 0.62], [0.61, 0.09, 0.45], [0.69, 0.11, 0.56],
        [0.79, 0.1, 0.48], [0.88, 0.09, 0.54],
      ];
      for (const [bx, bw, bh] of buildings) {
        const rx = W * bx;
        const rw = W * bw;
        const rh = wh * bh;
        const ry = wy + wh - rh;
        ctx.fillStyle = '#121B2E';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.fillStyle = '#FAD37A';
        for (let wyi = ry + 10; wyi < wy + wh - 10; wyi += Math.max(12, wh * 0.09)) {
          for (let wxi = rx + 8; wxi < rx + rw - 10; wxi += Math.max(12, rw * 0.22)) {
            if (((Math.round(wxi + wyi)) % 3) !== 0) {
              ctx.fillRect(wxi, wyi, Math.max(4, rw * 0.09), Math.max(5, wh * 0.035));
            }
          }
        }
      }
      ctx.restore();

      // Brushed metal window bezel
      drawRoundedRectPath(ctx, wx, wy, ww, wh, H * 0.035);
      ctx.strokeStyle = '#7C8A9B';
      ctx.lineWidth = Math.max(4, H * 0.01);
      ctx.stroke();

      // Plush emerald commuter bench along bottom
      ctx.fillStyle = '#336C5B';
      ctx.fillRect(0, H * 0.76, W, H * 0.24);
      ctx.fillStyle = '#255245';
      ctx.fillRect(0, H * 0.76, W, H * 0.025);

      // Stainless overhead grab rail + hanging white commuter rings
      const barY = H * 0.2;
      ctx.fillStyle = '#9BA8B8';
      ctx.fillRect(0, barY, W, H * 0.018);
      for (let i = 0; i < 6; i++) {
        const hx = W * (0.1 + i * 0.16);
        ctx.strokeStyle = '#4B5563';
        ctx.lineWidth = Math.max(3, H * 0.008);
        ctx.beginPath();
        ctx.moveTo(hx, barY + H * 0.015);
        ctx.lineTo(hx, barY + H * 0.12);
        ctx.stroke();

        ctx.strokeStyle = '#FAF6F0';
        ctx.lineWidth = Math.max(4, H * 0.011);
        ctx.beginPath();
        ctx.arc(hx, barY + H * 0.155, H * 0.038, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case 'sunny-picnic': {
      // Golden-hour blue sky, sunlit rays, soft fluffy clouds, rolling meadow & checkered blanket
      const sky = ctx.createLinearGradient(0, 0, 0, H * 0.7);
      sky.addColorStop(0, '#7AC2F4');
      sky.addColorStop(0.65, '#C4E4FA');
      sky.addColorStop(1, '#FFF3D4');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      // Warm golden sun near upper-center glow
      const sun = ctx.createRadialGradient(W * 0.5, H * 0.18, 6, W * 0.5, H * 0.18, W * 0.34);
      sun.addColorStop(0, 'rgba(255, 246, 198, 0.95)');
      sun.addColorStop(0.3, 'rgba(255, 224, 138, 0.42)');
      sun.addColorStop(1, 'rgba(255, 224, 138, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, W, H * 0.65);

      // Fluffy clouds across sky
      const drawCloud = (cx: number, cy: number, r: number) => {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.arc(cx - r * 0.85, cy + r * 0.2, r * 0.72, 0, Math.PI * 2);
        ctx.arc(cx + r * 0.9, cy + r * 0.22, r * 0.76, 0, Math.PI * 2);
        ctx.fill();
      };
      drawCloud(W * 0.18, H * 0.2, H * 0.075);
      drawCloud(W * 0.82, H * 0.22, H * 0.082);
      drawCloud(W * 0.54, H * 0.14, H * 0.055);

      // Rolling sunlit hills
      ctx.fillStyle = '#9BC884';
      ctx.beginPath();
      ctx.moveTo(0, H * 0.64);
      ctx.quadraticCurveTo(W * 0.28, H * 0.5, W * 0.55, H * 0.62);
      ctx.quadraticCurveTo(W * 0.8, H * 0.72, W, H * 0.58);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#7CB169';
      ctx.beginPath();
      ctx.moveTo(0, H * 0.74);
      ctx.quadraticCurveTo(W * 0.42, H * 0.64, W * 0.72, H * 0.74);
      ctx.quadraticCurveTo(W * 0.88, H * 0.79, W, H * 0.72);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();

      // Coral & cream gingham picnic blanket arc along bottom foreground
      const blanketTop = H * 0.82;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, blanketTop + H * 0.03);
      ctx.quadraticCurveTo(W * 0.5, blanketTop - H * 0.06, W, blanketTop + H * 0.03);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.clip();

      ctx.fillStyle = '#FAF4EB';
      ctx.fillRect(0, blanketTop - H * 0.06, W, H - blanketTop + H * 0.06);
      const cell = Math.max(18, H * 0.048);
      ctx.fillStyle = 'rgba(232, 78, 60, 0.78)';
      for (let y = blanketTop - H * 0.08; y < H; y += cell) {
        for (let x = 0; x < W; x += cell) {
          const xi = Math.floor(x / cell);
          const yi = Math.floor(y / cell);
          if ((xi + yi) % 2 === 0) {
            ctx.fillRect(x, y, cell, cell);
          }
        }
      }
      ctx.restore();

      // Scattered meadow daisies
      const daisies = [
        [0.12, 0.74], [0.24, 0.7], [0.38, 0.75], [0.64, 0.73], [0.78, 0.71], [0.9, 0.76],
      ];
      for (const [dx, dy] of daisies) {
        const px = W * dx;
        const py = H * dy;
        const dr = Math.max(4, H * 0.011);
        ctx.fillStyle = '#FAF6F0';
        ctx.beginPath();
        ctx.arc(px, py, dr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F7CA52';
        ctx.beginPath();
        ctx.arc(px, py, dr * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }

  ctx.restore();
}

// ─── POSE PROMPTS ─────────────────────────────────────────────────────────────

export const DUO_POSE_PROMPTS: string[] = [
  'Make a half-heart across the center seam',
  'High-five right on the middle line',
  'Whisper a secret toward your partner',
  'Back-to-back secret agent pose',
  'Cheers! Clink imaginary glasses at the seam',
  'Point dramatically at your partner',
  'Both make your biggest surprised gasp',
  'Twin peace signs + cheeky wink',
  'Lean your head gently toward the center',
  'Mirror each other’s funniest face',
  'Pinky promise across the distance',
  'Finger guns aimed across the frame',
  'Hold an imaginary polaroid together',
  'Look up like something fell from the sky',
  'Synchronized sleepy yawn + stretch',
  'Model stare — zero smiling allowed!',
  'Blow a kiss toward your partner’s side',
  'Victory fist pump together on 1!',
];

export const SOLO_POSE_PROMPTS: string[] = [
  'Classic warm smile — look straight at the lens',
  'Peace sign + playful wink',
  'Chin rest on both hands — soft studio vibe',
  'Candid laugh looking slightly off-camera',
  'Dramatic magazine cover gaze',
  'Double finger hearts for the camera',
  'Hand over mouth — surprised reaction',
  'Cool sunglasses tilt (real or imaginary)',
  'Silly tongue-out rockstar pose',
  'Cozy wave hello to future you',
  'Look over your shoulder like a film still',
  'Big celebratory cheer!',
];

export function pickPosePrompts(count: number, mode: 'solo' | 'duo'): string[] {
  if (count <= 0) return [];
  const source = mode === 'duo' ? DUO_POSE_PROMPTS : SOLO_POSE_PROMPTS;
  const pool = [...source];

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const result: string[] = [];
  for (let i = 0; i < count; i++) {
    result.push(pool[i % pool.length]);
  }
  return result;
}
