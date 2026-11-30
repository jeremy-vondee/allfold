/* Allfold — watching for the phone being turned face down, on a device.

   `logic/flip.ts` decides what face down means; this is the part that needs a
   sensor. `expo-sensors` is loaded **lazily and only while the setting is on**:
   the switch defaults to off, so a build whose sensor module cannot load still
   opens for every user who has not asked for it — the lesson of the background
   task that once killed the process at start-up.

   Foreground only, by the product's own rule: the subscription lives as long as
   the effect that made it. */

import { FACE_DOWN_SAMPLES, faceDownSustained } from '../logic/flip';

export function watchFaceDown(onFaceDown: () => void): () => void {
  let stop = () => {};
  let cancelled = false;

  import('expo-sensors')
    .then(({ Accelerometer }) => {
      if (cancelled) return;
      Accelerometer.setUpdateInterval(200);
      const readings: number[] = [];
      const sub = Accelerometer.addListener(({ z }) => {
        readings.push(z);
        if (readings.length > FACE_DOWN_SAMPLES) readings.shift();
        if (faceDownSustained(readings)) {
          readings.length = 0;
          onFaceDown();
        }
      });
      stop = () => sub.remove();
    })
    .catch(() => {});

  return () => {
    cancelled = true;
    stop();
  };
}
