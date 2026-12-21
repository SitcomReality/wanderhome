// Drawn resource glyphs for M1 cost chips, cargo rows and project progress. Same 24x24 /
// 2px-stroke family as icons.tsx; strokes are currentColor so they read on paper and ink,
// with the resource's own colour as a subtle fill tint (never the only cue).
import type { CSSProperties, ReactNode } from 'react';
import { RES_INFO } from '../../content/index';
import { Icon } from './icons';

/** Subtle resource-colour tint for the silhouette; overridden per icon via --res-tint. */
const TINT: CSSProperties = { fill: 'var(--res-tint)', fillOpacity: 0.32 };

const GLYPHS: Record<string, ReactNode> = {
  wood: (
    <>
      <rect x="3.2" y="7.2" width="12.6" height="4.6" rx="2.3" style={TINT} />
      <circle cx="15.8" cy="9.5" r="2.3" style={TINT} />
      <path d="M3.2 9.5h12.6M14 8.2l3 2.6M7 8.2l2.4 2.6" />
      <rect x="7.2" y="13.2" width="11.8" height="4.3" rx="2.15" style={TINT} />
      <circle cx="19" cy="15.35" r="2.15" style={TINT} />
      <path d="M7.2 15.35h11.8" />
    </>
  ),
  stone: (
    <>
      <path d="M4 17.5 6.2 9.2 12.6 5l5.8 4.4 1.6 7.6-4.6 2.5H8.4L4 17.5Z" style={TINT} />
      <path d="M9.2 9.8 12.2 13l4.2-2.6M12.2 13v5.2M6.2 9.2l3 4.1" />
    </>
  ),
  fiber: (
    <>
      <path d="M12 21V6.2" />
      <path d="M12 10.4c-2.8 0-4.3-1.8-4.3-4.4 2.8 0 4.3 1.7 4.3 4.4ZM12 10.4c2.8 0 4.3-1.8 4.3-4.4-2.8 0-4.3 1.7-4.3 4.4Z" style={TINT} />
      <path d="M12 15.4c-2.8 0-4.3-1.8-4.3-4.4 2.8 0 4.3 1.7 4.3 4.4ZM12 15.4c2.8 0 4.3-1.8 4.3-4.4-2.8 0-4.3 1.7-4.3 4.4Z" style={TINT} />
      <path d="M12 20.5c-2.2 0-3.5-1.4-3.5-3.5 2.2 0 3.5 1.3 3.5 3.5Z" style={TINT} />
    </>
  ),
  sand: (
    <>
      <path d="M2.8 18.2c3-4.2 6.2-5.2 9.2-2.4 2.4-2.6 5.2-3 9.2.6" style={TINT} />
      <path d="M2.8 20.6h18.4" />
      <path d="M5.2 10.4h.1M8.6 6.8h.1M12.6 9.2h.1M16.4 5.4h.1M19.2 9.6h.1" />
    </>
  ),
  salt: (
    <>
      <path d="M8 9.6h8l1.5 9.2a1.6 1.6 0 0 1-1.6 1.8H8.1a1.6 1.6 0 0 1-1.6-1.8L8 9.6Z" style={TINT} />
      <path d="M9 9.6V6.2A2.7 2.7 0 0 1 11.7 3.5h.6A2.7 2.7 0 0 1 15 6.2v3.4" />
      <path d="M10.2 5.4h.1M12 5.4h.1M13.8 5.4h.1" />
    </>
  ),
  iron: (
    <>
      <path d="M5 19 15.6 8.4" />
      <path d="M9.2 5.2c3.7-1.4 7.8.2 10.4 3.3-3.2.3-6 1.5-8.3 3.6" />
      <path d="M11.4 11.4 6.4 6.4" />
      <path d="M4 19.6 5.2 15l3.4-.8 2.4 2.6-1 2.8H4Z" style={TINT} />
    </>
  ),
  copper: (
    <>
      <path d="M4 14.2 7.2 8.2h9.6L20 14.2l-2.2 4.4H6.2L4 14.2Z" style={TINT} />
      <path d="M7.6 12h8.8M6.2 16.2h11.6" />
      <circle cx="12" cy="14.2" r="1.5" />
    </>
  ),
  resin: (
    <>
      <path d="M9 3.5h6v3l2.5 3.2v7.6a2.6 2.6 0 0 1-2.6 2.6H9.1a2.6 2.6 0 0 1-2.6-2.6v-7.6L9 6.5v-3Z" style={TINT} />
      <path d="M9 3.5h6M8.5 12.4h7" />
      <circle cx="11" cy="15.4" r="1" fill="currentColor" />
      <circle cx="14" cy="16.6" r=".7" fill="currentColor" />
    </>
  ),
  fuel: (
    <>
      <rect x="6" y="4" width="12" height="16" rx="2.2" style={TINT} />
      <path d="M6 8.8h12M6 15.2h12" />
      <circle cx="12" cy="12" r="1.8" />
      <path d="M12 6.4v1.4M12 16.2v1.4" />
    </>
  ),
  scrap: (
    <>
      <path d="M6.2 18.2 15.6 8.8" />
      <path d="M14.2 6.6 17.8 10.2" />
      <path d="M6.2 18.2 3.6 18.8 4.2 16.2" />
      <path d="M16.4 4.6a2.6 2.6 0 1 1 2.6 4.4 2.6 2.6 0 0 1-2.6-4.4Z" style={TINT} />
    </>
  ),
  ice: (
    <>
      <path d="M12 3 6.2 9l1.9 8 3.9 3 3.9-3 1.9-8L12 3Z" style={TINT} />
      <path d="M12 3v17M6.2 9l5.8 3 5.8-3M8.1 17l3.9-5 3.9 5" />
      <path d="M4.4 5.4 6 7M19.6 5.4 18 7" />
    </>
  ),
  bone: (
    <>
      <path d="M7 17 17 7" />
      <circle cx="5.6" cy="16.4" r="2" style={TINT} />
      <circle cx="7.6" cy="18.4" r="2" style={TINT} />
      <circle cx="16.4" cy="5.6" r="2" style={TINT} />
      <circle cx="18.4" cy="7.6" r="2" style={TINT} />
    </>
  ),
  spores: (
    <>
      <path d="M4.5 12.6C5 8 8 5 12 5s7 3 7.5 7.6H4.5Z" style={TINT} />
      <path d="M9.4 12.6v5.1a2.3 2.3 0 0 0 2.3 2.3h.6a2.3 2.3 0 0 0 2.3-2.3v-5.1" />
      <circle cx="9.2" cy="9.6" r="1" fill="currentColor" />
      <circle cx="14.6" cy="10" r=".8" fill="currentColor" />
      <circle cx="12.2" cy="7.8" r=".6" fill="currentColor" />
    </>
  ),
  honey: (
    <>
      <path d="M7 8.6h10l1 9.1a2.4 2.4 0 0 1-2.4 2.7H8.4A2.4 2.4 0 0 1 6 17.7l1-9.1Z" style={TINT} />
      <path d="M6.5 8.6c0-2 1.4-3 3-3h5c1.6 0 3 1 3 3" />
      <path d="M8 13.2c1.2-1 2.6-1 3.8 0s2.6 1 4.2.2" />
      <path d="M12 5.6V3.2" />
    </>
  ),
  sulfur: (
    <>
      <path d="M3.5 19.5 8.4 11h7.2l4.9 8.5h-17Z" style={TINT} />
      <path d="M8.4 11 12 6.2 15.6 11" />
      <path d="M10 6.5c.8-1.8.6-3 0-4M14 6.5c.8-1.8.6-3 0-4M12 5.5c.3-1.4 1-2.3 2-3" />
      <circle cx="12" cy="15.2" r="1.4" fill="currentColor" />
    </>
  ),
  pearl: (
    <>
      <path d="M3.5 17.4c0-4.2 3.8-7.4 8.5-7.4s8.5 3.2 8.5 7.4c-2.8 1.6-5.6 2.3-8.5 2.3s-5.7-.7-8.5-2.3Z" style={TINT} />
      <path d="M12 10v9.7M7 12.4c1.3 1.4 2.7 2.2 5 2.4M17 12.4c-1.3 1.4-2.7 2.2-5 2.4" />
      <circle cx="12" cy="6.2" r="2.8" style={TINT} />
    </>
  ),
  amber: (
    <>
      <path d="M7 4.2h10l4 5.8-9 10.2L3 10l4-5.8Z" style={TINT} />
      <path d="M3 10h18M7 4.2l5 15.9 5-15.9" />
    </>
  ),
  crystal: (
    <>
      <path d="M9.4 20.5 5.8 9.5 9.4 3l4 6.5-1 11H9.4Z" style={TINT} />
      <path d="M14.6 20.5 13 10l3-5.5 4 5.5-2.5 10.5h-2.9Z" style={TINT} />
      <path d="M9.4 3v17.5M14.6 4.5V20.5M9.4 9.5l4 0" />
    </>
  ),
  coral: (
    <>
      <path d="M12 21v-8" />
      <path d="M12 13c-3.2 0-5.2-1.6-5.6-4.6M12 13c3.2 0 5.2-1.6 5.6-4.6" />
      <path d="M6 8.4 4.4 5.6M6.4 8.2 7 4.6M18 8.4l1.6-2.8M17.6 8.2 17 4.6" />
      <circle cx="12" cy="12.6" r="1.7" style={TINT} />
    </>
  ),
  obsidian: (
    <>
      <path d="M12 3.4 5 7v10l7 3.6 7-3.6V7l-7-3.6Z" style={{ ...TINT, fillOpacity: 0.55 }} />
      <path d="M5 7l7 3.5L19 7M12 10.5v10" />
      <path d="M8.2 16.4 10.6 14" />
    </>
  ),
  silk: (
    <>
      <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" />
      <circle cx="12" cy="12" r="5.4" />
      <circle cx="12" cy="12" r="2.2" />
    </>
  ),
  starmetal: (
    <>
      <path d="M12 2.8 14.2 8.4 20 9.3l-4.3 4 1.4 5.8L12 16.2 6.9 19.1 8.3 13.3 4 9.3l5.8-.9L12 2.8Z" style={TINT} />
      <path d="M4 20.5 7.4 17M19.6 4.4 17 7" />
    </>
  ),
  metal: (
    <>
      <path d="M6 4.5h12l2 4.5-2 10.5H6L4 9l2-4.5Z" style={TINT} />
      <path d="M4 9h16" />
      <circle cx="12" cy="12.5" r="2.6" />
      <path d="M9.5 18.6h5" />
    </>
  ),
  glass: (
    <>
      <rect x="4.5" y="4.5" width="15" height="15" rx="1.6" style={{ ...TINT, fillOpacity: 0.22 }} />
      <path d="M12 4.5v15M4.5 12h15" />
      <path d="M7 7.4 9.4 5.2M7.4 12.4l3-3" />
    </>
  ),
  rope: (
    <>
      <circle cx="12" cy="12" r="7.2" style={TINT} />
      <circle cx="12" cy="12" r="3.8" />
      <path d="M12 4.8c2 1.6 2 3.4 0 5M19.2 12c-1.6 2-3.4 2-5 0M12 19.2c-2-1.6-2-3.4 0-5M4.8 12c1.6-2 3.4-2 5 0" />
    </>
  ),
  gears: (
    <>
      <circle cx="12" cy="12" r="7.4" style={TINT} />
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2" />
    </>
  ),
};

