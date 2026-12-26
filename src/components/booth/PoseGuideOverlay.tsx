'use client';

import { useMemo } from 'react';
import { getPoseGuideById, getPoseGuideMarkup } from '@/lib/faceProps';
import type { PoseGuideId } from '@/types/booth';

export interface PoseGuideOverlayProps {
  guideId: PoseGuideId;
  badgeSuffix?: string;
  badgeClassName?: string;
}

/**
 * Non-captured champagne-brass SVG alignment guide overlaid on the viewfinder.
 */
export function PoseGuideOverlay({
  guideId,
  badgeSuffix,
  badgeClassName = 'top-3.5 right-3.5 max-w-[52%]',
}: PoseGuideOverlayProps) {
  const def = useMemo(() => getPoseGuideById(guideId), [guideId]);
  const markup = useMemo(() => getPoseGuideMarkup(guideId), [guideId]);

  if (!markup) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <svg
        viewBox={markup.viewBox}
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full"
      >
        {markup.paths.map((p, idx) => (
          <path
            key={idx}
            d={p.d}
            fill="none"
            stroke="rgba(198, 155, 82, 0.72)"
            strokeWidth={p.strokeWidth ?? 1.2}
            strokeOpacity={p.opacity ?? 0.85}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={p.dashed ? '3 2.2' : undefined}
          />
        ))}
        {markup.circles.map((c, idx) => (
          <circle
            key={idx}
            cx={c.cx}
            cy={c.cy}
            r={c.r}
            fill={c.filled ? 'rgba(198, 155, 82, 0.72)' : 'none'}
            stroke={c.filled ? 'none' : 'rgba(198, 155, 82, 0.72)'}
            strokeWidth={1.1}
            strokeDasharray={c.dashed ? '2.5 2' : undefined}
            opacity={c.opacity ?? 0.85}
          />
        ))}
      </svg>

      <div
        className={`absolute truncate rounded-full bg-darkroom/88 px-3 py-1 font-mono text-[10px] tracking-[0.12em] text-brass uppercase ring-1 ring-brass/35 ${badgeClassName}`}
      >
        {badgeSuffix ? `${def.name}${badgeSuffix}` : def.name}
      </div>
    </div>
  );
}
