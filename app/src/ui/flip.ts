/* Allfold — watching for the phone being turned face down, on the web.

   `logic/flip.ts` decides what face down means; this is the part that needs a
   sensor. The browser exposes `DeviceMotionEvent`, whose z is in metres per
   second squared, so it is divided into g before the rule sees it.

   Best-effort by nature: Safari asks for permission from a user gesture, and a
   desktop browser has no motion sensor at all, so on those the watcher simply
   never fires. Nothing here can fail the app — a flip that is never noticed
   leaves the figures exactly as they were. */

import { FACE_DOWN_SAMPLES, faceDownSustained } from '../logic/flip';

export function watchFaceDown(onFaceDown: () => void): () => void {
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return () => {};

  const readings: number[] = [];
  const onMotion = (e: DeviceMotionEvent) => {
    const z = e.accelerationIncludingGravity?.z;
    if (typeof z !== 'number') return;
    readings.push(z / 9.81);
    if (readings.length > FACE_DOWN_SAMPLES) readings.shift();
    if (faceDownSustained(readings)) {
      readings.length = 0;
      onFaceDown();
    }
  };

  window.addEventListener('devicemotion', onMotion);
  return () => window.removeEventListener('devicemotion', onMotion);
}
