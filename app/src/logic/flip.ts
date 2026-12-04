/* Allfold — is the phone lying face down?

   The rule behind "Flip to hide": put the phone face down on a table and the
   figures blur, so nobody reading over your shoulder sees them. The sensor is
   the caller's job (`ui/flip.ts` on the web, `ui/flip.native.ts` on a device);
   what counts as face down is decided here, where it can be tested without a
   phone.

   Readings are in g, the unit both platforms report: +1 is face up, -1 is face
   down, 0 is standing on its edge. */

/** The z reading at or below which the phone is taken to be face down. A phone
    propped at a steep angle still reads below zero, so the line is well inside
    "flat" — a tilt should not hide the user's money. */
export const FACE_DOWN_Z = -0.7;

/** How many readings in a row have to agree. One is a spike — the phone being
    picked up, a gesture, a hand brushing the table — and hiding the figures on a
    spike is worse than missing a flip. At the rate the watchers sample, three is
    a little over half a second face down. */
export const FACE_DOWN_SAMPLES = 3;

/** The z reading at or above which the phone is taken to be face up again. The
    mirror of `FACE_DOWN_Z`, and just as far inside "flat": a phone leaning on
    something still reads well over zero. */
export const FACE_UP_Z = 0.7;

/** Whether one reading, in g, is face down. */
export function isFaceDown(z: number): boolean {
  return Number.isFinite(z) && z <= FACE_DOWN_Z;
}

/** Whether one reading, in g, is face up. */
export function isFaceUp(z: number): boolean {
  return Number.isFinite(z) && z >= FACE_UP_Z;
}

/** Whether the recent readings, oldest first, all say face down. Fewer than
    `FACE_DOWN_SAMPLES` is not yet a flip. */
export function faceDownSustained(readings: readonly number[]): boolean {
  if (readings.length < FACE_DOWN_SAMPLES) return false;
  return readings.slice(-FACE_DOWN_SAMPLES).every(isFaceDown);
}

/** Whether the recent readings, oldest first, all say face up. The same three
    readings as a flip, so turning the phone back over is as deliberate as
    turning it face down — a bump on a table is neither. */
export function faceUpSustained(readings: readonly number[]): boolean {
  if (readings.length < FACE_DOWN_SAMPLES) return false;
  return readings.slice(-FACE_DOWN_SAMPLES).every(isFaceUp);
}

/** How long after a flip the opposite direction is ignored, in ms. A phone being
    turned over passes through both thresholds on the way, and a hand that
    wobbles does the same: without this the figures hid, showed and hid again in
    under a second, which reads as the flip being broken rather than obeyed.
    350ms covers the turn itself and nothing more: at 800 a deliberate flip back
    was swallowed, so the second flip of a pair did nothing. */
export const FLIP_COOLDOWN_MS = 350;

/** Whether a reading may change the state, given when the last change landed. */
export function flipAllowed(now: number, lastChangeAt: number): boolean {
  return now - lastChangeAt >= FLIP_COOLDOWN_MS;
}
