// M1 drawn icon family: 24x24, 2px strokes, round caps/joins, single tint via currentColor,
// a little hand-made wobble. Readable without color or a label; no emoji, no external assets.
// An icon is structural furniture, not decoration: use it for a control or a state, and
// keep expressive writing in the copy.
import type { ReactNode } from 'react';

export type IconName =
  | 'back' | 'close' | 'undo' | 'redo' | 'check' | 'warn' | 'trash' | 'pin' | 'search' | 'rotate'
  | 'plus' | 'minus' | 'chevron-down' | 'chevron-right' | 'chevron-left' | 'details' | 'roof'
  | 'eye' | 'eye-off' | 'help' | 'settings' | 'coffee' | 'coin' | 'cargo' | 'lock' | 'target'
  | 'workshop' | 'town' | 'journal' | 'memories' | 'legacy' | 'power' | 'heat' | 'fuel' | 'speed'
  | 'comfort' | 'weight' | 'hull' | 'firepower' | 'clock' | 'sun' | 'moon' | 'wind' | 'play'
  | 'pause' | 'board' | 'horn' | 'strike' | 'forage' | 'wander' | 'compass' | 'drive' | 'repair'
  | 'shop' | 'flag' | 'sparkle' | 'arrow-right' | 'arrow-left' | 'blueprint' | 'crates' | 'layers' | 'grid';

