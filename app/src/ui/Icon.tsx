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
   insight and target are drawn to match its grid and weight. */

import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'wallet'
  | 'invest'
  | 'target'
  | 'insight'
  | 'settings'
  | 'eye'
  | 'eyeOff'
  | 'plus'
  | 'minus'
  | 'chevronRight'
  | 'chevronLeft'
  | 'check'
  | 'search'
  | 'close'
  | 'pencil'
  | 'arrowRight'
  | 'sun'
  | 'moon'
  | 'device'
  | 'bell'
  | 'globe'
  | 'lock'
  | 'hash'
  | 'user'
  | 'fingerprint'
  | 'info'
  | 'more'
  | 'dots'
  | 'invoice'
  | 'pause'
  | 'play'
  | 'flame'
  | 'chat'
  | 'shield'
  | 'trendDown';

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

      {name === 'insight' ? (
        <>
          <Path d="M12 3a6 6 0 0 0-3.5 10.9c.5.4.8 1 .8 1.6v.5h5.4v-.5c0-.6.3-1.2.8-1.6A6 6 0 0 0 12 3Z" {...common} />
          <Path d="M10 19h4" {...common} />
          <Path d="M10.7 21.5h2.6" {...common} />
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

      {name === 'flame' ? (
        <>
          <Path d="M12 3.5c2.6 3 4.2 5 4.2 7.6a4.2 4.2 0 0 1-8.4 0c0-1 .3-1.9.8-2.7.3 1.1 1 1.9 1.9 2.2-.4-2.6.4-5 1.5-7.1Z" {...common} />
        </>
      ) : null}

      {name === 'chat' ? (
        <>
          <Path d="M4.5 5.5h15v10.2h-8.1L7.2 19v-3.3H4.5z" {...common} />
          <Path d="M8.4 9.4h7.2" {...common} />
          <Path d="M8.4 12.2h4.6" {...common} />
        </>
      ) : null}

      {name === 'shield' ? (
        <>
          <Path d="M12 3.6 5 6.4v5.3c0 4.1 2.8 7.4 7 8.7 4.2-1.3 7-4.6 7-8.7V6.4z" {...common} />
          <Path d="m9.2 11.9 2 2 3.6-3.8" {...common} />
        </>
      ) : null}

      {name === 'trendDown' ? (
        <>
          <Path d="M4.5 6.5 10 12l3-3 6.5 6.5" {...common} />
          <Path d="M19.5 10.4v5.1h-5.1" {...common} />
        </>
      ) : null}

      {name === 'invoice' ? (
        <>
          <Path d="M6 3.5h8.5L18 7v13.5H6z" {...common} />
          <Path d="M14 3.5V7h4" {...common} />
          <Path d="M8.8 11h6.4" {...common} />
          <Path d="M8.8 14.5h6.4" {...common} />
        </>
      ) : null}

      {name === 'fingerprint' ? (
        <>
          <Path d="M12 4.5c-2.2 0-4.1.9-5.5 2.4" {...common} />
          <Path d="M18 8.2A7.4 7.4 0 0 0 12 4.5" {...common} />
          <Path d="M4.6 10.6a8 8 0 0 0-.4 2.4c0 1.4.2 2.7.7 3.9" {...common} />
          <Path d="M19.6 10.4c.3.8.4 1.7.4 2.6 0 1.4-.2 2.7-.7 3.9" {...common} />
          <Path d="M8.2 8.4A5.3 5.3 0 0 1 12 7c1.5 0 2.8.6 3.8 1.6" {...common} />
          <Path d="M7.1 12.9c0-1.4.5-2.6 1.4-3.5a4.8 4.8 0 0 1 3.5-1.3c2.6 0 4.7 2 4.7 4.6 0 1.1-.1 2.2-.4 3.2" {...common} />
          <Path d="M12 11.2c1.1 0 2 .9 2 2 0 1.6-.3 3.1-.8 4.5" {...common} />
          <Path d="M9.9 19.3c.3-.9.5-1.9.5-2.9v-3.2c0-.9.7-1.6 1.6-1.6" {...common} />
          <Path d="M9.2 11.2v5.2c0 1-.1 2-.4 2.9" {...common} />
        </>
      ) : null}

      {name === 'pause' ? (
        <>
          <Path d="M9.5 5.5v13" {...common} strokeWidth={strokeWidth + 0.6} />
          <Path d="M14.5 5.5v13" {...common} strokeWidth={strokeWidth + 0.6} />
        </>
      ) : null}

      {name === 'play' ? (
        <Path d="M8 5.6v12.8l10-6.4z" {...common} />
      ) : null}

      {/* Three tiles and a plus: the "more things live here" mark, drawn as the
          same 1.8px line glyph the rest of the set uses rather than a bitmap, so
          it carries the theme's colour and stays crisp at any size. */}
      {name === 'more' ? (
        <>
          <Rect x="3" y="3" width="7.5" height="7.5" rx="2.2" {...common} />
          <Rect x="3" y="13.5" width="7.5" height="7.5" rx="2.2" {...common} />
          <Rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2.2" {...common} />
          <Path d="M17.25 4v6" {...common} />
          <Path d="M14.25 7h6" {...common} />
        </>
      ) : null}

      {/* Three dots, stacked: the standard "more actions" mark. The tiles-and-plus
          `more` glyph says "more apps live here" and reads as a grid, which is
          why the menus use this one — a dot column is a menu and nothing else. */}
      {name === 'dots' ? (
        <>
          <Circle cx="12" cy="5.5" r="1.7" fill={color} stroke="none" />
          <Circle cx="12" cy="12" r="1.7" fill={color} stroke="none" />
          <Circle cx="12" cy="18.5" r="1.7" fill={color} stroke="none" />
        </>
      ) : null}

      {name === 'info' ? (
        <>
          <Circle cx="12" cy="12" r="9" {...common} />
          <Path d="M12 11v5" {...common} />
          <Path d="M12 7.6v.2" {...common} />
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

      {name === 'minus' ? <Path d="M5 12h14" {...common} strokeWidth={strokeWidth + 0.6} /> : null}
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

      {name === 'moon' ? (
        <Path d="M20.5 13.2A8.6 8.6 0 0 1 10.8 3.5a8.6 8.6 0 1 0 9.7 9.7z" {...common} />
      ) : null}
      {name === 'device' ? (
        <>
          <Rect x="2.5" y="4" width="19" height="13" rx="2" {...common} />
          <Path d="M8.5 20.5h7M12 17v3.5" {...common} />
        </>
      ) : null}
      {name === 'sun' ? (
        <>
          <Circle cx="12" cy="12" r="4.2" {...common} />
          <Path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4" {...common} />
        </>
      ) : null}

      {name === 'bell' ? (
        <>
          <Path d="M6 9a6 6 0 0 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13 6 9Z" {...common} />
          <Path d="M10 18a2 2 0 0 0 4 0" {...common} />
        </>
      ) : null}

      {name === 'globe' ? (
        <>
          <Circle cx="12" cy="12" r="8.5" {...common} />
          <Path d="M3.5 12h17" {...common} />
          <Path d="M12 3.5c2.4 2.3 3.7 5.3 3.7 8.5s-1.3 6.2-3.7 8.5c-2.4-2.3-3.7-5.3-3.7-8.5S9.6 5.8 12 3.5Z" {...common} />
        </>
      ) : null}

      {name === 'lock' ? (
        <>
          <Rect x="4.5" y="10.5" width="15" height="10" rx="2.5" {...common} />
          <Path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" {...common} />
          <Circle cx="12" cy="15.5" r="1.1" fill={color} stroke="none" />
        </>
      ) : null}

      {name === 'hash' ? (
        <>
          <Path d="M9.5 3.5 7.5 20.5M16.5 3.5l-2 17" {...common} />
          <Path d="M3.5 9h17M3 15h17" {...common} />
        </>
      ) : null}

      {name === 'user' ? (
        <>
          <Circle cx="12" cy="8.5" r="3.8" {...common} />
          <Path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" {...common} />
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
