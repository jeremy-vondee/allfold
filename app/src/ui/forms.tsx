/* Allfold — form primitives.

   Phase 3 adds several editors (account, wallet, category, holding,
   transaction). Rather than let each one grow its own input, chip row and
   button, they are built once here. The point is not brevity: it is that every
   editor then behaves the same way — the same tap target, the same inline
   refusal, the same two-step delete — so a person learns the pattern once.

   Two deliberate choices:

   - **A refusal is shown, never swallowed.** Every mutation returns a reason
     when it declines (a wallet still holds accounts, a category is still in
     use). `Notice` is where that reason lands, so the user is told why nothing
     happened instead of the button appearing to do nothing.

   - **Delete is two-step, inline.** No second modal on top of the sheet — a
     confirm row replaces the button. A nested modal on a phone is fiddly, and
     an accidental delete of an account takes its transactions with it. */

import React, { useCallback, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font, metric, motion, type } from './theme';
import { useTheme } from './ThemeProvider';
import { useReducedMotion } from './a11y';
import { useT } from './useT';
import { tAmbient } from '../logic/i18n';
import { Text, TextInput } from './Text';
import { Chip, CappedList } from './components';
import type { IconName } from './Icon';
import { ICON_GROUPS, searchIcons, type IconGroup } from '../data/icons';
import { ALL_CURRENCIES, currencyInfo } from '../data/currencies';
import { capitalise, sentenceCase } from '../logic/text';
import { amountDisplay, amountEdit, amountEditing } from '../logic/amountInput';
import { revealElement, useKeyboardOverlap } from './keyboard';
import { parseYmd, ymd } from '../logic/finance';
import { prettyDay } from '../logic/budgetPause';
import {
  clampDayToSpan,
  clampWheelDay,
  monthInSpan,
  wheelDateAllowed,
  wheelDays,
  wheelSnapIndex,
  wheelWindow,
  wheelYearSpan,
} from '../logic/wheel';
import { useNav } from '../state/nav';
import { flattenCategories } from '../data/categories';
import type { Category, CurrencyCode } from '../types';

/* Re-exported so the inputs built by hand (the payee field) reach the same rule
   the shared `TextField` uses, without importing from `logic/` directly. */
export { capitalise };

/** A pointer's y in a drag: a touch carries it in `touches`, a mouse in
    `clientY`. Reading both lets one handler pair cover phone and desktop. */
const pointY = (e: TouchEvent | MouseEvent) =>
  'touches' in e ? (e.touches[0]?.clientY ?? e.changedTouches[0].clientY) : e.clientY;

/** The drag-to-dismiss every bottom sheet shares.

    The grab handle is the affordance, but the whole sheet is the target: a drag
    that starts anywhere on the surface pulls it, and on release it settles open
    (a nudge) or follows past the threshold and closes. Two origins are excluded —
    a drag that begins in a field is a text selection, and a drag that begins in a
    list already scrolled away from its top is that list scrolling — neither moves
    the sheet. The exclusion is decided per gesture, from where the drag began,
    never by a global "is the content at the top" flag: the header is a dedicated
    dismiss affordance, so dragging it must close the sheet however far down the
    form the user has scrolled.

    **Neither platform uses the responder system**, which is the point. It was
    tried on the phone — a `PanResponder` on the header and another on the body
    `ScrollView` — and no drag moved the sheet: a responder is negotiated with
    every view under the finger and with the scroller's own native scrolling, and
    which one ends up owning the gesture is not something that can be reasoned
    about from here. It is the same trap that left the date wheel unturnable.

    A phone now reads **pointer events** on the whole surface (a separate stream,
    nothing competes for it), and decides from where the drag began: the header
    always pulls, the body only while it is still at its top, and a nested control
    (`nestedTouch`) never does. The web reads the DOM directly — react-native-web
    drops a responder gesture once the scrim's `Pressable` holds it, the same
    reason the pull gesture cannot use a responder (see `PullToRefresh.tsx`) — and
    finds the origin by walking the target's ancestors for a scrolled scroller.
    With reduced motion the sheet does not animate: it closes on a decisive flick
    and snaps back otherwise.

    Returns the offset to bind to the sheet's transform, a ref for the draggable
    surface (web), the pointer handlers for the surface and for the header
    (native), the body's scroll listener, and the reduced-motion flag so the
    caller can pick its animation. */
/* A touch that began inside a scroller living *inside* a sheet's body — a date
   wheel, a picker's list. The sheet's body responder asks this before claiming a
   downward drag, because the two cannot be told apart by offset: a wheel resting
   on its first row sits at zero, exactly like a form at its top. Without it the
   sheet claimed every downward drag on a wheel, so on a phone the wheel could
   not be turned down at all — the sheet slid instead. Set on the nested
   scroller's `onTouchStart`, cleared when a touch ends anywhere in the sheet body
   (touch events bubble, so the body's own `onTouchEnd` always runs last). */
let nestedTouch = false;

/** Spread on a scroller that lives inside a sheet's body. */
const nestedTouchStart = {
  onTouchStart: () => {
    nestedTouch = true;
  },
} as const;

/** Spread on the sheet's body: the end of any touch clears the flag. */
const nestedTouchEnd = {
  onTouchEnd: () => {
    nestedTouch = false;
  },
  onTouchCancel: () => {
    nestedTouch = false;
  },
} as const;

export function useSheetDrag(onClose: () => void) {
  const reduceMotion = useReducedMotion();

  const translateY = useRef(new Animated.Value(0)).current;

  // The sheet follows the finger while it is dragged, then settles open (a
  // nudge) or closed (past the threshold). Both the native gesture and the web
  // one drive these two, so the feel is the same wherever it runs.
  const track = (dy: number) => translateY.setValue(Math.max(0, dy));
  const settle = (dy: number, vy: number) => {
    const dismiss = dy > 120 || vy > 0.8;
    if (!dismiss) {
      if (reduceMotion) {
        translateY.setValue(0);
        return;
      }
      Animated.spring(translateY, { toValue: 0, useNativeDriver: false }).start();
      return;
    }
    if (reduceMotion) {
      onClose();
      return;
    }
    Animated.timing(translateY, { toValue: 600, duration: motion.sheet, useNativeDriver: false }).start(onClose);
  };
  const trackRef = useRef(track);
  trackRef.current = track;
  const settleRef = useRef(settle);
  settleRef.current = settle;

  /* Whether the body has been scrolled away from its top. A downward drag below
     that is the form scrolling back up, not a dismiss. */
  const scrolledAway = useRef(false);
  const onBodyScroll = useCallback((e: { nativeEvent: { contentOffset: { y: number } } }) => {
    scrolledAway.current = e.nativeEvent.contentOffset.y > 0;
  }, []);

  /* Native: one `Gesture.Pan()` from react-native-gesture-handler, on the
     header — the grab handle and the title.

     Two earlier attempts are recorded here because both shipped and both did
     nothing on a phone: two `PanResponder`s (header, then body `ScrollView`),
     then pointer events on the whole surface. A responder is negotiated with
     every view under the finger and with the scroller's own native scrolling;
     pointer events, on this build, never reached the handler at all. A
     gesture-handler `Pan` is driven by the native gesture system directly, which
     is what every production sheet uses, and it is the one mechanism that does
     not depend on that negotiation.

     It is on the header rather than the whole surface on purpose. A pan that
     also covered the body would compete with the form's own scrolling, and the
     rule that resolves that (`scrolledAway`) cannot be read by a gesture that
     has already begun. The handle is the dismiss affordance; the body scrolls.
     The web keeps its DOM drag, which covers the whole surface and works. */
  const headerPan = React.useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetY(6)
        .onUpdate((e) => trackRef.current(e.translationY))
        .onEnd((e) => settleRef.current(e.translationY, e.velocityY / 1000)),
    [],
  );

  // Web: the drag is read from the DOM directly (see above). A pointer gesture is
  // a mouse on a desktop browser and a touch on a phone; read the coordinate from
  // whichever arrived, so one pair of handlers covers both.
  const dragging = useRef(false);
  const startY = useRef(0);
  type WebHandlers = {
    start: (e: TouchEvent | MouseEvent) => void;
    move: (e: TouchEvent | MouseEvent) => void;
    end: (e: TouchEvent | MouseEvent) => void;
  };
  const webHandlersRef = useRef<WebHandlers | null>(null);
  if (!webHandlersRef.current) {
    webHandlersRef.current = {
      start: (e) => {
        const target = e.target as HTMLElement | null;
        // A drag that began on a nested scroller — a date wheel, a picker's list —
        // is that control's, not the sheet's. Its pointer-down runs before this
        // `mousedown`, so the flag is already set.
        if (nestedTouch) return;
        // A drag that begins on a date wheel is that column turning, not a
        // dismiss. The wheel is a gesture now, so it cannot mark a touch; the
        // marker on its container is what this reads.
        if (target?.closest?.('[data-wheel]')) return;
        // A drag that begins in a field is selecting text in it, not a dismiss.
        if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
        // A drag that begins in a list already scrolled away from its top is that
        // list scrolling, not a dismiss; the header has no scroller and so always
        // pulls. Walk the ancestors up to the sheet surface to find one.
        for (let n = target; n && n !== (e.currentTarget as HTMLElement | null); n = n.parentElement) {
          const cs = getComputedStyle(n);
          if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight && n.scrollTop > 0) return;
        }
        dragging.current = true;
        startY.current = pointY(e);
        // Follow the pointer past the surface — a downward drag runs off its
        // bottom edge — so the move/up listeners live on the document.
        document.addEventListener('mousemove', webHandlersRef.current!.move);
        document.addEventListener('mouseup', webHandlersRef.current!.end);
        document.addEventListener('touchmove', webHandlersRef.current!.move, { passive: true });
        document.addEventListener('touchend', webHandlersRef.current!.end);
      },
      move: (e) => {
        if (dragging.current) trackRef.current(pointY(e) - startY.current);
      },
      end: (e) => {
        if (!dragging.current) return;
        dragging.current = false;
        document.removeEventListener('mousemove', webHandlersRef.current!.move);
        document.removeEventListener('mouseup', webHandlersRef.current!.end);
        document.removeEventListener('touchmove', webHandlersRef.current!.move);
        document.removeEventListener('touchend', webHandlersRef.current!.end);
        settleRef.current(pointY(e) - startY.current, 0);
      },
    };
  }
  const web = webHandlersRef.current;

  const surfaceRef = useCallback(
    (node: unknown) => {
      if (Platform.OS !== 'web') return;
      const ref = node as { node?: HTMLElement } | HTMLElement | null;
      const el = (ref && 'addEventListener' in ref ? ref : ref?.node) as HTMLElement | null | undefined;
      if (!el?.addEventListener) return;
      el.addEventListener('mousedown', web.start);
      el.addEventListener('touchstart', web.start, { passive: true });
    },
    [web],
  );

  return { translateY, reduceMotion, surfaceRef, headerPan, onBodyScroll };
}

