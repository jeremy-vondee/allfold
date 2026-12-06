# Shared goals — wireframe

A proposal, not shipped. `index.html` is a self-contained page (no build, no
dependencies) showing the four states a shared goal needs:

- **A** — both people saving.
- **B** — the other person paused on their side; you carry on.
- **C** — the pause sheet, saying exactly what a pause touches.
- **D** — your own paused state.

View it by opening `index.html`, or serve the folder:

```sh
python3 -m http.server 12001
```

The two `.woff2` files are the app's own Satoshi faces, copied here so the page is
self-contained; without them it falls back to the system font and the widths no
longer match the app.

## The model the screen assumes

A shared goal is **one goal** with a list of **participants**. Each participant
holds their own figures and their own state:

```
goal        { id, name, targetMinor, currency, participants[] }
participant { personId, name, contributedMinor, monthlyMinor?, paused, pausedAt? }
```

There is no `goal.paused`. A pause is a property of a person, and that is the
whole design: it is what lets one side stop without the other losing anything.

## The rules the wireframe encodes

1. **Pause is personal.** It never closes the goal, never moves the target and
   never touches the other participant's plan.
2. **Money already in stays.** A paused person's total is still counted and is
   drawn as a dimmed band, never removed. Progress can only go up.
3. **Both totals are always on screen** — each person's running total and their
   share of the combined figure, beside the combined amount.
4. **A pause is visible, not silent.** The other side reads "Ada paused on her
   side", with the day. No message is sent and no permission is asked.
5. **Reminders follow the pause.** A paused person stops being nudged about that
   goal; the active person's reminders are unaffected.
6. **Resuming is one tap** and restores the person with their total intact.

## Deliberately not decided here

These change the schema, so they are worth answering before any code:

- **How a second person joins.** An invite link, a code, or picking from Google
  contacts — and what the invited person sees before they accept.
- **Who owns the target.** If both people may change the amount or the date, one
  can move the other's finish line. The wireframe shows one target and no editor.
- **What "paused" means for a fixed monthly amount.** It stops the reminder; it
  cannot stop money leaving a real bank account. Say so on the sheet.
- **Leaving.** A pause is reversible; leaving is not. Does a leaver keep their
  contribution counted (they should) and does the goal show them as gone?
- **Completion.** When the total reaches the target, is the goal done for both,
  or does each side close their own part?
- **Currency.** A shared goal is one currency, or each side contributes in their
  own and the goal converts — the second needs a rate rule, the first does not.
- **Who can see whose totals.** The wireframe shows both; a version where you see
  only the combined figure is a different privacy promise.
