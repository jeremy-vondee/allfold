# Interaction and state patterns (SwiftUI → React Native)

`swiftui-patterns` is SwiftUI code. The *reasoning* behind it is not: state
ownership, identity, work out of render, lazy containers and presentation are the
same problems in React. This file is that translation, plus the failures this app
has actually had.

## State ownership

SwiftUI's rule is "the simplest wrapper that fits". In React the equivalents:

| SwiftUI | React Native here |
|---|---|
| `@State` (view-local) | `useState` in the screen/component that owns it |
| `@Binding` | a prop plus a setter passed down |
| `@Observable` + `@State` (owned model) | the one store (`state/AppState.tsx`) behind context |
| `@Observable` read-only | `useApp()` — read, do not hold |
| `@Environment` | context providers (`AppState`, `nav`, `Theme`) |

**Two rules that follow, both learned here:**

- **State that must survive a remount does not belong to the component that
  unmounts.** Insight's pager unmounts a page when you leave it (the wrap copy is
  a different slot), so `compare`/`pastDate`/`trendStyle` are screen state. Moving
  them into a page "to scope them" silently loses them on the wrap.
- **A value needed on the first paint cannot be set in an effect.** The
  short-numbers setting is applied during render, because an effect runs after the
  first paint — the hero painted a full figure once and corrected later.

## Identity and keys

- **Key on a stable id, never an index.** A list re-keyed by index reuses the
  wrong component when the data shifts — the same bug SwiftUI's "stable
  identifiers" warns about.
- **A view's identity decides whether its state survives.** In RN, a component
  that moves to a different position in the tree is a different component. The
  pager's mount set (`builtSlots` in `logic/stripBand.ts`) exists for exactly
  this.

## Work out of render

- **No I/O, no network, no heavy compute in render.** SwiftUI says "avoid
  expensive work in `body`"; React says the same, and StrictMode makes it twice as
  visible.
- **Memoise derived arrays before `React.memo`.** `memo` cannot help when every
  render hands fresh props: `totalsByCurrency`, `txInRange`, `monthlyTrend` each
  returned a new array, so the six memoised Insight pages re-rendered anyway. The
  `useMemo`s are what give the props stable identity.
- **An unmemoised context value re-renders every consumer.** The store built its
  84-key value as a fresh literal per render, read by 54 `useApp()` sites. Context
  propagation does not go through `memo` — the value itself must be memoised.
- **A closure in a memoised value must be stable too**, or the memo is defeated:
  `apply` reads the loaded data through a ref, and the two setters are
  `useCallback`ed.

## Lazy containers

`LazyVStack` exists because building every row is expensive. The app has no
`FlatList` (each screen is a `ScrollView`), so the equivalent is **`CappedList`**:

- Any list that grows with the user's data goes through it — transactions,
  trades, accounts, planned payments, invoices.
- The cap is a **view** limit: "Show more" reveals everything.
- Check the screen's **total** rows, not each list. Seven lists at 50 each is 350
  rows and a multi-second freeze.

## Presentation

- **A sheet is a route on the back-stack, not a boolean.** A screen pushed from
  inside a sheet lands on top and Back returns to the sheet, not the tab behind
  it.
- **A prerequisite editor opened from a sheet leaves the sheet on the stack** —
  closing it first strands the user with the thing they just picked gone.
- **A modal must contain focus and close on Escape** (see `accessibility.md`).

## Animation

- Animate the thing that changed, once, at `theme.motion`'s speed.
- **Never let motion gate information**: the figure lands, then eases.
- **Every animation yields to `useReducedMotion`.**
- **`Animated.createAnimatedComponent` on a non-ref-forwarding component animates
  nothing.** `ui/Text` is a plain function; the one animated text uses
  `Animated.Text` with the font set explicitly.

## Anti-patterns, translated

| SwiftUI anti-pattern | Here |
|---|---|
| `AnyView` type erasure | conditional render (`{x ? <A/> : <B/>}`), not a component that returns either |
| View model as `@State` in a child that does not own it | a `useState` holding data the store owns |
| `ObservableObject` for new code | the one store, or local `useState` |
| Async work in `body` | `useEffect` / a mutation in `logic/` |
| Expensive `.shadow()`/`.blur()` in a list | CSS `filter` on the text node only, never a wrapping `View` |

## The performance habit that catches all of these

Measure before and after, with the number in the finding. Two examples from this
repo: a tap on the Insight pager cost **232ms** of script at 4× CPU before the
`navSlot` guard and **67ms** after; the wallets screen froze **1.8s** painting 148
nodes because it called `accountValue` per row — `accountValues` groups once.
Neither was visible in a DOM-node count.