/** The sheet chrome every editor shares: scrim, grab handle, title, scroll.

    The whole sheet can be dragged down to dismiss — see `useSheetDrag` for how
    the gesture is captured on each platform.

    The sheet is anchored to the bottom edge, which is where the keyboard opens,
    so it lifts by the keyboard's height, measured once for both platforms by
    `useKeyboardOverlap`: a device reports the keyboard's height and how much the
    host has already given up (so a resized window is not counted twice), and the
    web shrinks `visualViewport` and nothing else. `KeyboardAvoidingView` is not
    used — inside a `Modal` on Android it does not see the resize, so it covered
    only part of the cases. Without the lift the field just tapped sits under the
    keyboard and is typed blind.

    `header` replaces the title block for a sheet whose top row is not a title —
    the add sheet's mode chips. */
/** A sheet's scroller, so a control that opens a panel below itself can bring
    that panel into view. The date wheels open under the Date field, and at the
    foot of a long form they opened past the bottom of the sheet — the user saw
    the top edge of a box and nothing else. The field is a button, so the
    focus-reveal in `ui/keyboard.ts` never fires for it; this is the same job for
    a control that is not an input. `null` outside a sheet, where the caller
    falls back to revealing in whatever scrolls the panel. */
const SheetScroll = React.createContext<((node: unknown) => void) | null>(null);

export function Sheet({
  onClose,
  title,
  subtitle,
  header,
  children,
}: {
  onClose: () => void;
  title?: string;
  subtitle?: string;
  header?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useT();
  const { palette: p } = useTheme();
  const drag = useSheetDrag(onClose);
  const [hostHeight, setHostHeight] = useState(0);
  const keyboard = useKeyboardOverlap(hostHeight);
  const inset = useSafeAreaInsets();
  /* With the keyboard up the sheet is lifted clear of it rather than padded from
     the inside: the card's own bottom edge sits on the keyboard's top edge, so
     the whole form — including the Save row at its foot — is above the keyboard
     instead of the card running on underneath it. The height cap has to come with
     it: 86% of the screen is taller than the space left, and a card that keeps
     that height with the keyboard over its lower half hides exactly the row the
     user is reaching for. */
  const liftedHeight = keyboard > 0 && hostHeight > 0 ? Math.max(240, hostHeight - keyboard - 8) : null;

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  const reveal = useCallback((node: unknown) => {
    if (!node) return;
    if (Platform.OS === 'web') {
      revealElement(node as HTMLElement);
      return;
    }
    // A device: measure the panel and the scroller in page pixels, and move by
    // the overlap. Measuring beats `measureLayout` here because the panel may
    // still be a frame from its final height when the reveal runs.
    const target = node as { measure?: (cb: (x: number, y: number, w: number, h: number, px: number, py: number) => void) => void };
    const scroller = scrollRef.current;
    scroller?.measure?.((_x, _y, _w, height, _px, pageY) => {
      target.measure?.((_tx, _ty, _tw, th, _tpx, tPageY) => {
        const over = tPageY + th - (pageY + height) + 16;
        if (over > 0) scroller.scrollTo({ y: scrollY.current + over, animated: true });
      });
    });
  }, []);

  return (
    <Modal visible transparent animationType={drag.reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      {/* The backdrop is a sibling of the sheet, never its parent. A `Pressable`
          wrapped round a `ScrollView` captures the touch on Android, and the
          scroller inside it only starts scrolling after several attempts — the
          form reads as stuck. The backdrop still closes on a tap; the sheet no
          longer needs to stop propagation, because it is not inside it. */}
      {/* A gesture inside a `Modal` needs its own root view on Android, or the
          gesture is never recognised — the modal is a separate window and the
          app's root does not reach it. */}
      <GestureHandlerRootView style={s.host}>
        <View style={s.host} onLayout={(e) => setHostHeight(e.nativeEvent.layout.height)}>
        <Pressable style={s.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('s.close')} />
        <Animated.View
          ref={drag.surfaceRef}
          style={[
            s.sheet,
            {
              backgroundColor: p.surface,
              transform: [{ translateY: drag.translateY }],
              marginBottom: keyboard,
              maxHeight: liftedHeight ?? '86%',
              // The last control in a sheet sits above the system navigation
              // bar, the same way the tab bar does — otherwise Android's gesture
              // bar covers the Save button.
              paddingBottom: SHEET_PAD + inset.bottom,
            },
          ]}
        >
          <View style={s.sheetInner}>
            <GestureDetector gesture={drag.headerPan}>
              <View>
                <View style={[s.grab, { backgroundColor: p.surface3 }]} />
                {header ?? (
                  <>
                    <Text style={[s.h3, { color: p.text }]}>{title}</Text>
                    {subtitle ? <Text style={[s.sub, { color: p.text2 }]}>{subtitle}</Text> : null}
                  </>
                )}
              </View>
            </GestureDetector>
            <ScrollView
              ref={scrollRef}
              style={s.scroll}
              keyboardShouldPersistTaps="handled"
              onScroll={(e) => {
                scrollY.current = e.nativeEvent.contentOffset.y;
                drag.onBodyScroll(e);
              }}
              scrollEventThrottle={16}
              {...(Platform.OS === 'web' ? {} : nestedTouchEnd)}
            >
              <SheetScroll.Provider value={reveal}>{children}</SheetScroll.Provider>
            </ScrollView>
          </View>
        </Animated.View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

export function Field({
  label,
  action,
  error,
  children,
}: {
  label: string;
  action?: React.ReactNode;
  /** Why this field was refused, said under the control. The label turns red
      with it, so the reason and the field it belongs to cannot be read apart.
      A field is never marked on its own account — the form decides, because
      only the form knows what the mutation refused. */
  error?: string;
  children: React.ReactNode;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={s.field}>
      <View style={s.fieldHead}>
        <Text style={[s.fieldLabel, { color: error ? p.neg : p.text2 }]}>{label}</Text>
        {action}
      </View>
      {error ? <FieldError message={error} /> : null}
      {children}
    </View>
  );
}

/** The reason under a field. Announced to a screen reader as an alert, because a
    refused save that only changes a border is silent to someone not looking at
    it. */
function FieldError({ message }: { message: string }) {
  const { palette: p } = useTheme();
  return (
    <Text accessibilityRole="alert" style={[s.fieldError, { color: p.neg }]}>
      {message}
    </Text>
  );
}

/** The gear that opens the category manager from wherever categories are chosen.

    Categories are labels the whole app groups by, so the moment you want to add
    or rename one is the moment you are picking one — deep in a transaction form
    or an insight filter, not in Settings. The gear taps straight through to the
    same `CategoriesScreen` the Settings row opens, so the label is editable
    where it is used. It pushes onto the stack, so the screen it was opened from
    — the add sheet, an editor — is still below it and Back returns to it. */
export function ManageCategoriesLink() {
  const t = useT();
  const { palette: p } = useTheme();
  const nav = useNav();
  return (
    <Pressable
      onPress={() => nav.push({ name: 'categories', id: '' })}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={t('a.manageCategories')}
    >
      <Text style={[s.fieldLink, { color: p.accent }]}>⚙︎</Text>
    </Pressable>
  );
}

/** A titled run of fields inside a sheet.

    A long form with a dozen flat inputs reads as one undifferentiated list, and
    the reader cannot see which fields belong together or what the form is
    asking for as a whole. A small uppercase label splits it into named blocks —
    the instrument, where it lives, the position — so the shape of the form is
    legible at a glance. The label is a real heading so screen-reader users get
    the same landmarks they get on a screen. */
export function FieldGroup({
  label,
  level = 3,
  children,
}: {
  label: string;
  /** Heading level for screen readers. A group sits under the sheet's title, so
      the default is 3. */
  level?: 3 | 4;
  children: React.ReactNode;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={s.group}>
      <Text
        accessibilityRole="header"
        aria-level={level}
        style={[s.groupLabel, { color: p.text3 }]}
      >
        {sentenceCase(label)}
      </Text>
      {children}
    </View>
  );
}

/** A single-line text field.

    Free-text fields capitalise their first letter by default. The keyboard's own
    `autoCapitalize` does nothing in the web build, and a name or a payee typed
    in lower case looks wrong everywhere it is shown afterwards, so the letter is
    raised here rather than left to the platform. Two types of field opt out: a
    numeric one has no letters to raise, and one that passes `autoCapitalize`
    itself (a `YYYY-MM-DD` date, a `VUSA` symbol search) has said what it wants.
    Only the *first* letter is touched — the rest of the string is left exactly
    as typed, so a deliberate lower-case remains possible after the first key. */
export function TextField({
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize,
  autoFocus,
  multiline,
  secureTextEntry,
  invalid,
  money,
  accessibilityLabel,
  onSubmit,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'decimal-pad' | 'number-pad';
  autoCapitalize?: 'none' | 'characters' | 'words';
  autoFocus?: boolean;
  /** Mask what is typed — a passphrase. */
  secureTextEntry?: boolean;
  /** The currency this field holds an amount of. The field then shows the figure
      grouped and with that currency's decimals (`2,000.00`) while the value it
      hands back stays canonical (`2000`), which is what the editors parse. Omit
      it for anything that is not money — a quantity, a rate, a name. */
  money?: CurrencyCode;
  /** A field that takes more than one line — an address, a set of payment terms.
      Grows to a few lines and top-aligns the text, rather than the single-line
      height every other field uses. */
  multiline?: boolean;
  /** Draws the control in the error colour. The reason itself belongs to the
      `Field` around it, so the border and the sentence are set from one place. */
  invalid?: boolean;
  /** The control's name, for a field whose label is drawn as its own line of
      text rather than by a `Field` — without it a screen reader reads only the
      placeholder, which is an example value, not a name. */
  accessibilityLabel?: string;
  /** Run when the keyboard's own action key is pressed — the way a field with
      nothing under it says "done" without a button. */
  onSubmit?: () => void;
}) {
  const { palette: p } = useTheme();
  // Only 'words' (the default for a text field) is title-cased here. The old
  // test was `caps ? ... : ...`, and `'none'` is a truthy string — so asking a
  // field NOT to capitalise still ran `capitalise` over it. That silently
  // altered every passphrase typed into one (the backup and the ledger lock
  // both pass "none"), which is the worst type of bug: the user's secret is
  // changed without a word, and a field that does not match it fails to unlock.
  const caps = autoCapitalize ?? (keyboardType ? undefined : 'words');
  // Where the caret is, for a money field: the edit is computed against it, and
  // the answer is applied back, because the padding means the platform's own
  // caret would land after the decimals. See `logic/amountInput.ts`.
  const [sel, setSel] = useState<{ start: number; end: number } | null>(null);
  const [frac, setFrac] = useState(false);
  const shown = money ? (frac ? amountEditing(value, money) : amountDisplay(value, money)) : value;
  const handle = (v: string) => {
    if (!money) {
      onChangeText(caps === 'words' ? capitalise(v) : v);
      return;
    }
    const edit = amountEdit(value, v, sel?.start ?? shown.length, money, frac);
    setSel({ start: edit.caret, end: edit.caret });
    setFrac(edit.frac);
    onChangeText(edit.value);
  };
  return (
    <TextInput
      value={shown}
      onChangeText={handle}
      selection={money ? (sel ?? undefined) : undefined}
      onSelectionChange={money ? (e) => setSel(e.nativeEvent.selection) : undefined}
      onBlur={money ? () => { setFrac(false); setSel(null); } : undefined}
      placeholder={placeholder}
      placeholderTextColor={p.text3}
      keyboardType={money ? 'decimal-pad' : keyboardType}
      autoCapitalize={autoCapitalize}
      secureTextEntry={secureTextEntry}
      autoFocus={autoFocus}
      multiline={multiline}
      numberOfLines={multiline ? 3 : undefined}
      returnKeyType={onSubmit ? 'done' : undefined}
      onSubmitEditing={onSubmit}
      accessibilityLabel={accessibilityLabel}
      style={[
        s.input,
        { color: p.text, backgroundColor: p.surface2, borderColor: invalid ? p.neg : p.border },
        invalid ? s.inputInvalid : null,
        multiline ? s.inputMultiline : null,
      ]}
    />
  );
}

/** A row of single-choice chips. The generic behind every picker in the app. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  compact,
}: {
  options: readonly { value: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (v: T) => void;
  compact?: boolean;
}) {
  return (
    <View style={s.chips}>
      {options.map((o) => (
        /* Always the compact chip: a choice sits under a label inside a form, and
           the full-size chip put 12px more air above its own text than the row
           beside it. Auto-lock, Buy/Sell, the rollover rows and the Invest card's
           switches all read as one control this way. */
        <Chip
          key={o.value}
          label={o.label}
          icon={o.icon}
          on={value === o.value}
          onPress={() => onChange(o.value)}
          compact={compact}
         
        />
      ))}
    </View>
  );
}