export interface ResourceIconProps {
  id: string;
  size?: number;
  className?: string;
  /** Native tooltip (`<title>`); defaults to the resource name. The accessible name stays
   *  the resource name so a longer "have / need" tooltip does not replace it. */
  title?: string;
}

/** A drawn glyph for one resource id, tinted with the resource colour but readable as strokes.
 *  Every glyph carries a native SVG `<title>` tooltip (the explicit `title`, else the resource
 *  name) and keeps the resource name as its accessible name. */
export function ResourceIcon({ id, size = 16, className, title }: ResourceIconProps) {
  const def = RES_INFO[id];
  const glyph = GLYPHS[id];
  const name = def?.name ?? id;
  const tooltip = title ?? name;
  if (!glyph) {
    return <Icon name="cargo" size={size} className={className} title={tooltip} />;
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      data-resource={id}
      style={{ '--res-tint': def?.color ?? 'currentColor' } as CSSProperties}
      role="img"
      aria-label={name}
      focusable="false"
    >
      <title>{tooltip}</title>
      {glyph}
    </svg>
  );
}

/** The amber coin mark, drawn in the same family as the resource glyphs. It always carries a
 *  native `<title>` tooltip (default "Coins"; callers can pass a richer have/need or price)
 *  while keeping "Coins" as its accessible name. */
export function CoinIcon({ size = 16, className, title }: { size?: number; className?: string; title?: string }) {
  return <Icon name="coin" size={size} className={className} title="Coins" tooltip={title ?? 'Coins'} />;
}

/** Every resource id has a drawn glyph; exported for audits/tests. */
export const RESOURCE_ICON_IDS = Object.keys(GLYPHS);
