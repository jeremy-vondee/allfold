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

import { FACE_DOWN_SAMPLES, faceDownSustained, faceUpSustained } from '../logic/flip';

export function watchFlip({
  onFaceDown,
  onFaceUp,
  onUnavailable,
}: {
  onFaceDown: () => void;
  onFaceUp: () => void;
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
      const sub = Accelerometer.addListener(({ z }) => {
        readings.push(z);
        if (readings.length > FACE_DOWN_SAMPLES) readings.shift();
        if (faceDownSustained(readings) && facing !== 'down') {
          readings.length = 0;
          facing = 'down';
          onFaceDown();
        } else if (faceUpSustained(readings) && facing !== 'up') {
          readings.length = 0;
          facing = 'up';
          onFaceUp();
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