/** The whole category tree as options for one picker, each indented by its depth
    and carrying its parent path as the hint. Shared by every category field, so
    the tree is walked once. */
export function categoryOptions(categories: readonly Category[]): readonly ListOption[] {
  return flattenCategories(categories).map(({ category: c, depth, path }) => {
    const parents = path.split(' › ');
    parents.pop();
    return {
      value: c.id,
      label: c.name,
      lead: c.emoji,
      ...(parents.length ? { hint: parents.join(' › ') } : {}),
      depth,
    };
  });
}

/** Choose a category from the whole tree, in one field.

    Categories nest to any depth, so a "category, then subcategory" pair of fields
    no longer fits: it can only ever reach two levels. Instead the tree is offered
    as one list — parents before their children, children indented — and the
    stored id is whatever the user picks, at whatever depth. The app keeps working
    on a single `cat` string, so a transaction filed under "Investments" stays
    valid whether or not the user drills into "Investments › Dividends".

    The current value's own path is shown on the trigger, so a deep choice reads
    as "Food & Dining › Coffee" rather than as a bare leaf with no context. */
export function CategoryField({
  categories,
  value,
  onChange,
  label,
}: {
  categories: readonly Category[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
}) {
  const t = useT();
  const options = categoryOptions(categories);

  // A transaction may still name a category the user has since deleted. It is
  // not in the picker's list, but the field must still show what the row shows,
  // so the current value is added back as a one-off option — marked deleted, and
  // gone the moment the user picks something else.
  const current = categories.find((c) => c.id === value);
  const shown =
    current && current.deleted && !options.some((o) => o.value === value)
      ? [{ value, label: current.name, lead: current.emoji, hint: t('cat.deleted') }, ...options]
      : options;

  return (
    <Field label={label ?? t('x.category')} action={<ManageCategoriesLink />}>
      <ListPicker
        options={shown}
        value={value}
        onChange={onChange}
        placeholder={t('q.pickCategory')}
        searchPlaceholder={t('q.searchCategories')}
        accessibilityLabel={label}
      />
    </Field>
  );
}

/** The ISO codes offered by a currency picker, as dropdown rows: flag, code, and
    the name as the hint.

    One list, shared, rather than each editor growing its own: the wallet editor,
    the account editor, the transaction editor and the pie editor all ask the
    same question, and four copies of "flag, code, name" would drift. A list, not
    a chip row — 166 currencies as chips is a page of three-letter blocks. */
export function currencyOptions(): readonly ListOption[] {
  return ALL_CURRENCIES.map((c) => {
    const info = currencyInfo(c);
    return { value: c, label: c, hint: info?.name, lead: info?.flag ?? '🏳️' };
  });
}

/** The dropdown rows for a *short* list of currencies — the ones the user keeps,
    rather than every ISO code. Same shape as `currencyOptions` (flag, code, name)
    so a currency looks the same whichever picker shows it; the list is what
    differs. Use this where the chips used to be, and `currencyOptions` for a
    "any currency in the world" field. */
export function currencyChoiceOptions(codes: readonly string[]): readonly ListOption[] {
  return codes.map((c) => {
    const info = currencyInfo(c);
    return { value: c, label: c, hint: info?.name, lead: info?.flag ?? '🏳️' };
  });
}

/** One row of a `ListPicker`. `lead` is the emoji or flag shown on the left;
    `hint` is the muted second line; `depth` indents the row so a hierarchy reads
    as one — the category tree is several levels deep and is offered in a single
    list, so the nesting is shown by indentation rather than by extra fields. */
export interface ListOption {
  value: string;
  label: string;
  hint?: string;
  lead?: string;
  depth?: number;
}

/** Pick one option from a long list.

    A dropdown, not a wall of chips. The field shows the current choice and opens
    a panel with a search box over the whole list. The account and wallet forms
    used to render every ISO currency as a chip at once — 166 of them — which
    turned a one-field form into a page of three-letter blocks. The icon picker
    already worked this way; this is the same shape for anything that outgrows a
    chip row — an editor field (account type, wallet, currency, account) or a
    screen filter (period, compare, trend). A *short* fixed choice — the two or
    three Expense/Income/Transfer chips, or a two-way toggle — stays chips. */
/** The open pickers, so opening one closes the rest. Without it two panels could
    be open at once — tapping a second picker left the first one's panel over the
    page, and both lists competed for the same strip of screen. */
const openPickers = new Set<() => void>();

export function ListPicker({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder = 'Search',
  searchable = true,
  accessibilityLabel,
  invalid,
}: {
  options: readonly ListOption[];
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  searchPlaceholder?: string;
  /** A short fixed list (the Insight filters) needs no search box: five
      currencies and six windows are one glance, and a field above them reads as
      a step to take rather than a filter already answered. */
  searchable?: boolean;
  accessibilityLabel?: string;
  /** Draws the trigger in the error colour. The reason belongs to the `Field`
      around it — a picker is as capable of being unanswered as a text box. */
  invalid?: boolean;
}) {
  const { palette: p } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  React.useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    openPickers.add(close);
    return () => {
      openPickers.delete(close);
    };
  }, [open]);

  const toggle = () => {
    if (!open) openPickers.forEach((close) => close());
    setOpen((v) => !v);
  };

  const chosen = options.find((o) => o.value === value);
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(needle) ||
          (o.hint?.toLowerCase().includes(needle) ?? false),
      )
    : options;

  return (
    <View>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? placeholder}
        style={[
          s.pickerTrigger,
          { backgroundColor: p.surface2, borderColor: invalid ? p.neg : p.border },
          invalid ? s.inputInvalid : null,
        ]}
      >
        {/* No fallback glyph: a picker whose options carry no emoji (the Insight
            filters) drew a white square before every label. */}
        {chosen?.lead ? <Text style={s.pickerValue}>{chosen.lead}</Text> : null}
        <Text
          style={[s.pickerHint, { color: chosen ? p.text : p.text3 }]}
          numberOfLines={1}
        >
          {chosen ? chosen.label : placeholder}
        </Text>
        {chosen?.hint ? (
          <Text style={[s.pickerSub, { color: p.text2 }]} numberOfLines={1}>
            {chosen.hint}
          </Text>
        ) : null}
        <Text style={[s.pickerChevron, { color: p.text3 }]}>{open ? '▴' : '▾'}</Text>
      </Pressable>

      {open ? (
        <View
          style={[s.pickerPanel, { backgroundColor: p.surface2, borderColor: p.border }]}
          {...(Platform.OS === 'web' ? {} : nestedTouchStart)}
        >
          {searchable ? (
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={searchPlaceholder}
              placeholderTextColor={p.text3}
              style={[s.input, { color: p.text, backgroundColor: p.surface, borderColor: p.border }]}
            />
          ) : null}
          {shown.length === 0 ? (
            <Text style={[s.pickerEmpty, { color: p.text2 }]}>
              Nothing matches “{query.trim()}”.
            </Text>
          ) : (
            <ScrollView style={s.pickerList} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
              <CappedList
                items={shown}
                /* A picker is opened on purpose and read once, so it paints its
                   whole list up to 200 rows: the currency list is 166, and a
                   "Show more" three taps from the letter the user wants is the
                   cap doing harm rather than protecting a screen. */
                initial={Math.min(shown.length, 200)}
                moreLabel="option"
                render={(o, i) => {
                  const on = o.value === value;
                  return (
                    <Pressable
                      key={o.value || '∅'}
                      onPress={() => {
                        onChange(o.value);
                        setOpen(false);
                        setQuery('');
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={o.label}
                      style={[
                        s.pickerRow,
                        { borderColor: p.border },
                        o.depth ? { paddingLeft: 16 + o.depth * 18 } : null,
                        i === shown.length - 1 && s.pickerRowLast,
                        on && { backgroundColor: p.accentSoft },
                      ]}
                    >
                      {o.lead ? <Text style={s.pickerRowLead}>{o.lead}</Text> : null}
                      <View style={s.pickerRowMeta}>
                        <Text style={[s.pickerRowLabel, { color: p.text }]} numberOfLines={1}>
                          {o.label}
                        </Text>
                        {o.hint ? (
                          <Text style={[s.pickerRowHint, { color: p.text2 }]} numberOfLines={1}>
                            {o.hint}
                          </Text>
                        ) : null}
                      </View>
                      {on ? <Text style={{ color: p.accent, fontFamily: font.bold }}>✓</Text> : null}
                    </Pressable>
                  );
                }}
              />
            </ScrollView>
          )}
        </View>
      ) : null}
    </View>
  );
}

