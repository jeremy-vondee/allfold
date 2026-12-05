/* Allfold — which build is running, and whether a newer one can be fetched.

   The app is delivered by EAS Update: the installed APK carries a bundle, and
   every later change arrives as an update *for the same app version*. An update
   published for 0.2.1 is invisible to an installed 0.2.0 build — the phone looks
   for its own runtime version and finds nothing — which is the one way a change
   can be published and never arrive. This module is how that becomes visible on
   the device instead of a guess. */

export type UpdateCheck = 'applied' | 'current' | 'unsupported' | 'failed';

export interface RunningBuild {
  /** The update's id, or null when the code is the bundle baked into the build. */
  id: string | null;
  /** When that update was published, or null for the baked-in bundle. */
  created: Date | null;
  /** True when what is running shipped inside the APK rather than as an update. */
  embedded: boolean;
}
