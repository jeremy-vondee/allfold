/* Allfold — shared UI.

   Ported from the prototype's styles.css and ui.js. The prototype's class names
   map onto these components one to one, so a screen reads the same way in both:
   .card -> Card, .row -> Row, .chip -> Chip, .card.hero -> Hero.

   Two behaviours the prototype has that are easy to lose in a port:

   - hide figures: the eye in the app bar blurs each amount on the screen, for
     when someone is looking over your shoulder. Only the amounts, not the labels
     or the bar itself — see Figure below for why.
   - the hero is a flat brand-blue panel, not a plain card, and its green/red are
     lifted for a coloured background. */

import React, { useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { HERO_INK, HERO_NEG, HERO_POS, font, metric, tabular, type } from './theme';
import { useTheme } from './ThemeProvider';
import { useReducedMotion } from './a11y';
import { RailDot } from './Rail';
import { useEasedFraction } from './motion';
import { useApp } from '../state/AppState';
import { currencyInfo } from '../data/currencies';
import { plural, sentenceCase } from '../logic/text';
import { Text } from './Text';
import { Icon, type IconName } from './Icon';

/* ---------------- primitives ---------------- */

export function Card({
  children,
  style,
  onPress,
  tappable,
}: {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  onPress?: () => void;
  tappable?: boolean;
}) {
  const { palette: p } = useTheme();
  const reduceMotion = useReducedMotion();
  const base: ViewStyle = {
    backgroundColor: p.surface2,
    borderColor: p.border,
    borderWidth: 1,
    borderRadius: metric.radius,
    padding: metric.pad,
    marginBottom: 16,
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      // A 1.5% scale on its own is almost invisible, so the press also lifts the
      // surface one step. That reads as a press even on a large card where the
      // scale is imperceptible. The scale is dropped when the user has asked for
      // reduced motion; the colour change is not motion and stays.
      style={({ pressed }) => [
        base,
        style,
        pressed && tappable !== false
          ? { backgroundColor: p.surfacePress, ...(reduceMotion ? null : { transform: [{ scale: 0.99 }] }) }
          : null,
      ]}
    >
      {children}
    </Pressable>
  );
}

/** The hero panel: one flat brand blue with the primary total on it. */
export function Hero({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { palette: p } = useTheme();
  return <View style={[s.hero, { backgroundColor: p.hero }, style]}>{children}</View>;
}

/** A figure on the hero panel. Its colours are the hero's own, because the
    theme's green and red are chosen for a light ground, not this blue. */
export function HeroAmount({
  text,
  size = type.hero,
  tone,
}: {
  text: string;
  size?: number;
  /** The figure's meaning, not the typography scale: a gain or a loss. */
  tone?: 'pos' | 'neg';
}) {
  const color = tone === 'pos' ? HERO_POS : tone === 'neg' ? HERO_NEG : HERO_INK;
  // A hero amount is always a figure, so it hides itself rather than making
  // every caller remember to.
  return <Figure text={text} style={[s.heroBig, { fontSize: size, color }]} />;
}

export function HeroLabel({ children, small }: { children: React.ReactNode; small?: boolean }) {
  /* The label is often an all-capitals i18n string; sentence case is applied per
     text child so an emoji or a nested node passes through untouched. */
  const parts = React.Children.toArray(children).map((c) =>
    typeof c === 'string' ? sentenceCase(c) : c,
  );
  return <Text style={[s.heroLabel, small ? s.heroLabelSmall : null]}>{parts}</Text>;
}

/** The row of figures under a hero total. */
export function HeroRow({ cells }: { cells: [string, string, 'pos' | 'neg' | undefined][] }) {
  return (
    <View style={s.heroRow}>
      {cells.map(([label, value, tone], i) => (
        <View key={i} style={s.heroCell}>
          <Text style={s.heroCellLabel}>{sentenceCase(label)}</Text>
          <HeroAmount text={value} size={type.body} tone={tone} />
        </View>
      ))}
    </View>
  );
}

/** A list row: avatar, title, subtitle, amount, optional chevron. */
export function Row({
  avatar,
  title,
  subtitle,
  subtitleNode,
  amount,
  amountSub,
  onPress,
  right,
  last,
  titlePill,
  accessibilityLabel,
  rail,
}: {
  avatar?: React.ReactNode;
  title: string;
  subtitle?: string;
  /** A sub-line that carries a figure has to be a node, so the figure can be a
      `Figure` and hide with the rest — a string subtitle cannot hold one. */
  subtitleNode?: React.ReactNode;
  amount?: React.ReactNode;
  amountSub?: React.ReactNode;
  onPress?: () => void;
  right?: React.ReactNode;
  last?: boolean;
  titlePill?: React.ReactNode;
  /** A tappable row has no text a screen reader can read off the Pressable —
      the label and subtitle are separate nodes. Pass the title (and anything
      the subtitle adds) so the row announces what it does. */
  accessibilityLabel?: string;
  /** Draw this row as a stop on a rail: the dot's colour, the line's colour, and
      whether it is the last stop. The list itself provides the left inset with
      `Rail` — the geometry lives in one place so two lists cannot drift. */
  rail?: { color: string; line: string; last: boolean; icon?: string };
}) {
  const { palette: p } = useTheme();
  const body = (
    <>
      {rail ? (
        <RailDot
          last={rail.last}
          line={rail.line}
          icon={rail.icon}
          iconColor={rail.color}
          fill={p.surface}
          style={rail.icon ? { borderColor: rail.color } : { backgroundColor: rail.color, borderColor: rail.color }}
          centre={25}
        />
      ) : null}
      {avatar}
      <View style={s.rowMeta}>
        <View style={s.rowTitleLine}>
          <Text style={[s.rowTitle, { color: p.text }]} numberOfLines={1}>
            {title}
          </Text>
          {titlePill}
        </View>
        {subtitleNode ? (
          <Text style={[s.rowSub, { color: p.text2 }]} numberOfLines={1}>
            {subtitleNode}
          </Text>
        ) : subtitle ? (
          <Text style={[s.rowSub, { color: p.text2 }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {amount !== undefined ? (
        <View style={s.rowAmt}>
          {/* The amount hides itself: AmountText and Figure both wrap their own
              text in the blur. Wrapping again here doubled the blur layer and
              made the row's figure darker than a hero's. */}
          {amount}
          {amountSub ? <MaybeHidden>{amountSub}</MaybeHidden> : null}
        </View>
      ) : null}
      {right}
    </>
  );

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? (accessibilityLabel ?? title) : undefined}
      style={({ pressed }) => [
        s.row,
        { borderBottomColor: p.border },
        last && s.rowLast,
        pressed && onPress ? { opacity: 0.65 } : null,
      ]}
    >
      {body}
    </Pressable>
  );
}

/** A list of `Row`s that renders only as many as the eye can reach, and grows a
    screenful at a time.

    A ledger a user has just imported can hold thousands of transactions, and
    React Native has no `FlatList` here (the app is a `ScrollView` per screen), so
    mapping the whole list mounted every row at once: opening a 3,000-row account
    built ~30,000 nodes in one commit and froze the screen for seconds, which is
    what "the buttons are slow" turned out to be — the tap landed while the thread
    was busy. Capping the first render and revealing the rest on demand keeps the
    DOM proportional to what is on screen.

    The cap is a *view* limit, never a data one: nothing is dropped, the count of
    what is held back is shown, and "Show more" adds another screenful. */
export function CappedList<T>({
  items,
  render,
  initial = 50,
  step = 50,
  moreLabel,
}: {
  items: readonly T[];
  render: (item: T, index: number) => React.ReactNode;
  /** How many rows the first paint shows. */
  initial?: number;
  /** How many more each "Show more" reveals. */
  step?: number;
  /** Names the rows, for the count and the reveal button ("transaction"). */
  moreLabel: string;
}) {
  const { palette: p } = useTheme();
  const [shown, setShown] = useState(initial);
  const visible = items.slice(0, shown);
  const remaining = items.length - visible.length;
  return (
    <>
      {visible.map((item, i) => render(item, i))}
      {remaining > 0 ? (
        <Pressable
          onPress={() => setShown((n) => n + step)}
          accessibilityRole="button"
          accessibilityLabel={`Show ${Math.min(step, remaining)} more of ${remaining} remaining ${plural(moreLabel, remaining)}`}
          style={s.moreBtn}
        >
          <Text style={[s.moreText, { color: p.accent }]}>
            Show {Math.min(step, remaining)} more · {remaining} {plural(moreLabel, remaining)} hidden
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}

/** A headline card: a small label, the lead figure, one sentence of context, a
    split bar and the same two figures again as a legend. The insight summary
    drew this by hand and the budget tab needed the identical shape, so it lives
    here once. `parts` is two or three slices of the bar, each with its share. */
export function SummaryCard({
  label,
  value,
  sub,
  parts,
  tone = 'surface',
}: {
  label: string;
  value: string;
  sub?: React.ReactNode;
  parts: { color: string; share: number; label: string; value: string }[];
  /** `hero` paints the card the brand blue and swaps the ink for the hero's.
      The shape is the same either way, so the budget tab keeps its colour while
      matching the insight summary's layout. */
  tone?: 'surface' | 'hero';
}) {
  const { palette: p } = useTheme();
  const hero = tone === 'hero';
  const ink = hero ? HERO_INK : p.text;
  const subInk = hero ? 'rgba(255,255,255,0.78)' : p.text2;
  return (
    <Card style={hero ? { backgroundColor: p.hero, borderColor: p.hero } : undefined}>
      <Text style={[s.sumLabel, { color: hero ? 'rgba(255,255,255,0.82)' : p.text3 }]}>{label}</Text>
      <Figure text={value} style={[s.sumValue, { color: ink }]} />
      {sub ? <Text style={[s.sumSub, { color: subInk }]}>{sub}</Text> : null}
      <View style={[s.sumBar, { backgroundColor: hero ? 'rgba(255,255,255,0.22)' : p.surface3 }]}>
        {parts.map((part, i) => (
          <View key={i} style={{ flex: Math.max(0.0001, Math.min(100, part.share)), backgroundColor: part.color }} />
        ))}
      </View>
      <View style={s.sumKeys}>
        {parts.map((part, i) => (
          <View key={i} style={s.sumKey}>
            <View style={[s.sumSwatch, { backgroundColor: part.color }]} />
            <Text style={[s.sumKeyText, { color: subInk }]}>{part.label}</Text>
            <Figure text={part.value} style={[s.sumKeyValue, { color: ink }]} />
          </View>
        ))}
      </View>
    </Card>
  );
}

/** A round avatar tile. Square-ish corners as the prototype has, not a circle. */
/** The mark a row leads with: a currency's flag, or the two letters of anything
    that has none (a wallet, a category). Shared, because the insight pages and
    their list pages were each carrying their own copy of it. */
export function Glyph({ label, cur }: { label: string; cur?: string }) {
  const { palette: p } = useTheme();
  const flag = cur ? currencyInfo(cur)?.flag : undefined;
  if (flag) return <Avatar label={flag} />;
  return (
    <View style={[s.glyph, { backgroundColor: p.surface3 }]}>
      <Text style={[s.glyphText, { color: p.text2 }]}>{label.slice(0, 2).toUpperCase()}</Text>
    </View>
  );
}

export function Avatar({ label, size = 40, mono }: { label: string; size?: number; mono?: boolean }) {
  const { palette: p } = useTheme();
  return (
    <View
      style={[
        s.avatar,
        {
          width: size,
          height: size,
          borderRadius: mono ? 7 : 12,
          backgroundColor: mono ? p.accentSoft : p.surface3,
        },
      ]}
    >
      <Text
        style={{
          fontSize: mono ? size * 0.28 : size * 0.45,
          fontFamily: mono ? font.black : undefined,
          color: mono ? p.accent : undefined,
          letterSpacing: mono ? -0.3 : 0,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/** A chip. Used for filters and the theme picker. */
export function Chip({
  label,
  labelNode,
  icon,
  on,
  onPress,
  compact,
}: {
  label: string;
  /** A line glyph before the label, for a chip whose choice is a picture as
      much as a word (the three themes). */
  icon?: IconName;
  /** A tighter chip, for a row of short range labels that must not compete with
      the figure above them. Opt-in: every other chip keeps its size. */
  compact?: boolean;
  /** A chip whose label contains a figure passes a Figure here, so the amount
      blurs with everything else. `label` is still required: it is the
      accessibility name, and the two must not drift. */
  labelNode?: React.ReactNode;
  on?: boolean;
  onPress?: () => void;
}) {
  const { palette: p } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      /* The painted pill is 36px, which is what the owner asked for; a thumb
         gets the 44pt target back on a device. The web build ignores hitSlop,
         and its chips sit in rows with enough gap to tap safely. */
      hitSlop={4}
      style={[
        s.chip,
        compact ? s.chipCompact : null,
        { backgroundColor: on ? p.accent : p.surface2, borderColor: on ? p.accent : p.border },
      ]}
    >
      {labelNode ?? (
        <View style={s.chipBody}>
          {icon ? <Icon name={icon} size={14} color={on ? p.accentInk : p.text2} /> : null}
          <Text style={[s.chipText, compact ? s.chipTextCompact : null, { color: on ? p.accentInk : p.text2 }]}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** A small uppercase pill, e.g. "PRIMARY" next to a currency. */
export function Pill({ label }: { label: string }) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.pill, { backgroundColor: p.accent }]}>
      <Text style={[s.pillText, { color: p.accentInk }]}>{sentenceCase(label)}</Text>
    </View>
  );
}

/** A quiet pill for a state, not an action — e.g. the "Deleted" tag on a
    category tombstone. Muted rather than accent-coloured, so it reads as a note
    about the label beside it rather than a button. */
export function Tag({ label }: { label: string }) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.pill, { backgroundColor: p.surface3 }]}>
      <Text style={[s.pillText, { color: p.text2 }]}>{sentenceCase(label)}</Text>
    </View>
  );
}

/** A two-state switch drawn as a track and a knob.

    Every other on/off choice in the app is a pair of chips, which suits a form
    but crowds a list row, where the control sits beside a figure. This is the
    compact switch those rows need, and it doubles as the inline control in the
    account and holding editors so the two places read the same. A `Pressable`
    with `accessibilityRole="switch"`, so a screen reader announces the state and
    not just the label. */
export function Toggle({
  on,
  onPress,
  accessibilityLabel,
}: {
  on: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  /** Draw this row as a stop on a rail: the dot's colour, the line's colour, and
      whether it is the last stop. The list itself provides the left inset with
      `Rail` — the geometry lives in one place so two lists cannot drift. */
  rail?: { color: string; line: string; last: boolean };
}) {
  const { palette: p } = useTheme();
  // The track is 40x24 — a switch looks right at that size and would look wrong
  // larger. The *target* is 44: the Pressable is a 44pt box around the track, so
  // the thumb has somewhere to land without the control changing shape. `hitSlop`
  // would do it on a device but not on the web, where RNW has no such thing.
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      aria-checked={on}
      accessibilityLabel={accessibilityLabel}
      hitSlop={10}
      style={s.toggleHit}
    >
      <View
        style={[
          s.toggleTrack,
          { backgroundColor: on ? p.accent : p.surface3, borderColor: on ? p.accent : p.border },
        ]}
      >
        <View
          style={[
            s.toggleKnob,
            { backgroundColor: '#ffffff', transform: [{ translateX: on ? 16 : 0 }] },
          ]}
        />
      </View>
    </Pressable>
  );
}

/** Section heading, with an optional action on the right. */
export function SectionHead({
  title,
  action,
  onAction,
  level = 2,
  meta,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  /** Heading level for screen readers. Sections sit under the screen title, so
      the default is 2; a section inside a section can ask for 3. */
  level?: 2 | 3;
  /** A quiet figure shown at the right of the heading — a group's total, say.
      Text, not a link: it reports, it does not act, so it must not look
      tappable beside a real action. */
  meta?: string;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={s.shead}>
      {/* A real heading, not a styled div: screen-reader users need to jump
          between sections, and an unmarked div gives them no landmarks at all. */}
      <Text
        accessibilityRole="header"
        aria-level={level}
        style={[s.sheadTitle, { color: p.text }]}
      >
        {sentenceCase(title)}
      </Text>
      {meta || action ? (
        <View style={s.sheadRight}>
          {meta ? (
            <Text style={[s.sheadMeta, { color: p.text2 }]} numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
          {/* The label's ink is small, so the padding makes a 45pt target and the
              matching negative margin leaves the heading's own height untouched.
              `hitSlop` does nothing on the web build, so the padding is the
              target. It needs a role: without one a screen reader reads a link
              of text rather than a button. */}
          {action ? (
            <Pressable
              onPress={onAction}
              accessibilityRole="button"
              style={s.sheadAction}
            >
              <Text style={[s.sheadLink, { color: p.accent }]}>{action}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function Empty({
  title,
  hint,
  action,
  onAction,
}: {
  title: string;
  hint?: string;
  /** Optional call to action. An empty state that only says "nothing here" leaves
      a new user stuck; the button is what turns it into a way forward. */
  action?: string;
  onAction?: () => void;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={s.empty}>
      <Text style={{ color: p.text, fontSize: type.body, fontFamily: font.bold }}>{title}</Text>
      {hint ? <Text style={{ color: p.text2, fontSize: type.label, textAlign: 'center' }}>{hint}</Text> : null}
      {action && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={({ pressed }) => [
            s.emptyBtn,
            { backgroundColor: p.accent },
            pressed ? { opacity: 0.85 } : null,
          ]}
        >
          <Text style={{ color: p.accentInk, fontSize: type.label, fontFamily: font.bold }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A hairline rule between blocks inside a card. */
export function Divider() {
  const { palette: p } = useTheme();
  return <View style={{ height: 1, backgroundColor: p.border, marginVertical: 8 }} />;
}

/** A progress bar, for a budget. Turns amber near the limit and red past it.

    The fill eases to its new width when the spend behind it changes, so the bar
    reads as having moved rather than jumped. The width is a *shape*, not a
    figure, so animating it can never show a wrong number — which is why this is
    the figure-change motion and a counting number is not. */
export function Progress({
  value,
  warnAt = 0.8,
  color: colorOverride,
  track,
}: {
  value: number;
  warnAt?: number;
  color?: string;
  /** The empty track. Defaults to `surface3`; a bar drawn on the blue hero needs
      its own, because `surface3` there reads as a grey line across the panel. */
  track?: string;
}) {
  const { palette: p } = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  // A caller may name the colour outright — a savings goal is the case: filling
  // the bar is the *goal*, so it must not turn amber and red the way a budget
  // bar does when it runs hot.
  const color = colorOverride ?? (value > 1 ? p.neg : value >= warnAt ? p.warn : p.accent);
  const width = useEasedFraction(pct).interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });
  return (
    <View style={[s.progress, { backgroundColor: track ?? p.surface3 }]}>
      <Animated.View style={[s.progressFill, { width, backgroundColor: color }]} />
    </View>
  );
}

/* ---------------- hide figures ---------------- */

/** A figure that blurs itself when figures are hidden.

    The prototype blurs each amount on its own (`filter: blur(9px)` on
    `.blurme`), and this matches it. An earlier version of this file wrapped the
    whole screen in one BlurView instead, which is wrong twice over: it hides the
    labels, the headings and the charts, so the screen stops making sense, and it
    covers the app bar — which is where the eye that turns hiding off lives, so
    the user could not get their figures back.

    A CSS-style `filter: blur()` rather than a BlurView. BlurView is a
    backdrop-filter: it blurs a *rectangle* of whatever is behind it, so a
    figure came out as a blurred grey box with hard edges. `filter` blurs the
    glyphs themselves, which is what the prototype does (`.blurme`) and why its
    blur looks smooth and text-shaped.

    It is not web-only: React Native has supported the `filter` style on iOS and
    Android since 0.76, so this hides figures on a device too rather than failing
    open. An earlier version used BlurView precisely because that was not yet
    true; it is now. */
export function Figure({
  text,
  style,
  numberOfLines = 1,
  adjustsFontSizeToFit,
}: {
  text: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  /** Long amounts shrink rather than overflow. Carried through from the Text it
      replaced, so a caller's layout is unchanged. */
  adjustsFontSizeToFit?: boolean;
}) {
  const { hidden } = useApp();
  return (
    <Text
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={adjustsFontSizeToFit}
      style={hidden ? [style, s.blurFigure] : style}
    >
      {text}
    </Text>
  );
}

/** Blurs arbitrary children — the charts, which are figures too but are drawn
    rather than written, so there is no string to hand to Figure. A slightly
    stronger blur than a figure's, as the prototype has it: a chart is dense
    enough that 9px can leave the shape legible. */
export function MaybeHidden({ children }: { children: React.ReactNode }) {
  const { hidden } = useApp();
  if (!hidden) return <>{children}</>;
  return <View style={s.blurChart}>{children}</View>;
}

/** A change that could not be saved to the device.

    It reads the state itself, so the two places it is drawn — the screen, and
    inside the add sheet, which covers the screen — show the same message from one
    source. It is raised only when the *write* failed (a full quota, a read-only
    store); an ordinary validation refusal is shown beside the field it came from
    instead. A lost change must never look like a saved one, so this is not
    dismissible-into-silence: it clears when a later change saves. */
export function SaveErrorBanner() {
  const { palette: p } = useTheme();
  const { saveError } = useApp();
  if (!saveError) return null;
  return (
    <View
      accessibilityRole="alert"
      style={[s.saveBanner, { backgroundColor: p.negSoft, borderColor: p.neg }]}
    >
      <Text style={[s.saveTitle, { color: p.neg }]}>Not saved</Text>
      <Text style={[s.saveText, { color: p.text }]}>{saveError}</Text>
    </View>
  );
}

/** A short confirmation, for an action that has no visible result.

    Clearing the ledger leaves an empty screen, which is indistinguishable from
    a tap that did nothing — and the row that did it has already collapsed back
    to its resting state by the time the user looks up. The toast is the only
    "that worked" the screen can give without moving the user. It sits above the
    tab bar, takes no taps (`pointerEvents: none`), and clears itself; it is not
    an acknowledgement the user has to dismiss.

    One host, raised from the store (`showToast`), so any screen can say
    something happened without each one growing its own banner. */
export function Toast() {
  const { palette: p } = useTheme();
  const { toast } = useApp();
  const reduce = useReducedMotion();
  const [shown, setShown] = useState<string | null>(null);
  const fade = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    if (toast) {
      setShown(toast);
      Animated.timing(fade, { toValue: 1, duration: reduce ? 0 : 160, useNativeDriver: false }).start();
    } else {
      Animated.timing(fade, { toValue: 0, duration: reduce ? 0 : 180, useNativeDriver: false }).start(({ finished }) => {
        // Only clear the text once it has faded, so the message does not vanish
        // from under the fade.
        if (finished) setShown(null);
      });
    }
  }, [toast, fade, reduce]);

  if (!shown) return null;
  return (
    <View pointerEvents="none" style={s.toastHost}>
      <Animated.View
        accessibilityRole="alert"
        style={[
          s.toast,
          {
            backgroundColor: p.text,
            opacity: fade,
            transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          },
        ]}
      >
        <Text style={[s.toastText, { color: p.bg }]}>{shown}</Text>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  hero: {
    borderRadius: metric.radius,
    padding: 24,
    marginTop: 16,
    marginBottom: 16,
  },
  heroBig: { fontFamily: font.bold, letterSpacing: -1, marginTop: 8, marginBottom: 2, ...tabular },
  heroLabel: { color: 'rgba(255,255,255,.82)', fontSize: type.label, fontFamily: font.bold },
  heroLabelSmall: { fontSize: type.tiny, letterSpacing: 0.6, opacity: 0.9 },
  heroRow: { flexDirection: 'row', gap: 16, marginTop: 16 },
  heroCell: { flex: 1, minWidth: 0 },
  heroCellLabel: { color: 'rgba(255,255,255,.75)', fontSize: type.label, fontFamily: font.bold },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    // 8, not 16: a row is dense, and the wider gap shortened the subtitle
    // ("8 accounts · £34,513 invested") into an ellipsis in seven languages.
    gap: 8,
    paddingVertical: 16,
    // 1, not hairlineWidth: a hairline rounds to nothing on a 2x screen and the
    // list read as one undivided block.
    borderBottomWidth: 1,
  },
  rowLast: { borderBottomWidth: 0 },
  moreBtn: { paddingVertical: 16, alignItems: 'center' },
  moreText: { fontSize: type.label, fontFamily: font.bold },
  rowMeta: { flex: 1, minWidth: 0 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  rowTitle: { fontSize: type.body, fontFamily: font.bold },
  rowSub: { fontSize: type.label, marginTop: 2 },
  rowAmt: { alignItems: 'flex-end', maxWidth: '46%' },
  sumLabel: { fontSize: type.tiny, fontFamily: font.bold, letterSpacing: 0.8, textTransform: 'uppercase' },
  sumValue: { fontSize: type.big, fontFamily: font.bold, letterSpacing: -0.8, marginTop: 16, fontVariant: ['tabular-nums'] },
  sumSub: { fontSize: type.small, fontFamily: font.regular, marginTop: 16 },
  sumBar: { flexDirection: 'row', height: 10, borderRadius: 6, overflow: 'hidden', marginTop: 16 },
  sumKeys: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  sumKey: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sumKeyText: { fontSize: type.small, fontFamily: font.regular },
  sumKeyValue: { fontSize: type.small, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  sumSwatch: { width: 8, height: 8, borderRadius: 3 },
  glyph: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  glyphText: { fontSize: 13, fontFamily: font.bold },
  avatar: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  /* A chip's target is 44pt even though its ink is 31. `paddingVertical` is
     raised and cancelled by the same negative `marginVertical`, so the visible
     pill does not change size or position while its hit area does. `hitSlop`
     alone would not do: react-native-web ignores it, and the web build is a
     shipped surface too. */
  /* One size, everywhere: 36px tall. A chip is a choice on a control, and the
     48px version read as a button the size of the fields beneath it. */
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginVertical: -8,
    borderRadius: 999,
    borderWidth: 1,
  },
  // Light, not bold: a chip is a label on a control, and bold made a row of
  // three read as three headings.
  chipText: { fontSize: type.small, fontFamily: font.regular },
  chipBody: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // No outline: a short range label reads as a segment of one control, and a
  // ring around five of them turned the row into five buttons.
  /* A compact chip is the same 36px pill with a smaller face, so a run of short
     words inside a form (a debt's "7 days / 14 days", a goal's status) does not
     read as loudly as the label above it. Measured on the built app: 36px, like
     every other chip. The only pill that is not 36 is the 1D…MAX row
     (`ui/RangeChips.tsx`, 29px), which is the owner's own smaller control. */
  chipCompact: { paddingHorizontal: 8, paddingVertical: 16, marginVertical: -8, borderWidth: 0 },
  chipTextCompact: { fontSize: type.tiny },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    marginLeft: 16,
  },
  pillText: { fontSize: type.tiny, fontFamily: font.black },
  toggleHit: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  toggleTrack: {
    width: 40,
    height: 24,
    borderRadius: 999,
    borderWidth: 1,
    padding: 2,
    justifyContent: 'center',
  },
  toggleKnob: { width: 18, height: 18, borderRadius: 999 },
  shead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 16,
    paddingHorizontal: 2,
  },
  sheadTitle: { fontSize: type.heading, fontFamily: font.bold, flexShrink: 1 },
  sheadAction: { paddingVertical: 16, marginVertical: -16, paddingHorizontal: 16, marginHorizontal: -12 },
  sheadRight: { flexDirection: 'row', alignItems: 'baseline', gap: 16 },
  sheadMeta: { fontSize: type.label, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  sheadLink: { fontSize: type.label, fontFamily: font.bold },
  empty: { padding: 32, alignItems: 'center', gap: 8 },
  emptyBtn: { marginTop: 16, paddingHorizontal: 16, paddingVertical: 16, borderRadius: 999 },
  progress: { height: 7, borderRadius: 999, overflow: 'hidden', marginTop: 16 },
  progressFill: { height: '100%', borderRadius: 999 },
  /* The blurred figure. `filter` blurs the glyphs, so no overflow clip and no
     border radius: those were what turned the blur into a rectangle. alignSelf
     keeps the wrapper the width of the text, not the row. */
  blurFigure: { filter: 'blur(9px)' },
  blurChart: { filter: 'blur(11px)' },
  toastHost: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: metric.tabbar + 16,
    alignItems: 'center',
    paddingHorizontal: metric.pad,
  },
  toast: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 16, maxWidth: '100%' },
  toastText: { fontSize: type.small, fontFamily: font.regular, textAlign: 'center' },
  saveBanner: {
    borderWidth: 1,
    borderRadius: metric.radius,
    paddingHorizontal: metric.pad,
    paddingVertical: 16,
    marginBottom: 16,
    gap: 2,
  },
  saveTitle: { fontSize: type.small, fontFamily: font.bold, letterSpacing: 0.2 },
  saveText: { fontSize: type.small, lineHeight: 18 },
});