/** Pick a day by drilling down: year, then month, then day.

   A date has a natural order — you know the year long before the day — so the
   three steps are shown in that order rather than as one flat wall of days. The
   panel only offers what is valid: days that do not exist in the chosen month are
   never shown (so 31 February cannot be picked), and when a maximum date is set —
   an insight window can only compare against the past — months and days after it are
   dimmed. The selection survives stepping back up: change the month and the day
   you had is kept if it still exists, otherwise it falls to the last day of the
   new month.

   The chosen day is written back as `YYYY-MM-DD`, the one date format the rest of
   the app reads. */
/** The height of one wheel row, in pixels. The snap interval and the row height
    are the same number, so a scroll offset divides into a row exactly and the
    wheel always settles on a whole entry. */
const WHEEL_ROW = 34;

/** The compact wheel's row height. The maturity card already sits several blocks
    down a holding screen, so a full-height wheel there pushes the buttons that
    act on the date off the bottom of the phone. Three rows is still a wheel —
    the chosen date and one either side — and it saves 60px. */
const COMPACT_ROW = 28;

/** The wheel's column heading ("Day", "Month", "Year"), so the centre band can
    be placed from the row height rather than a hard-coded offset. */
const WHEEL_LABEL_H = 20;

/** How far the chosen row's band reaches above and below the row itself. The
    value sat hard against the two rules, which read as a field rather than as
    the row under a picker's line; the band now gives it room to breathe. */
/* How far the band overhangs the row it marks, top and bottom.

   It is air, not decoration: the band is taller than a row on purpose, so the
   figure under it does not sit in a tight box. Six pixels is 18% of a full row
   and 21% of a compact one, which is enough for the tops of the neighbouring
   dates' digits to show *inside* the highlight — the band looked like it was
   marking a row above the one it had chosen. Two pixels keeps the softness and
   puts nothing but the chosen row in the band. */
const BAND_AIR = 2;

/** How far the drum turns per pixel of finger. 1:1 means a row costs 34px of
    drag, which felt slow on a phone — the column has to be walked rather than
    turned. A little over one-to-one turns it at the speed the finger expects. */
const WHEEL_DRAG = 1.6;

/** Where a turn should leave the drum when the row it landed on is refused.

    A date field with a narrow span — a matured term allows only the days since
    its maturity — dims every other row, and a wheel that came to rest on one of
    them looked stuck: the drum had moved, the field had not. Parking it on the
    nearest row that *is* allowed keeps the column honest about where the value
    actually is. The value is still only committed when it changes, so this
    never writes a date the user did not pick. */
function nearestAllowed<T>(
  i: number,
  list: { value: T }[],
  allowed: ((v: T) => boolean) | undefined,
  count: number,
): number {
  if (!allowed || !list[i] || allowed(list[i].value)) return i;
  for (let step = 1; step <= count; step++) {
    if (list[i + step] && allowed(list[i + step].value)) return i + step;
    if (list[i - step] && allowed(list[i - step].value)) return i - step;
  }
  return i;
}

/** The compact wheel's rate. It is three rows tall inside a card several blocks
    down a screen, so it needs to turn faster than a sheet wheel — but three was
    too fast: 3px of drum per pixel of finger overshot the row the finger aimed
    at. Two turns it briskly and still lands where the eye was. */
const COMPACT_DRAG = 2;

/** Month names for the middle wheel, short enough to sit in a narrow column. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Built once: a fresh array per render would rebuild every row of the column. */
const MONTH_ITEMS = MONTHS.map((m, i) => ({ value: i, text: m }));

