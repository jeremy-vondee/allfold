/* Allfold — icons.

   A small, self-contained set drawn on a 24-unit grid, so the app's chrome has
   one consistent line weight instead of whatever emoji the platform happens to
   render. The tab bar used emoji (👛 📈 🎯 📊 ⚙️), which is the one place it
   hurts most: emoji are full-colour and each is drawn by the platform, so they
   arrive at different weights, different optical sizes and different palettes,
   and they cannot take the accent colour when a tab is selected. Apple's own
   guidance is to use real symbols for tab bar icons, not pictures (HIG › Tab
   bars), and the same reasoning covers the eye, the chevrons and the plus.

   These are strokes on a shared grid with round caps and joins, so they scale
   cleanly and stay legible at the 22px the tab bar uses. Colour is passed in —
   never baked in — so an icon takes the active tab's accent or a text colour
   like any other foreground.

   Geometry follows Feather's 24px set where one exists (MIT); wallet, invest,
   report and target are drawn to match its grid and weight. */

import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'wallet'
  | 'invest'
  | 'target'
  | 'report'
  | 'settings'
  | 'eye'
  | 'eyeOff'
  | 'plus'
  | 'chevronRight'
  | 'chevronLeft'
  | 'check'
  | 'search'
  | 'close'
  | 'pencil'
  | 'arrowRight';

/** The stroke width every icon is drawn at, so no caller has to think about it.
    Thin enough to read as a line icon, thick enough not to shimmer at 18px. */
const STROKE = 1.8;

export function Icon({
  name,
  size = 22,
  color,
  strokeWidth = STROKE,
}: {
  name: IconName;
  size?: number;
  /** The stroke colour. Pass a palette token; never a literal. */
  color: string;
  strokeWidth?: number;
}) {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none' as const,
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'wallet' ? (
        <>
          <Rect x="3" y="7" width="18" height="12" rx="3" {...common} />
          <Path d="M3 10.5h13.5" {...common} />
          <Circle cx="17.5" cy="14" r="1.15" fill={color} stroke="none" />
        </>
      ) : null}

      {name === 'invest' ? (
        <>
          <Path d="M3.5 17.5 9 12l3.5 3.5L20.5 7" {...common} />
          <Path d="M15.5 7h5v5" {...common} />
        </>
      ) : null}

      {name === 'target' ? (
        <>
          <Circle cx="12" cy="12" r="8.5" {...common} />
          <Circle cx="12" cy="12" r="4.5" {...common} />
          <Circle cx="12" cy="12" r="1.1" fill={color} stroke="none" />
        </>
      ) : null}

      {name === 'report' ? (
        <>
          <Path d="M5 20v-7" {...common} strokeWidth={strokeWidth + 0.4} />
          <Path d="M12 20V5" {...common} strokeWidth={strokeWidth + 0.4} />
          <Path d="M19 20v-5" {...common} strokeWidth={strokeWidth + 0.4} />
        </>
      ) : null}

      {name === 'settings' ? (
        <>
          <Circle cx="12" cy="12" r="3" {...common} />
          <Path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            {...common}
          />
        </>
      ) : null}

      {name === 'eye' ? (
        <>
          <Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" {...common} />
          <Circle cx="12" cy="12" r="3" {...common} />
        </>
      ) : null}

      {name === 'eyeOff' ? (
        <>
          <Path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19" {...common} />
          <Path d="M6.61 6.61A18.45 18.45 0 0 0 2 12s3.5 7 10 7a10.07 10.07 0 0 0 5.06-1.3" {...common} />
          <Path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" {...common} />
          <Path d="M2 2l20 20" {...common} />
        </>
      ) : null}

      {name === 'plus' ? (
        <>
          <Path d="M12 5v14" {...common} strokeWidth={strokeWidth + 0.6} />
          <Path d="M5 12h14" {...common} strokeWidth={strokeWidth + 0.6} />
        </>
      ) : null}

      {name === 'chevronRight' ? <Path d="M9 18l6-6-6-6" {...common} /> : null}
      {name === 'chevronLeft' ? <Path d="M15 18l-6-6 6-6" {...common} /> : null}
      {name === 'check' ? <Path d="M20 6 9 17l-5-5" {...common} strokeWidth={strokeWidth + 0.4} /> : null}
      {name === 'arrowRight' ? (
        <>
          <Path d="M4 12h15" {...common} />
          <Path d="M13 6l6 6-6 6" {...common} />
        </>
      ) : null}

      {name === 'search' ? (
        <>
          <Circle cx="11" cy="11" r="7.5" {...common} />
          <Path d="M21 21l-4.35-4.35" {...common} />
        </>
      ) : null}

      {name === 'close' ? (
        <>
          <Path d="M6 6l12 12" {...common} strokeWidth={strokeWidth + 0.4} />
          <Path d="M18 6 6 18" {...common} strokeWidth={strokeWidth + 0.4} />
        </>
      ) : null}

      {name === 'pencil' ? (
        <>
          <Path d="M4 20h4L19.5 8.5a2.121 2.121 0 0 0-3-3L5 17v3Z" {...common} />
          <Path d="M14.5 6.5l3 3" {...common} />
        </>
      ) : null}
    </Svg>
  );
}
