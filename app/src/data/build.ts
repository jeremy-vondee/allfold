import appJson from '../../app.json';

/** The version this copy of the app was built from.

    Shown in Settings › THIS BUILD, because "it looks the same" is usually an old
    copy rather than a broken fix: a home-screen shortcut keeps its cached bundle
    and an APK installs over the old one only when the file is opened again. One
    number on screen settles which copy is running in a glance. Bump `app.json`
    whenever a change needs confirming on a device. */
export const APP_VERSION: string = appJson.expo.version;