export function DateField({
  value,
  onChange,
  placeholder = 'Pick a date',
  accessibilityLabel,
  minYear,
  maxYear,
  maxDate,
  minDate,
  invalid,
  compact,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  accessibilityLabel?: string;
  minYear?: number;
  /** The last year the picker offers. Defaults to the current year, so an insight window
      can only compare against the past; a maturity date, which is usually ahead,
      passes a later one. */
  maxYear?: number;
  maxDate?: string;
  /** The earliest date the picker offers. A rollover cannot land before the term
      it replaces, so the year wheel stops there rather than letting the user walk
      into a span that will be refused on save. */
  minDate?: string;
  /** Draws the control in the error colour. The reason belongs to the `Field`
      around it. */
  invalid?: boolean;
  /** A shorter wheel, for a picker that sits inside a card already on screen
      rather than in a sheet of its own. The maturity card is the case: it is
      several blocks down a holding screen, so a full-height wheel pushes the
      buttons that act on it off the bottom. One row either side of the centre
      is still enough to see the neighbours and turn the wheel. */
  compact?: boolean;
}) {
  const { palette: p } = useTheme();
  const [open, setOpen] = useState(false);
  const rowH = compact ? COMPACT_ROW : WHEEL_ROW;
  const rows = compact ? 3 : 5;
  const panelRef = useRef<React.ComponentRef<typeof View>>(null);
  const reveal = React.useContext(SheetScroll);
  // The panel opens below the field, which can be the last row of a long form.
  // One frame's grace so the panel has its final height before it is measured.
  React.useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      if (reveal) reveal(panelRef.current);
      else if (Platform.OS === 'web') revealElement(panelRef.current as unknown as HTMLElement);
    }, 60);
    return () => clearTimeout(t);
  }, [open, reveal]);

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const selected = valid ? parseYmd(value) : null;
  const today = new Date();
  // The year column's span. The rule — including why `minDate` must not raise
  // the earliest year — lives in `wheelYearSpan`, so it is tested rather than
  // re-derived here.
  const todayYear = today.getFullYear();
  const years = React.useMemo(
    () => wheelYearSpan({ minYear, maxYear, minDate, maxDate, selected, todayYear }),
    // `selected` is read only through its calendar day, so the day is the dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [minYear, maxYear, minDate, maxDate, selected?.getTime(), todayYear],
  );
  const yearItems = React.useMemo(() => years.map((y) => ({ value: y, text: String(y) })), [years]);
  const newest = years[0] ?? today.getFullYear();
  const oldest = years[years.length - 1] ?? newest;
  // Where an empty field opens. It is *today's* year clamped into the span, not
  // the newest year: a maturity picker capped 30 years out opened on 2056 and
  // the user had to scroll back 30 years to reach this one. Clamping still puts
  // a past-only field on its cap, which is the nearest usable year there.
  const startYear = Math.min(Math.max(today.getFullYear(), oldest), newest);

  // The three wheels' positions. Default to what is selected, else to today
  // (or the nearest allowed year, when the cap is in the past).
  const [year, setYear] = useState(selected ? selected.getFullYear() : startYear);
  const [month, setMonth] = useState(selected ? selected.getMonth() : today.getMonth());
  const [day, setDay] = useState(selected ? selected.getDate() : clampWheelDay(startYear, today.getMonth(), today.getDate()));

  /* The three columns' items, kept identical between renders. A fresh array per
     render reaches `Wheel` as a new prop, which rebuilds the drum's row list and
     defeats the row memo — cheap on a desktop, felt on a phone. */
  /** Whether a day can be committed: it must exist in the month *and* fall
      inside `minDate`/`maxDate`. */
  const dayAllowed = (d: number) => wheelDateAllowed(year, month, d, minDate, maxDate);

  /* The day column holds only the days the span allows.

     It used to hold every day of the month, with the out-of-span ones drawn dim
     and refused — "context", on the reasoning that a wheel should show its
     neighbours. On a picker bounded to a few weeks that is most of the column,
     and a drum that turns through rows which cannot be chosen and then snaps
     back to the nearest one that can is not showing context, it is failing to
     move: on the maturity card, two of October's thirty-one days are choosable,
     so a four-row drag travelled and then jumped back three. Filtering the
     column makes every row choosable, so the drum stops where the finger left
     it — which is what snapping is supposed to do. An unbounded picker is
     unaffected: every day passes the filter. */
  const dayItems = React.useMemo(
    () => wheelDays(year, month)
      .filter((d) => wheelDateAllowed(year, month, d, minDate, maxDate))
      .map((d) => ({ value: d, text: String(d) })),
    [year, month, minDate, maxDate],
  );

  /** A month is choosable only if it holds a day inside the span. On a picker
      bounded to one month — a rollover day between a term's maturity and today —
      the other eleven used to turn and commit nothing, which is the wheel
      feeling broken rather than the date being restricted. */
  const monthAllowed = (m: number) => monthInSpan(year, m, minDate, maxDate);

  /** Write the three wheel positions out as the field's value. Every wheel turn
      commits, so the date shown in the field is always the one under the centre
      line — there is no separate "confirm" step that could be missed. */
  const emit = (y: number, m: number, d: number) => onChange(ymd(new Date(y, m, d)));

  const openPanel = () => {
    if (selected) {
      setYear(selected.getFullYear());
      setMonth(selected.getMonth());
      setDay(selected.getDate());
    }
    setOpen((v) => !v);
  };

  // A month or year can shorten under the chosen day (31 January → February).
  // The day is pulled back to one the month holds, so an invalid date is never
  // emitted — and never stored, which would break the day column on reopen.
  // Turning the year or month wheel moves the columns but commits only a date
  // inside the span. Without that check a turn to an earlier year emitted a date
  // the field's own `minDate` forbids, so the refused value was written anyway
  // and the day grid was left dimmed around a date that had already landed.
  const pickYear = (y: number) => {
    const d = clampDayToSpan(y, month, day, minDate, maxDate);
    setYear(y);
    setDay(d);
    if (wheelDateAllowed(y, month, d, minDate, maxDate)) emit(y, month, d);
  };
  const pickMonth = (m: number) => {
    /* Clamped into the span, and checked against the month being turned *to*.
       This used to pass the month being turned *from*, so turning 30 October to
       November with a 29 November cap validated 30 October — allowed — and wrote
       30 November, a date the field's own `maxDate` forbids. The save then
       refused a date the wheel had just offered. */
    const d = clampDayToSpan(year, m, day, minDate, maxDate);
    setMonth(m);
    setDay(d);
    if (wheelDateAllowed(year, m, d, minDate, maxDate)) emit(year, m, d);
  };
  const pickDay = (d: number) => {
    if (!dayAllowed(d)) return;
    setDay(d);
    emit(year, month, d);
  };

  return (
    <View>
      <Pressable
        onPress={openPanel}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? placeholder}
        style={[
          s.pickerTrigger,
          { backgroundColor: p.surface2, borderColor: invalid ? p.neg : p.border },
          invalid ? s.inputInvalid : null,
        ]}
      >
        <Text style={s.pickerValue}>📅</Text>
        {/* The field shows the date the way it is spoken — "1 Jan 2027" — not
            the ISO string it is stored as. */}
        <Text style={[s.pickerHint, { color: value ? p.text : p.text3 }]} numberOfLines={1}>
          {value ? prettyDay(value) : placeholder}
        </Text>
        <Text style={[s.pickerChevron, { color: p.text3 }]}>{open ? '▴' : '▾'}</Text>
      </Pressable>

      {open ? (
        <View ref={panelRef} style={[s.pickerPanel, { backgroundColor: p.surface2, borderColor: p.border }]}>
          {/* Three wheels under one centre line: the date is whatever sits
              between the two rules. A wheel is the shape a date is usually
              picked in, and it removes the drill-down's three taps — a tap to
              open, a year, a month, a day — for one scroll. */}
          <View style={s.wheelRow}>
            <View
              pointerEvents="none"
              style={[
                s.wheelBand,
                {
                  borderColor: p.accent,
                  backgroundColor: p.accentSoft,
                  top: Math.floor(rows / 2) * rowH + WHEEL_LABEL_H - BAND_AIR,
                  height: rowH + BAND_AIR * 2,
                },
              ]}
            />
            <Wheel
              label="Day"
              items={dayItems}
              selected={day}
              onSelect={pickDay}
              isAllowed={dayAllowed}
              flex={1}
              rowH={rowH}
              rows={rows}
              dragRate={compact ? COMPACT_DRAG : WHEEL_DRAG}
            />
            <Wheel
              label="Month"
              items={MONTH_ITEMS}
              selected={month}
              onSelect={pickMonth}
              isAllowed={monthAllowed}
              flex={1.5}
              rowH={rowH}
              rows={rows}
              dragRate={compact ? COMPACT_DRAG : WHEEL_DRAG}
            />
            <Wheel
              label="Year"
              items={yearItems}
              selected={year}
              onSelect={pickYear}
              loop={false}
              flex={1}
              rowH={rowH}
              rows={rows}
              dragRate={compact ? COMPACT_DRAG : WHEEL_DRAG}
            />
          </View>
          <Text style={[s.wheelHint, { color: p.text2 }]}>
            {value ? `Chosen: ${value}` : 'Scroll to a date, then tap Done.'}
            {minDate ? ` · not earlier than ${minDate}` : ''}
            {maxDate ? ` · not later than ${maxDate}` : ''}
          </Text>
          <Button label="Done" onPress={() => setOpen(false)} />
        </View>
      ) : null}
    </View>
  );
}

/** How many rows beyond the visible drum are kept mounted, so a drag never
    uncovers a row that has not been built yet.

    Ten, not three: moving the window re-renders the drum, and at three a drag of
    more than a few rows did that mid-gesture — a React commit inside a drag is
    exactly the jitter a finger feels. Ten covers a whole flick, so the window
    only moves when the drum is at rest. The rows are cheap (a `Text` each); a
    re-render during the gesture is not. */
const WHEEL_WINDOW_PAD = 3;
/** The window while a finger is down: wide enough that a flick never uncovers a
    row that was not built, because the window cannot be moved mid-gesture. */
const WHEEL_DRAG_PAD = 4;

/** One wheel: a column of numbers that reports the row resting under the centre
    line.

    It is drawn as a drum: five rows, the middle one on the line and the two
    either side fading and shrinking away from it. The fade is driven by the
    offset itself (`Animated` interpolations, not a re-render), so it moves with
    the finger rather than snapping between two states — which is what makes the
    column read as turning rather than jumping.

    **It is not a `ScrollView`, on purpose.** It used to be one — a native
    scroller with `snapToInterval`, and CSS scroll-snap on the web — and on a
    phone that meant it sat inside two other scrollers (the sheet's body and, in
    a card, the screen's). Android's responder system hands a drag to whichever
    view claims it first, and the sheet's body claims one; the column could not
    be turned at all. Three separate repairs to that arrangement all failed on a
    device, each fixing one theory and leaving the next. So the wheel owns its
    gesture outright, from pointer events: a separate stream from the responder
    system, so neither the row's `Pressable` (which claims a touch on start) nor
    the sheet's body (which claims a drag) can take it. It moves an `Animated`
    offset itself. Nothing about it depends on native scrolling, so it behaves
    the same on a phone and in the browser — which is also what makes it
    verifiable: the browser run exercises the same handlers the phone does.

    A row can still be tapped, which selects it and slides the column to it.
    On release the column snaps to the nearest row and commits it, so a nudge
    shorter than half a row lands back where it started and changes nothing. */
/** One row of a drum.

   Memoised, and its two interpolations are built once per row: a wheel re-renders
   whenever its window moves or a value changes, and rebuilding the animation
   graph for every mounted row on each of those renders was a real cost on the
   device. `scroll` is one `Animated.Value` shared by every row, so the drum still
   moves as one piece. */
