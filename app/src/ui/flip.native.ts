/* Allfold — watching which way up the phone is, on a device.

   `logic/flip.ts` decides what face down and face up mean; this is the part that
   needs a sensor. `expo-sensors` is loaded **lazily and only while the setting is
   on**: the switch defaults to off, so a build whose sensor module cannot load
   still opens for every user who has not asked for it — the lesson of the
   background task that once killed the process at start-up.

   One subscription for both directions, each firing only on a change (see the
   web copy).

   Foreground only, by the product's own rule: the subscription lives as long as
   the effect that made it. */

import { logDiagnostic } from '../logic/diagnostics';
import { FACE_DOWN_SAMPLES, faceDownSustained, faceUpSustained, flipAllowed } from '../logic/flip';

export function watchFlip({
  onFaceDown,
  onUnavailable,
}: {
  onFaceDown: () => void;
  /** Called when there is no sensor to watch, so the app can say so rather than
      leave a setting that silently does nothing. */
  onUnavailable?: () => void;
}): () => void {
  let stop = () => {};
  let cancelled = false;

  import('expo-sensors')
    .then(async ({ Accelerometer }) => {
      if (cancelled) return;
      if (!(await Accelerometer.isAvailableAsync())) {
        onUnavailable?.();
        return;
      }
      if (cancelled) return;
      // 100ms, not 200: three agreeing readings are the whole fold-in, so the
      // figures follow the finger rather than arriving half a second after it.
      Accelerometer.setUpdateInterval(100);
      const readings: number[] = [];
      let facing: 'down' | 'up' | null = null;
      let lastChange = 0;
      let logged = 0;
      const sub = Accelerometer.addListener(({ z }) => {
        if (logged < 3) {
          logged += 1;
          logDiagnostic('flip', `z=${z.toFixed(2)}`);
        }
        readings.push(z);
        if (readings.length > FACE_DOWN_SAMPLES) readings.shift();
        const now = Date.now();
        if (faceDownSustained(readings) && facing !== 'down' && flipAllowed(now, lastChange)) {
          readings.length = 0;
          facing = 'down';
          lastChange = now;
          logDiagnostic('flip', 'face down');
          onFaceDown();
        } else if (faceUpSustained(readings) && facing !== 'up') {
          // Face up only re-arms the latch: the gesture is the flip *down*,
          // and each one toggles. Turning the phone over is not a second
          // gesture, it is what lets the next flip be seen.
          readings.length = 0;
          facing = 'up';
        }
      });
      stop = () => sub.remove();
    })
    .catch(() => onUnavailable?.());

  return () => {
    cancelled = true;
    stop();
  };
}

/** The raw reading, for Settings' own check. A separate subscription on purpose:
    the state it feeds lives in one small component, so a sensor tick cannot
    re-render the whole app the way a value held in `AppState` would. */
export function watchReading(cb: (z: number) => void): () => void {
  let stop = () => {};
  let cancelled = false;
  import('expo-sensors')
    .then(async ({ Accelerometer }) => {
      if (cancelled) return;
      if (!(await Accelerometer.isAvailableAsync())) return;
      if (cancelled) return;
      Accelerometer.setUpdateInterval(250);
      const sub = Accelerometer.addListener(({ z }) => cb(z));
      stop = () => sub.remove();
    })
    .catch(() => {});
  return () => {
    cancelled = true;
    stop();
  };
}