const ICONS: Record<IconName, ReactNode> = {
  back: <><path d="M9 5 4 10l5 5" /><path d="M4 10h9a6 6 0 0 1 6 6v2" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  undo: <><path d="M8 6 4 10l4 4" /><path d="M4 10h9a6 6 0 0 1 6 6v1" /></>,
  redo: <><path d="M16 6l4 4-4 4" /><path d="M20 10h-9a6 6 0 0 0-6 6v1" /></>,
  check: <path d="M4.5 12.5l5 5L19.5 6.5" />,
  warn: <><path d="M12 4 2.8 19.5h18.4L12 4Z" /><path d="M12 9.5v4.8" /><circle cx="12" cy="17" r="0.8" fill="currentColor" /></>,
  trash: <><path d="M5 7h14" /><path d="M9 7V4.5h6V7" /><path d="M6.5 7l1 12.5h9L17.5 7" /><path d="M10 10.5v6M14 10.5v6" /></>,
  pin: <><path d="M9 3.5h6l-1 6 3.2 2.8v1.7H6.8v-1.7L10 9.5l-1-6Z" /><path d="M12 14v6" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="M15.2 15.2 20.5 20.5" /></>,
  rotate: <><path d="M20 12a8 8 0 1 1-2.4-5.7" /><path d="M20 4.5v5h-5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  'chevron-down': <path d="M5.5 9 12 15.5 18.5 9" />,
  'chevron-right': <path d="M9 5.5 15.5 12 9 18.5" />,
  'chevron-left': <path d="M15 5.5 8.5 12 15 18.5" />,
  details: <><path d="M8 6.5h11M8 12h11M8 17.5h11" /><circle cx="4.5" cy="6.5" r="1.1" fill="currentColor" /><circle cx="4.5" cy="12" r="1.1" fill="currentColor" /><circle cx="4.5" cy="17.5" r="1.1" fill="currentColor" /></>,
  roof: <><path d="M3.5 12 12 4.5l8.5 7.5" /><path d="M6 10.5v8.5h12v-8.5" /><path d="M10 19v-5h4v5" /></>,
  eye: <><path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></>,
  'eye-off': <><path d="M4 4l16 16" /><path d="M9.6 6.4c.8-.4 1.6-.6 2.4-.6 6 0 9.5 6.2 9.5 6.2a16 16 0 0 1-2.6 3.4" /><path d="M6.4 7.6A16 16 0 0 0 2.4 12S5.9 18.2 12 18.2c1.2 0 2.4-.2 3.4-.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
  help: <><circle cx="12" cy="12" r="8.5" /><path d="M9.5 9.3a2.6 2.6 0 1 1 3.6 2.4c-.7.4-1.1.9-1.1 1.8" /><circle cx="12" cy="16.8" r="0.8" fill="currentColor" /></>,
  settings: <><circle cx="12" cy="12" r="3.1" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" /></>,
  coffee: <><path d="M4.5 8.5h11v6.2a4 4 0 0 1-4 4h-3a4 4 0 0 1-4-4V8.5Z" /><path d="M15.5 10h1.7a2.4 2.4 0 0 1 0 4.8h-1.7" /><path d="M7.5 5.5c0-1 .8-1 .8-2M11 5.5c0-1 .8-1 .8-2" /></>,
  coin: <><circle cx="12" cy="12" r="8.4" /><circle cx="12" cy="12" r="5.4" /><path d="M12 8.8v6.4M9.8 10.4h4.4M9.8 13.6h4.4" /></>,
  cargo: <><path d="M4 7.5 12 4l8 3.5v9L12 20l-8-3.5v-9Z" /><path d="M4 7.5 12 11l8-3.5M12 11v9M7.5 5.8l8 3.6" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="9.5" rx="2.2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /><circle cx="12" cy="15" r="1.3" fill="currentColor" /></>,
  target: <><circle cx="12" cy="12" r="8.4" /><circle cx="12" cy="12" r="4.8" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /></>,
  workshop: <><path d="M14.2 4.4 19.6 9.8l-2.1 2.1-5.4-5.4 2.1-2.1Z" /><path d="M13.4 10.6 5 19l-1.6-1.6 8.4-8.4" /></>,
  town: <><path d="M3.5 20V11l4-3.2 4 3.2v9" /><path d="M11.5 20V8l4.5-3.5L20.5 8v12" /><path d="M1.8 20h20.4" /><path d="M6.2 14h2.6M6.2 16.8h2.6M14.4 11.5h3M14.4 14.5h3M14.4 17.5h3" /></>,
  journal: <><path d="M5 4.5h11.5a2.5 2.5 0 0 1 2.5 2.5v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z" /><path d="M5 17a2.5 2.5 0 0 1 2.5-2.5H19" /><path d="M8.5 8h7M8.5 11h5" /></>,
  memories: <><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M3.8 15.8 8.5 11l3.3 3.2 2.5-2.3 5.5 4.9" /><circle cx="8.2" cy="9.3" r="1.4" /><path d="M15 4.5V2.8M18.5 6.1l1.2-1.3" /></>,
  legacy: <><path d="M12 21v-6" /><path d="M12 15c-3.8 0-6.5-2.3-6.5-5.2C5.5 6.8 8.5 4 12 4s6.5 2.8 6.5 5.8C18.5 12.7 15.8 15 12 15Z" /><path d="M9 18.5h6" /></>,
  power: <path d="M13.2 2.8 5 13.4h5.2L10 21.2 19 10.3h-5.4l-.4-7.5Z" />,
  heat: <><path d="M12 21c-3.8 0-6.4-2.4-6.4-5.7 0-2.6 1.6-4.2 3.1-5.6.9-.8 1.7-1.8 1.9-3.2 2.6 1.2 3.9 3.5 3.9 5.2.9-.4 1.5-1 2-1.9 1.2 1.5 1.9 3.4 1.9 5.4C18.4 18.5 15.8 21 12 21Z" /><path d="M12 18.4c-1.6 0-2.6-1.1-2.6-2.5 0-1.1.7-1.8 1.5-2.4.5-.4.9-.8 1.1-1.4.9.7 1.4 1.6 1.4 2.6 0 .6.8.7 1 .1.1 1.2-.7 3.6-2.4 3.6Z" /></>,
  fuel: <><path d="M12 3.5c2.8 4 5.8 7 5.8 10.4a5.8 5.8 0 0 1-11.6 0C6.2 10.5 9.2 7.5 12 3.5Z" /><path d="M9.4 13.6c0 1.7 1.1 2.8 2.6 2.8" /></>,
  speed: <><path d="M3 7.5h10.5M3 12h14.5M3 16.5h8" /><path d="M17.5 5.5 21 9l-3.5 3.5" /></>,
  comfort: <><path d="M5.5 11V8.8A2.8 2.8 0 0 1 8.3 6h7.4a2.8 2.8 0 0 1 2.8 2.8V11" /><path d="M4.8 11.3a1.6 1.6 0 0 1 1.6 1.6v2.3h11.2v-2.3a1.6 1.6 0 0 1 3.2 0v4.1H1.6v-4.1a1.6 1.6 0 0 1 3.2 0Z" /><path d="M5.2 18.5v2M18.8 18.5v2" /></>,
  weight: <><circle cx="12" cy="4.2" r="2.4" /><path d="M6.4 7.2h11.2l3.2 11.4H3.2L6.4 7.2Z" /><path d="M9.4 11.2h5.2" /></>,
  hull: <><path d="M12 3 5 5.8v5.4c0 4.3 2.8 7.6 7 9.8 4.2-2.2 7-5.5 7-9.8V5.8L12 3Z" /><path d="M9.2 11.8 11.2 14l3.8-4.2" /></>,
  firepower: <path d="M12 2.8 14 8l5.4-1.6-2.6 5 3.8 4-5.4 1.1L14 21l-2-4.8L7 18l1.8-5.2L4.4 9 10 8.2 12 2.8Z" />,
  clock: <><circle cx="12" cy="12" r="8.6" /><path d="M12 6.8V12l3.6 2.2" /></>,
  sun: <><circle cx="12" cy="12" r="4.2" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.4 5.4l1.7 1.7M16.9 16.9l1.7 1.7M18.6 5.4l-1.7 1.7M7.1 16.9l-1.7 1.7" /></>,
  moon: <path d="M19.6 14.6A8.6 8.6 0 0 1 9.4 4.4a8.6 8.6 0 1 0 10.2 10.2Z" />,
  wind: <><path d="M3 8.5h10.5a2.6 2.6 0 1 0-2.6-2.6" /><path d="M3 12.5h14.2a2.8 2.8 0 1 1-2.8 2.8" /><path d="M3 16.5h6.5" /></>,
  play: <path d="M7 4.8v14.4L19 12 7 4.8Z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  board: <><path d="M13.5 4.5V3.2h6v17.6h-6v-1.3" /><path d="M3.5 12h11" /><path d="M10.5 8l4 4-4 4" /><circle cx="16" cy="12" r="0.7" fill="currentColor" /></>,
  horn: <><path d="M4 10v4h3l8 4V6L7 10H4Z" /><path d="M18 8.5c1.6 1.8 1.6 5.2 0 7" /><path d="M15 9.5v5" /><path d="M7.4 15.2 8.6 19" /></>,
  strike: <><path d="M12 3.2v4M12 16.8v4M3.2 12h4M16.8 12h4M5.8 5.8l2.8 2.8M15.4 15.4l2.8 2.8M18.2 5.8l-2.8 2.8M8.6 15.4l-2.8 2.8" /><circle cx="12" cy="12" r="3" /></>,
  forage: <><path d="M5 19c-.6-5.2 2.4-10.4 8-13 2.8-1.3 5.2-1.2 6.5-1-.3 1.4-.5 4-1.8 6.8-2.6 5.6-7.8 8.2-12.7 7.2Z" /><path d="M5.4 18.6C8 14.8 11.8 11.6 16 9.4" /></>,
  wander: <><path d="M8.2 4.6c1.6 0 2.8 1.4 2.8 3.1 0 1.2-.6 2.2-.6 3.2 0 .7-.6 1.1-1.4 1.1-1.2 0-1.9-.8-2-2-.1-1.4-.6-2.2-.6-3.3 0-1.4.6-2.1 1.8-2.1Z" /><path d="M7.6 13.8c1.3 0 2.2.7 2.2 1.8 0 1-.8 1.7-2.1 1.7s-2.1-.6-2.1-1.6c0-.9.7-1.9 2-1.9Z" /><path d="M15.8 7.4c1.6 0 2.8 1.4 2.8 3.1 0 1.2-.6 2.2-.6 3.2 0 .7-.6 1.1-1.4 1.1-1.2 0-1.9-.8-2-2-.1-1.4-.6-2.2-.6-3.3 0-1.4.6-2.1 1.8-2.1Z" /><path d="M15.2 16.6c1.3 0 2.2.7 2.2 1.8 0 1-.8 1.7-2.1 1.7s-2.1-.6-2.1-1.6c0-.9.7-1.9 2-1.9Z" /></>,
  compass: <><circle cx="12" cy="12" r="8.6" /><path d="M15.8 8.2 13.8 13.8 8.2 15.8l2-5.6 5.6-2Z" /></>,
  drive: <><circle cx="12" cy="12" r="8.6" /><circle cx="12" cy="12" r="2.2" /><path d="M3.8 10.2 9.8 11.6M20.2 10.2l-6 1.4M12 14.2v6.4" /></>,
  repair: <path d="M14.8 6.6a4.2 4.2 0 0 0-5.4 5.4L4 17.4l2.6 2.6 5.4-5.4a4.2 4.2 0 0 0 5.4-5.4l-2.7 2.7-2.2-.4-.4-2.2 2.7-2.7Z" />,
  shop: <><path d="M4 9.5h16l-1.6 8.2a2 2 0 0 1-2 1.6H7.6a2 2 0 0 1-2-1.6L4 9.5Z" /><path d="M8.5 9.5 7 4.5M15.5 9.5 17 4.5M9.5 13v3M14.5 13v3" /></>,
  flag: <><path d="M6 21V4" /><path d="M6 4.6c3.6-1.4 6.4 1.8 10 .6v8c-3.6 1.2-6.4-2-10-.6" /><circle cx="6" cy="3.4" r="1" fill="currentColor" /></>,
  sparkle: <><path d="M11 3 12.7 8.3 18 10l-5.3 1.7L11 17l-1.7-5.3L4 10l5.3-1.7L11 3Z" /><path d="M18.6 15.2 19.4 17.6 21.8 18.4 19.4 19.2 18.6 21.6 17.8 19.2 15.4 18.4 17.8 17.6 18.6 15.2Z" /></>,
  'arrow-right': <path d="M4 12h16M14 6l6 6-6 6" />,
  'arrow-left': <path d="M20 12H4M10 6l-6 6 6 6" />,
  blueprint: <><path d="M6 3.5h9.5L19 7v13.5H6V3.5Z" /><path d="M15.5 3.5V7H19" /><path d="M9 11h7M9 14.5h7M9 18h4" /></>,
  crates: <><rect x="3.5" y="9" width="8" height="8" rx="1.2" /><rect x="12.5" y="9" width="8" height="8" rx="1.2" /><rect x="8" y="3" width="8" height="5.2" rx="1.2" /><path d="M3.8 12.5h7.4M12.8 12.5h7.4M8.3 5.6h7.4" /></>,
  layers: <><path d="M12 3.5 3.5 8 12 12.5 20.5 8 12 3.5Z" /><path d="M3.5 12 12 16.5 20.5 12" /><path d="M3.5 16 12 20.5 20.5 16" /></>,
  grid: <><rect x="4" y="4" width="16" height="16" rx="1.8" /><path d="M9.4 4v16M14.6 4v16M4 9.4h16M4 14.6h16" /></>,
};

export interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  /** Accessible name and native tooltip (`<title>`); omit for a decorative icon (aria-hidden). */
  title?: string;
  /** Native tooltip when it should say more than the accessible name (defaults to `title`). */
  tooltip?: string;
  strokeWidth?: number;
}

/** One drawn icon. Inherits `currentColor`, so it takes the surface's tint. When `title`
 *  is supplied it is both the accessible name and a native SVG `<title>` tooltip (or
 *  `tooltip` overrides the tooltip text); without either the icon is decorative
 *  (aria-hidden) and gets no tooltip. */
export function Icon({ name, size = 16, className, title, tooltip, strokeWidth = 2 }: IconProps) {
  const tip = tooltip ?? title;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      data-icon={name}
      aria-hidden={title || tooltip ? undefined : true}
      role={title || tooltip ? 'img' : undefined}
      aria-label={title ?? tooltip}
      focusable="false"
    >
      {tip ? <title>{tip}</title> : null}
      {ICONS[name]}
    </svg>
  );
}

export const ICON_NAMES = Object.keys(ICONS) as IconName[];