const WheelRow = React.memo(function WheelRow({
  index,
  text,
  on,
  allowed,
  scroll,
  rowH,
  label,
  onPress,
}: {
  index: number;
  text: string;
  on: boolean;
  allowed: boolean;
  scroll: Animated.Value;
  rowH: number;
  label: string;
  onPress: (i: number) => void;
}) {
  const { palette: p } = useTheme();
  // The drum: a row is solid on the line, faint two rows away, and eases between
  // the two as it travels.
  const fade = React.useMemo(
    () =>
      scroll.interpolate({
        inputRange: [(index - 2) * rowH, index * rowH, (index + 2) * rowH],
        outputRange: [0.18, 1, 0.18],
        extrapolate: 'clamp',
      }),
    [scroll, index, rowH],
  );
  const opacity = React.useMemo(
    () => (allowed ? fade : Animated.multiply(fade, 0.35)),
    [fade, allowed],
  );
  /* One animated property per row, not two.

     A scale interpolation used to ride alongside the fade, so every row on the
     drum drove two native nodes from one value. On the JS driver that is the
     per-frame cost of a drag — three columns of rows, doubled — and it is what
     "the wheel is slow" is made of. The fade alone reads as depth; the shrink
     was a 12% change nobody can name but every frame pays for. */
  return (
    <Animated.View style={{ height: rowH, opacity }}>
      <Pressable
        onPress={() => onPress(index)}
        disabled={!allowed}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${text}`}
        accessibilityState={{ selected: on, disabled: !allowed }}
        style={s.wheelItem}
      >
        <Text style={[s.wheelText, { color: on ? p.text : p.text3, fontFamily: on ? font.bold : font.medium }]}>
          {text}
        </Text>
      </Pressable>
    </Animated.View>
  );
});

function Wheel<T extends number>({
  items,
  selected,
  onSelect,
  label,
  flex,
  rowH = WHEEL_ROW,
  rows = 5,
  isAllowed,
  loop,
  dragRate = WHEEL_DRAG,
}: {
  items: { value: T; text: string }[];
  selected: T;
  onSelect: (v: T) => void;
  label: string;
  flex: number;
  rowH?: number;
  /** How many rows the drum shows. Five is the reading height; three is the
      compact one, for a wheel inside a card that is already on screen. */
  rows?: number;
  /** Which rows may be committed. A row outside the span stays visible — the
      column needs its neighbours for context — but is drawn dim and cannot be
      chosen, so a `minDate`/`maxDate` bounds the answer without emptying the
      wheel. */
  isAllowed?: (v: T) => boolean;
  /** Whether the column wraps end-to-start. True for days and months, which are
      cycles; false for a range such as the year column. */
  loop?: boolean;
  /** How far the drum turns per pixel of finger. A wheel inside a card that is
      already on screen has less room to be walked, so it turns faster. */
  dragRate?: number;
}) {
  const { palette: p } = useTheme();
  const half = Math.floor(rows / 2);
  const base = Math.max(0, items.findIndex((i) => i.value === selected));

  /* Three copies of the column, with the middle one in view.

     A month wheel that stops at December has to be dragged all the way back to
     January, and a day wheel that stops at 31 has to be dragged back to the 1st —
     neither is how a wheel works. With the copies, January follows December and
     1 follows 31 in either direction. The copies are identical, so once a turn
     settles the drum is quietly re-centred on the middle copy: a row and its copy
     are the same pixels in the same place, so the jump cannot be seen. */
  const n = items.length;
  /* Three copies only when the column is long enough that no two of them can be
     in the window at once. A year column bounded to a couple of years is three
     rows of "2026 2025 2026" otherwise — the copies are meant to be a memory of
     the calendar, not a repeat of it. */
  /* A column loops only when its items are a cycle. Days and months are — 31 is
     followed by 1, December by January — and a drum that stopped dead at the end
     would feel broken. Years are a *range*, not a cycle: with 31 of them the loop
     put 2056 directly under 2026, so a small downward drag from this year landed
     three decades away. The year column passes `loop={false}`. */
  const loops = loop !== false && n >= rows * 2;
  const looped = React.useMemo(
    () => (loops ? [...items, ...items, ...items] : items),
    [loops, items],
  );
  const index = loops ? base + n : base;

  /** Where the column sits, in pixels: 0 puts the first row under the band, and
      `i * rowH` puts row `i` there. One value drives the strip's offset and every
      row's fade and scale, so the drum moves with the finger. */
  const scroll = useRef(new Animated.Value(index * rowH)).current;
  const resting = useRef(index * rowH);

  // The gesture handlers are created once, so they read the current props from a
  // ref rather than closing over the first render's.
  const live = useRef({ items: looped, rowH, selected, isAllowed, onSelect, n, loops, rate: dragRate });
  live.current = { items: looped, rowH, selected, isAllowed, onSelect, n, loops, rate: dragRate };

  const clampY = (y: number) => {
    const { rowH: h, items: list } = live.current;
    return Math.max(0, Math.min(Math.max(0, list.length - 1) * h, y));
  };

  /** Come to rest on a row: slide there, then commit it. A row that the field
      forbids is not committed — the column still rests on it, so the wheel does
      not fight the finger, but the date does not change. */
  const rest = (y: number, animate: boolean) => {
    // A queued move would drag the drum off the row it is about to land on.
    cancelMove();
    const {
      rowH: h,
      items: list,
      selected: sel,
      isAllowed: allowed,
      onSelect: pick,
      n: count,
      loops: wraps,
    } = live.current;
    const i = nearestAllowed(wheelSnapIndex(y, h, list.length), list, allowed, count);
    const target = i * h;
    // The same row in the middle copy, which is where the drum is left to rest.
    const centre = wraps ? (i % Math.max(count, 1)) + count : i;
    const settle = () => {
      resting.current = centre * h;
      scroll.setValue(centre * h);
      pad.current = WHEEL_WINDOW_PAD;
      const next = windowFor(Math.round((centre * h) / h), WHEEL_WINDOW_PAD);
      winRef.current = next;
      setWin(next);
      follow(centre * h);
    };
    resting.current = target;
    // The rows the drum is travelling to are mounted before it travels, so a
    // flick never slides into rows that were never built.
    follow(target);
    /* The drum lands, it does not glide.

       There used to be an animation here — a spring, then a 150ms tween — and
       every version of it was a way for the wheel to keep moving after the
       finger had gone: a spring picks its own duration and overshoots, and a
       tween still runs for as long as it says while the JS thread carries the
       rest of the screen. On a phone that is the wheel "still scrolling" and the
       app not answering taps until it stops. The drag itself follows the finger
       exactly, so there is nothing to animate: on release the column is put on
       the nearest row, a move of less than half a row in ordinary use. A tap
       takes the same path — `animate` is kept in the signature only because both
       callers pass it.
       Do not reintroduce a JS-driven settle here: an animation that runs on the
       JS thread is an animation that blocks the app. A glide would need the UI
       thread, which means a new dependency. */
    void animate;
    settle();
    const item = list[i];
    if (item && (!allowed || allowed(item.value)) && item.value !== sel) pick(item.value);
  };

  /** Where the column is, right now — mid-spring too. `resting` is the row it
      has settled on, which is what a new drag starts from. */
  const liveY = useRef(index * rowH);

  /* Only the rows near the band are mounted.

     The drum used to render all three copies — a year column 57 years long was
     171 rows, and a date picker was 300 rows of `Animated.View` + `Pressable` +
     `Text`, every one of them carrying two interpolations that the JS driver
     updates on every frame of a drag. That is invisible on a desktop browser and
     is exactly what "the wheels are slow" means on a mid-range Android phone.
     The rows outside the window are not on screen (the drum clips at
     `rowH * rows`), so not building them costs nothing.

     The coordinate space is unchanged: a spacer stands in for the rows before
     the window, so row `i` still sits at `i * rowH` and every interpolation is
     keyed exactly as before. The window follows the scroll, re-computed only
     when the drum has moved a few rows past its edge — a handful of state
     updates across a whole drag, not one per frame. */
  const windowFor = (centre: number, pad: number) => wheelWindow(centre, looped.length, half, pad);
  const [win, setWin] = useState(() => windowFor(index, WHEEL_WINDOW_PAD));
  /* How far past the drum the window reaches. Small at rest, wide for the length
     of a drag: a window that moves mid-gesture re-renders the drum under the
     finger, and that commit is the jitter. So the window is set once when the
     finger goes down — wide enough to cover any flick — and shrunk back when the
     drum settles. Two renders per gesture, none inside it. */
  const pad = useRef(WHEEL_WINDOW_PAD);
  const winRef = useRef(win);
  winRef.current = win;
  // A new value from outside (a month turn shortening the day column, a field
  // reopened on another date) moves the drum: the window goes with it.
  React.useEffect(() => {
    const next = windowFor(index, pad.current);
    winRef.current = next;
    setWin(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, n, rowH]);

  /** Follow the drum with the mount window.

      This used to be `scroll.addListener`, which forced the animation onto the
      JS driver: an `addListener` never fires for a native-driven value, so every
      frame of every drag recomputed eleven rows' opacity and scale on the JS
      thread. That is what "the wheels are slow" means on a mid-range Android.
      The window only needs to know where the drum is, and the drag already knows
      — it sets the value — so it is moved here and the animation is free to run
      on the UI thread. */
  const follow = (y: number) => {
    liveY.current = y;
    // Never while a finger is down: that re-render is the jitter.
    if (drag.current) return;
    const centre = Math.round(y / rowH);
    const w = winRef.current;
    if (centre < w.first + 2 || centre > w.last - 2) {
      const next = windowFor(centre, pad.current);
      winRef.current = next;
      setWin(next);
    }
  };

  /* The drag is read from pointer events, not from the responder system.

     Two reasons, both learned on the device. A responder loses to the row's own
     `Pressable`, which claims a touch on start, and on the web react-native-web
     drops the gesture once a `Pressable` holds the responder — the same reason
     the sheet's own drag is read from the DOM. Pointer events are a separate
     stream: they reach this view whichever child the finger is on, on both
     platforms, so one implementation covers the phone and the browser. */
  const drag = useRef<{ startY: number; from: number } | null>(null);
  const lastY = useRef<number | null>(null);

  const beginDrag = (pageY: number) => {
    cancelMove();
    dragged.current = false;
    drag.current = { startY: pageY, from: liveY.current };
    scroll.stopAnimation();
    nestedTouch = true;
    // A window wide enough for any flick, set before the finger moves.
    pad.current = WHEEL_DRAG_PAD;
    const next = windowFor(Math.round(liveY.current / rowH), pad.current);
    winRef.current = next;
    setWin(next);
  };
  /* A touch stream is not a frame stream.

     Android can deliver well over a hundred move events a second, and each one
     used to cross to JS and set the drum's value — a burst of bridge calls that
     land in whatever order the queues drain, which is the jitter a finger feels.
     The latest position is kept and applied once per frame instead: the drum
     still follows the finger exactly (a frame is all a screen can show), and the
     work per frame is bounded however fast the events arrive. */
  const pendingY = useRef<number | null>(null);
  const frame = useRef<number | null>(null);
  const flushMove = () => {
    frame.current = null;
    const y = pendingY.current;
    pendingY.current = null;
    if (y === null) return;
    scroll.setValue(y);
    follow(y);
  };
  const cancelMove = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    pendingY.current = null;
  };
  const moveDrag = (pageY: number) => {
    lastY.current = pageY;
    const d = drag.current;
    if (!d) return;
    if (Math.abs(pageY - d.startY) > 4) dragged.current = true;
    const y = clampY(d.from - (pageY - d.startY) * live.current.rate);
    // Sub-pixel moves are invisible on a drum and still cost a frame of work.
    if (Math.abs(y - liveY.current) < 0.5) return;
    pendingY.current = y;
    if (frame.current === null) frame.current = requestAnimationFrame(flushMove);
  };
  const endDrag = (pageY: number | null, vy: number) => {
    const d = drag.current;
    drag.current = null;
    nestedTouch = false;
    if (!d) return;
    const travel = pageY === null ? d.from : d.from - (pageY - d.startY) * live.current.rate;
    /* `vy` is pixels of *finger* per second, and the drum turns faster than the
       finger on a compact wheel. Projecting it unscaled meant a flick carried a
       third as far on the wheel inside a card as on the one in a sheet — the
       same flick, a different distance — which reads as the snap landing short.
       The projection is converted into drum pixels first. */
    /* The sign is negative on purpose: `travel` grows as the finger moves *up*
       (pageY falls), and `velocityY` is positive *downwards*. Adding the two
       unscaled made a flick fight the drag it belonged to — flick up and the
       drum settled one row *back* from where the finger stopped, which is the
       snap landing on the wrong row. */
    /* A flick carries at most two rows.

       The projection is a *hint*, not a physics engine: 120ms of finger speed
       through a drum that turns three times faster than the finger is enough to
       throw the column several rows, and on a month column that is half a year
       from a small movement of the thumb — which reads as the wheel running away
       and takes a visible moment to stop. Two rows is what a flick means here:
       "one or two more than the drag went". */
    const rowPx = live.current.rowH;
    const fling = Math.max(-2 * rowPx, Math.min(2 * rowPx, -vy * 0.06 * live.current.rate));
    rest(clampY(travel + fling), true);
  };

  /* A drag must end even when the finger leaves the drum.

     On a phone the native pan reports its end wherever the finger is. On the web
     the gesture's own listener is on the element, so a mouse drag that travels
     past the drum's box releases outside it and nothing ends the gesture: the
     column was left mid-turn, never settled, and never committed the row under
     the band — a wheel that looks like it has stopped working. One window-level
     `pointerup` closes it, from the last position the finger reported. */
  const endRef = useRef(endDrag);
  endRef.current = endDrag;
  React.useEffect(() => {
    if (Platform.OS !== 'web') return;
    const finish = () => {
      if (drag.current) endRef.current(lastY.current, 0);
    };
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    return () => {
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
  }, []);

  /** Set by a move, so the row's own `Pressable` can tell a drag from a tap. A
      `Pressable` fires `onPress` on release even when the finger travelled — it
      undid every turn by re-selecting the row the finger started on. */
  const dragged = useRef(false);

  /* The drum's gesture. `react-native-gesture-handler` rather than pointer
     events: pointer handlers on this view never fired on the device, and a
     gesture-handler pan is driven by the native gesture system, which is what
     lets it win over the form's scrolling and over the row `Pressable`s.
     `activeOffsetY` makes it claim a vertical drag immediately (2px) and leave a
     horizontal one alone. */
  const pan = React.useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetY([-2, 2])
        .onBegin((e) => beginDrag(e.absoluteY))
        .onUpdate((e) => moveDrag(e.absoluteY))
        .onEnd((e) => endDrag(e.absoluteY, e.velocityY))
        .onFinalize((_e, ok) => {
          if (!ok && drag.current) endDrag(null, 0);
        }),
    // The helpers read live props through refs, so one gesture serves every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /* The row's own press. One stable callback for the whole wheel: a new function
     per row per render would defeat `WheelRow`'s memo and rebuild every row's
     interpolations on each state change, which is the cost the memo exists to
     avoid. The body reads current props through a ref. */
  const pressRef = useRef<(i: number) => void>(() => {});
  pressRef.current = (i: number) => {
    const item = looped[i];
    if (!item) return;
    if (isAllowed && !isAllowed(item.value)) return;
    // A `Pressable` fires on release even when the finger travelled; without
    // this a drag would undo every turn by re-selecting the row it started on.
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    rest(i * rowH, true);
  };
  const pickRow = React.useCallback((i: number) => pressRef.current(i), []);

  // Rest on the value in the field when the wheel appears. A plain value, not a
  // scroll: there is no scroller to have measured, so there is nothing that can
  // arrive before the rows exist — the fault that left a native wheel showing
  // its first row while the field read the fifteenth.
  // Re-centre when the column's length changes (a month with a different number
  // of days, a year span that moved), because the middle copy has moved with it.
  React.useEffect(() => {
    scroll.setValue(index * rowH);
    resting.current = index * rowH;
    follow(index * rowH);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, rowH]);

  return (
    <View style={{ flex }}>
      <Text style={[s.wheelLabel, { color: p.text3 }]} accessibilityLabel={label}>
        {label}
      </Text>
      <GestureDetector gesture={pan}>
        <View
          style={[
            s.wheel,
            { height: rowH * rows, overflow: 'hidden' },
            Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', cursor: 'ns-resize' } as never) : null,
          ]}
          // Read by the web sheet's own drag, so a drag on the drum turns the
          // column instead of sliding the sheet out from under it.
          {...(Platform.OS === 'web' ? { dataSet: { wheel: '1' } } : null)}
        >
        <Animated.View
          style={{ transform: [{ translateY: Animated.add(half * rowH, Animated.multiply(scroll, -1)) }] }}
        >
          {win.first > 0 ? <View style={{ height: win.first * rowH }} /> : null}
          {looped.slice(win.first, win.last + 1).map((item, k) => {
            const i = win.first + k;
            return (
              <WheelRow
                key={i}
                index={i}
                text={item.text}
                on={item.value === selected}
                allowed={!isAllowed || isAllowed(item.value)}
                scroll={scroll}
                rowH={rowH}
                label={label}
                onPress={pickRow}
              />
            );
          })}
        </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

/** Pick an icon.

   A dropdown, not a wall of tiles: the field shows the chosen icon and opens a
   panel with a search box, one tab per group and the icons for that group. The
   old row-of-chips only fitted a dozen choices and had no way to search, which
   is why the catalogue was tiny. This opens onto the whole catalogue while
   keeping the common picks — the `suggested` shortlist — in the first tab.

   The panel expands in place rather than opening a second modal. The sheet it
   lives in is already a modal, and stacking one modal on another is fiddly on a
   phone; expanding also keeps the icon field's position on screen, so the panel
   appears where the eye already is. */
export function IconPicker({
  value,
  onChange,
  suggested,
}: {
  value: string;
  onChange: (v: string) => void;
  suggested?: readonly string[];
}) {
  const t = useT();
  const { palette: p } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('Suggested');

  const groups: readonly IconGroup[] = suggested?.length
    ? [{ name: 'Suggested', icons: suggested }, ...ICON_GROUPS]
    : ICON_GROUPS;

  const results = query.trim() ? searchIcons(query) : [];
  const shown = query.trim()
    ? results
    : (groups.find((g) => g.name === group) ?? groups[0]).icons;

  return (
    <View>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={t('a.chooseIcon')}
        style={[s.pickerTrigger, { backgroundColor: p.surface2, borderColor: p.border }]}
      >
        <Text style={s.pickerValue}>{value}</Text>
        <Text style={[s.pickerHint, { color: p.text2 }]}>
          {query.trim() ? 'Results' : group}
        </Text>
        <Text style={[s.pickerChevron, { color: p.text3 }]}>{open ? '▴' : '▾'}</Text>
      </Pressable>

      {open ? (
        <View
          style={[s.pickerPanel, { backgroundColor: p.surface2, borderColor: p.border }]}
          {...(Platform.OS === 'web' ? {} : nestedTouchStart)}
        >
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search — coffee, rent, flight…"
            placeholderTextColor={p.text3}
            style={[s.input, { color: p.text, backgroundColor: p.surface, borderColor: p.border }]}
          />

          {query.trim() ? null : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.pickerTabs}
            >
              {groups.map((g) => {
                const on = g.name === group;
                return (
                  <Pressable
                    key={g.name}
                    onPress={() => setGroup(g.name)}
                    accessibilityRole="button"
                    style={[
                      s.pickerTab,
                      { backgroundColor: on ? p.accent : p.surface, borderColor: on ? p.accent : p.border },
                    ]}
                  >
                    <Text style={[s.pickerTabText, { color: on ? p.accentInk : p.text2 }]}>
                      {g.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {shown.length === 0 ? (
            <Text style={[s.pickerEmpty, { color: p.text2 }]}>
              Nothing matches “{query.trim()}”. Try another word, or type an emoji below.
            </Text>
          ) : (
            <View style={s.pickerGrid}>
              {shown.map((e) => (
                <Pressable
                  key={e}
                  onPress={() => {
                    onChange(e);
                    setOpen(false);
                    setQuery('');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${e}`}
                  style={[
                    s.emojiBtn,
                    {
                      backgroundColor: value === e ? p.accent : p.surface,
                      borderColor: value === e ? p.accent : p.border,
                    },
                  ]}
                >
                  <Text style={s.emoji}>{e}</Text>
                </Pressable>
              ))}
            </View>
          )}

          <TextInput
            value={value}
            onChangeText={onChange}
            placeholder="or type any emoji"
            placeholderTextColor={p.text3}
            style={[s.input, s.emojiInput, { color: p.text, backgroundColor: p.surface, borderColor: p.border }]}
          />
        </View>
      ) : null}
    </View>
  );
}

