/* Allfold — watching which way up the phone is, on the web.

   `logic/flip.ts` decides what face down and face up mean; this is the part that
   needs a sensor. The browser exposes `DeviceMotionEvent`, whose z is in metres
   per second squared, so it is divided into g before the rule sees it.

   Both directions come out of one subscription, and each fires only on a
   *change*: face down hides the figures and explains itself, and turning the
   phone back over while that explanation is up shows them again and says so. A
   watcher per direction would sample the sensor twice and could disagree with
   itself about which way up the phone is.

   Best-effort by nature: Safari asks for permission from a user gesture, and a
   desktop browser has no motion sensor at all, so on those the watcher simply
   never fires. Nothing here can fail the app — a flip that is never noticed
   leaves the figures exactly as they were. */

import { FACE_DOWN_SAMPLES, faceDownSustained, faceUpSustained, flipAllowed } from '../logic/flip';

export function watchFlip({
  onFaceDown,
  onFaceUp,
  onUnavailable,
}: {
  onFaceDown: () => void;
  onFaceUp: () => void;
  /** Called when the browser has no motion sensor to read. */
  onUnavailable?: () => void;
}): () => void {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
    onUnavailable?.();
    return () => {};
  }

  const readings: number[] = [];
  let facing: 'down' | 'up' | null = null;
  let lastChange = 0;
  const onMotion = (e: DeviceMotionEvent) => {
    const z = e.accelerationIncludingGravity?.z;
    if (typeof z !== 'number') return;
    readings.push(z / 9.81);
    if (readings.length > FACE_DOWN_SAMPLES) readings.shift();
    const now = Date.now();
    if (faceDownSustained(readings) && facing !== 'down' && flipAllowed(now, lastChange)) {
      readings.length = 0;
      facing = 'down';
      lastChange = now;
      onFaceDown();
    } else if (faceUpSustained(readings) && facing !== 'up' && flipAllowed(now, lastChange)) {
      readings.length = 0;
      facing = 'up';
      lastChange = now;
      onFaceUp();
    }
  };

  window.addEventListener('devicemotion', onMotion);
  return () => window.removeEventListener('devicemotion', onMotion);
}

/** The raw reading, for Settings' own check (see the native copy). */
export function watchReading(cb: (z: number) => void): () => void {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return () => {};
  let last = 0;
  const onMotion = (e: DeviceMotionEvent) => {
    const z = e.accelerationIncludingGravity?.z;
    if (typeof z !== 'number') return;
    const now = Date.now();
    if (now - last < 250) return;
    last = now;
    cb(z / 9.81);
  };
  window.addEventListener('devicemotion', onMotion);
  return () => window.removeEventListener('devicemotion', onMotion);
}
