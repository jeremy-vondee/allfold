/* Allfold — the lock, the passphrase and the wipe.

   Every control here describes something the app does or plainly does not:
   a passphrase is what makes the app ask for something, the device key is what
   keeps the file shut, and biometrics and a PIN are labelled "Not built" rather
   than offered as switches that flip and do nothing. */

import { Card, Divider, SectionHead } from '../ui/components';
import { ListPicker } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useSecureStore, useSecurity } from '../state/Security';
import { WIPE_AFTER_ATTEMPTS } from '../logic/attempts';
import { useNav } from '../state/nav';
import { Text } from '../ui/Text';
import { ReadOnlyRow, SettingsPage, ToggleRow, settingsRowStyles as s } from '../ui/settingsRows';
import { useTheme } from '../ui/ThemeProvider';

const AUTO_LOCK = ['Immediately', '30 sec', '1 min', '5 min', '15 min', 'Never'];

export function SecuritySettingsScreen() {
  const app = useApp();
  const security = useSecurity();
  const secure = useSecureStore();
  const securityEnabled = security.enabled;
  const nav = useNav();
  const { palette: p } = useTheme();

  return (
    <SettingsPage>
      <Card>
        <Text style={[s.title, { color: p.text }]}>Auto-lock</Text>
        <Text style={[s.sub, { color: p.text2 }]}>Lock after a period of inactivity</Text>
        <ListPicker
          options={AUTO_LOCK.map((v) => ({ value: v, label: v }))}
          value={app.settings.autoLock}
          onChange={(v) => app.setSetting('autoLock', v)}
          placeholder="Pick a time"
          searchPlaceholder="Search"
          accessibilityLabel="Auto-lock"
        />
        <Text style={[s.note, { color: p.text3 }]}>
          {securityEnabled
            ? 'The app locks after this period, and whenever you leave it.'
            : 'Saved for when a passphrase is set. A device key encrypts the ledger but cannot ask you for anything, so there is nothing to lock.'}
        </Text>

        <Divider />
        {/* Encryption and the passphrase are two different promises, and saying
            "off" beside a ledger that *is* sealed with a keystore key would be
            the same kind of lie as calling a daily rate "live". */}
        <ReadOnlyRow
          title="Encrypted at rest"
          sub={
            secure.hasDeviceKey()
              ? 'On — your ledger is sealed with a key in this device’s keystore'
              : 'Not on the web — a browser has no keystore, so the ledger sits in its storage'
          }
          action={secure.hasDeviceKey() ? 'On' : 'No'}
        />
        <ReadOnlyRow
          title="Passphrase"
          sub={
            securityEnabled
              ? 'On — the app asks for it every time it opens'
              : 'Off — the app opens without asking. A passphrase adds that'
          }
          action={securityEnabled ? 'Change' : 'Set up'}
          onPress={() => nav.push({ name: 'security', id: '' })}
        />
        <ReadOnlyRow title="Unlock with biometrics" sub="Face ID / fingerprint, PIN fallback" action="Not built" />
        {/* Only meaningful with a passphrase set: with nothing sealed there is
            no ledger to erase, so the switch would do nothing. Shown disabled
            rather than hidden, so the setting is discoverable. */}
        {securityEnabled ? (
          <ToggleRow
            title={`Wipe after ${WIPE_AFTER_ATTEMPTS} failed attempts`}
            sub="Erase the ledger after that many wrong passphrases in a row. Off by default, and it cannot be undone."
            value={security.wipeEnabled}
            onChange={(v) => security.setWipeEnabled(v)}
            note={security.wipeEnabled ? `On. ${WIPE_AFTER_ATTEMPTS} wrong guesses in a row erases everything.` : undefined}
            last
          />
        ) : (
          <ReadOnlyRow
            title={`Wipe after ${WIPE_AFTER_ATTEMPTS} failed attempts`}
            sub="Set a passphrase first — with nothing encrypted there is nothing to erase."
            action="Off"
            last
          />
        )}
      </Card>

      <SectionHead title="WHAT IS NOT BUILT" />
      <Card>
        <ReadOnlyRow
          title="Biometrics and a PIN"
          sub="Unlock with Face ID, a fingerprint or a PIN instead of typing the passphrase"
          action="Not built"
          last
        />
      </Card>
    </SettingsPage>
  );
}