/** The reason a change was refused, or a confirmation that it was not. */
export function Notice({ message, tone = 'bad' }: { message: string; tone?: 'bad' | 'good' }) {
  const { palette: p } = useTheme();
  const color = tone === 'bad' ? p.neg : p.pos;
  return (
    <View style={[s.notice, { borderColor: color, backgroundColor: p.surface2 }]}>
      <Text style={[s.noticeText, { color }]}>{message}</Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  hint,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'dangerOutline' | 'posOutline';
  disabled?: boolean;
  /** What the form is still waiting for, shown under the button while it is
      disabled. A greyed Save with no reason is a dead end: the user can see
      they cannot save but not what to fix. Read only while `disabled`, so the
      sentence cannot outlive the state that made it true. */
  hint?: string;
  /** Layout only — a button that must share a row or sit outside a sheet. The
      colours, height and press behaviour stay the component's, so one button
      looks the same wherever it is used. */
  style?: StyleProp<ViewStyle>;
}) {
  const { palette: p } = useTheme();
  const bg = variant === 'primary' ? p.accent : variant === 'danger' ? p.neg : p.surface2;
  // An outline reads as the way out rather than as a second action: the fill
  // stays the surface, and only the border and the ink carry the colour.
  const ink =
    variant === 'ghost'
      ? p.text
      : variant === 'dangerOutline'
        ? p.neg
        : variant === 'posOutline'
          ? p.pos
          : p.accentInk;
  const border = variant === 'dangerOutline' ? p.neg : variant === 'posOutline' ? p.pos : p.border;
  return (
    <>
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={[s.btn, { backgroundColor: bg, borderColor: border }, disabled && s.btnDisabled, style]}
    >
      <Text style={{ color: ink, fontSize: type.body, fontFamily: font.bold }}>{label}</Text>
    </Pressable>
    {disabled && hint ? (
      <Text style={[s.btnHint, { color: p.text2 }]}>{hint}</Text>
    ) : null}
    </>
  );
}

