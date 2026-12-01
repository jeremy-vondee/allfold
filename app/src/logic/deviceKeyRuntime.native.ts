/* Allfold — the device keystore.

   `expo-secure-store` is the OS one: on Android the value is encrypted with a
   key held in the Android Keystore (hardware-backed where the phone has a TEE),
   on iOS it is a Keychain item with `kSecAttrAccessibleAfterFirstUnlock`. It is
   not in the app's own database, which is the whole point — a copy of the
   database is useless without it.

   `AFTER_FIRST_UNLOCK` rather than `WHEN_UNLOCKED`: the app writes the ledger
   when it goes to the background (a save in flight, the diagnostics log), and a
   key that needs the phone unlocked again would fail those writes on a device
   that locked itself. It still never leaves the device and is not readable
   before the first unlock after a reboot. */

import * as SecureStore from 'expo-secure-store';

import { DEVICE_KEY_NAME, type DeviceKeyVault } from './deviceKey';

const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

export const deviceKeyVault: DeviceKeyVault | null = {
  load: () => SecureStore.getItemAsync(DEVICE_KEY_NAME, OPTIONS),
  save: (text) => SecureStore.setItemAsync(DEVICE_KEY_NAME, text, OPTIONS),
  erase: () => SecureStore.deleteItemAsync(DEVICE_KEY_NAME, OPTIONS),
};