/** A delete that asks first. Pressing it swaps in a confirm row, so a mistaken
    tap costs one more tap rather than an account and its history. */
export function DeleteButton({
  label = 'Delete',
  onConfirm,
  disabled,
  ask,
}: {
  label?: string;
  onConfirm: () => void;
  disabled?: boolean;
  /** The question shown above the pair, for a delete that takes more than the
      one record with it — the same shape the currency card uses. Its presence
      is also what turns the way out from "Cancel" into "No". */
  ask?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const { palette: p } = useTheme();

  if (!confirming) {
    return (
      <Button label={label} variant="danger" onPress={() => setConfirming(true)} disabled={disabled} />
    );
  }
  return (
    <View style={s.confirmBlock}>
      {ask ? <Text style={[s.confirmAsk, { color: p.text }]}>{ask}</Text> : null}
      <View style={s.confirmRow}>
      <View style={{ flex: 1 }}>
        <Button
          label={ask ? tAmbient('common.no') : 'Cancel'}
          variant="ghost"
          onPress={() => setConfirming(false)}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Button
          label="Yes, delete"
          variant="danger"
          onPress={() => {
            setConfirming(false);
            onConfirm();
          }}
        />
      </View>
      </View>
    </View>
  );
}

// The air under the sheet's last row.
const SHEET_PAD = 28;

const s = StyleSheet.create({
  /* The backdrop is a sibling of the sheet — see the note in `Sheet` above. It
     paints the whole screen and takes the taps; the sheet is drawn over it. */
  host: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.45)' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: metric.pad,
    paddingTop: 16,
    maxHeight: '86%',
  },
  /* The sheet is capped at 86% of the screen, but a flex child does not shrink
     to fit by default in React Native (flexShrink is 0, unlike the web), so the
     content wrapper must opt in. Without this the wrapper keeps its full content
     height, the inner ScrollView never becomes scrollable, and a form taller
     than the cap — the planned-payment editor — pushes its Save and Cancel
     buttons below the screen with no way to reach them. `minHeight: 0` is the
     matching requirement on web, where a flex item will not shrink past its
     content unless the automatic minimum is cleared. */
  sheetInner: { flexShrink: 1, minHeight: 0 },
  grab: { width: 38, height: 4, borderRadius: 99, alignSelf: 'center', marginTop: 8, marginBottom: 16 },
  // A flex child does not shrink to fit by default in React Native (flexShrink
  // is 0, unlike the web), so without this the sheet overruns its cap and the
  // lower fields cannot be reached.
  scroll: { flexShrink: 1, minHeight: 0 },
  h3: { fontSize: type.heading, fontFamily: font.bold, marginBottom: 8 },
  sub: { fontSize: type.label, marginBottom: 16 },
  field: { marginBottom: 16 },
  fieldHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fieldLabel: { fontSize: type.label, fontFamily: font.bold, marginBottom: 8 },
  fieldError: { fontSize: type.label, fontFamily: font.bold, marginBottom: 8 },
  fieldLink: { fontSize: type.body, fontFamily: font.bold, marginBottom: 8 },
  group: { marginBottom: 8 },
  groupLabel: {
    fontSize: type.small,
    fontFamily: font.bold,
    marginTop: 16,
    marginBottom: 16,
  },
  input: {
    width: '100%',
    minHeight: metric.tap,
    paddingHorizontal: 16,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    fontSize: type.body,
  },
  inputInvalid: { borderWidth: 2 },
  inputMultiline: {
    minHeight: metric.tap * 3,
    paddingTop: 16,
    textAlignVertical: 'top',
  },
  /* 12 across and 20 between wrapped lines: a Chip carries marginVertical -6 so
     its 44px target does not inflate the layout, so 20 is what reads as 8. */
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, rowGap: 24, paddingVertical: 2 },
  pickerTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderWidth: 1,
    borderRadius: metric.radiusSm,
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginVertical: 8,
  },
  pickerValue: { fontSize: type.title },
  pickerHint: { flex: 1, fontSize: type.body, fontFamily: font.medium },
  pickerSub: { fontSize: type.label, maxWidth: '40%' },
  pickerChevron: { fontSize: 12 },
  pickerPanel: {
    marginTop: 8,
    borderWidth: 1,
    borderRadius: metric.radiusSm,
    padding: 16,
    gap: 16,
  },
  pickerList: { maxHeight: 300 },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pickerRowLast: { borderBottomWidth: 0 },
  pickerRowLead: { fontSize: 20, minWidth: 26, textAlign: 'center' },
  pickerRowMeta: { flex: 1, gap: 1 },
  pickerRowLabel: { fontSize: type.body, fontFamily: font.medium },
  pickerRowHint: { fontSize: type.label },
  pickerTabs: { gap: 8, paddingVertical: 2 },
  /* A chip like the rest: 32px, one light weight in both states, the chosen
     group said by its fill. The tabs were 29px in the medium face, which read
     as a smaller, louder control than the field beneath them. */
  pickerTab: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  pickerTabText: { fontSize: type.tiny, fontFamily: font.regular },
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pickerEmpty: { fontSize: type.label, lineHeight: 18 },
  /* Air around the drum: the columns were four pixels apart and the panel ten
     from its edge, which read as three lists crammed into a box rather than a
     picker. The gap is wide enough to separate the columns and the panel's own
     padding (below) gives the wheels a margin to turn inside. */
  wheelRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, position: 'relative', paddingHorizontal: 2 },
  /* The two rules that mark the chosen row, with air above and below them. Drawn
     across the whole row and ignored by touch, so the value under them is what a
     tap cannot disturb. The top, height and padding all come from the wheel's
     row height at the call site — `DateField` passes them, so a compact wheel's
     band stays on its row. The band is taller than the row so the chosen value
     sits in space rather than touching the rules. */
  wheelBand: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderRadius: metric.radiusSm,
  },
  /* The height is set at the call site from the row count, so a compact wheel and
     a full one cannot disagree with their own rows. */
  wheel: { height: WHEEL_ROW * 5 },
  wheelItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  wheelText: { fontSize: type.body },
  /* The height is pinned to `WHEEL_LABEL_H`, not left to the text.

     The band's position is worked out from that constant, so a label that is a
     pixel or two taller than it — a different face, a translated word, a line
     box that rounds up — slides the band off the row it marks. Measured before:
     the band sat 4px high, with the top of the row above showing inside the
     highlight, which read as the highlight marking the wrong date. */
  wheelLabel: {
    fontSize: type.tiny,
    fontFamily: font.medium,
    textAlign: 'center',
    height: WHEEL_LABEL_H,
    lineHeight: WHEEL_LABEL_H,
  },
  wheelHint: { fontSize: type.label, lineHeight: 18, textAlign: 'center', marginTop: 16, marginBottom: 8 },
  emojiBtn: {
    minWidth: metric.tap,
    minHeight: metric.tap,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: metric.radiusSm,
    borderWidth: 1,
  },
  emoji: { fontSize: 20 },
  emojiInput: { marginTop: 8 },
  notice: { borderRadius: metric.radiusSm, borderWidth: 1, padding: 16, marginBottom: 16 },
  noticeText: { fontSize: type.label, fontFamily: font.regular },
  btn: {
    minHeight: metric.tap,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  btnDisabled: { opacity: 0.4 },
  btnHint: { fontSize: type.small, marginTop: -4, marginBottom: 16, textAlign: 'center' },
  confirmRow: { flexDirection: 'row', gap: 8 },
  confirmBlock: { gap: 16, marginTop: 16 },
  confirmAsk: { fontSize: type.label, fontFamily: font.bold },
} as Record<string, ViewStyle | object>);
