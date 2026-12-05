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
import { useT } from '../ui/useT';

const AUTO_LOCK = [
  { value: 'Immediately', key: 'security.lock.immediately' },
  { value: '30 sec', key: 'security.lock.30sec' },
  { value: '1 min', key: 'security.lock.1min' },
  { value: '5 min', key: 'security.lock.5min' },
  { value: '15 min', key: 'security.lock.15min' },
  { value: 'Never', key: 'security.lock.never' },
] as const;

export function SecuritySettingsScreen() {
  const app = useApp();
  const security = useSecurity();
  const secure = useSecureStore();
  const securityEnabled = security.enabled;
  const nav = useNav();
  const { palette: p } = useTheme();
  const t = useT();

  return (
    <SettingsPage>
      <Card>
        <Text style={[s.title, { color: p.text }]}>{t('security.autoLock')}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>{t('security.autoLockSub')}</Text>
        <ListPicker
          options={AUTO_LOCK.map((v) => ({ value: v.value, label: t(v.key) }))}
          value={app.settings.autoLock}
          onChange={(v) => app.setSetting('autoLock', v)}
          placeholder="Pick a time"
          searchPlaceholder="Search"
          accessibilityLabel={t('security.autoLock')}
        />
        <Text style={[s.note, { color: p.text3 }]}>
          {securityEnabled ? t('security.autoLockOn') : t('security.autoLockOff')}
        </Text>

        <Divider />
        {/* Encryption and the passphrase are two different promises, and saying
            "off" beside a ledger that *is* sealed with a keystore key would be
            the same type of lie as calling a daily rate "live". */}
        <ReadOnlyRow
          title={t('security.encrypted')}
          sub={
            secure.hasDeviceKey() ? t('security.encryptedOn') : t('security.encryptedOff')
          }
          action={secure.hasDeviceKey() ? t('common.on') : t('common.off')}
        />
        <ReadOnlyRow
          title={t('security.passphrase')}
          sub={
            securityEnabled ? t('security.passphraseOn') : t('security.passphraseOff')
          }
          action={securityEnabled ? t('security.change') : t('security.setUp')}
          onPress={() => nav.push({ name: 'security', id: '' })}
        />
        <ReadOnlyRow
          title={t('security.biometrics')}
          sub={t('security.biometricsSub')}
          action={t('common.notBuilt')}
        />
        {/* Only meaningful with a passphrase set: with nothing sealed there is
            no ledger to erase, so the switch would do nothing. Shown disabled
            rather than hidden, so the setting is discoverable. */}
        {securityEnabled ? (
          <ToggleRow
            title={t('security.wipe', { n: WIPE_AFTER_ATTEMPTS })}
            sub={t('security.wipeSub')}
            value={security.wipeEnabled}
            onChange={(v) => security.setWipeEnabled(v)}
            note={security.wipeEnabled ? t('security.wipeOn', { n: WIPE_AFTER_ATTEMPTS }) : undefined}
            last
          />
        ) : (
          <ReadOnlyRow
            title={t('security.wipe', { n: WIPE_AFTER_ATTEMPTS })}
            sub={t('security.wipeNeedsPassphrase')}
            action={t('common.off')}
            last
          />
        )}
      </Card>

      <SectionHead title={t('security.notBuilt')} />
      <Card>
        <ReadOnlyRow
          title={t('security.biometricsPin')}
          sub={t('security.biometricsPinSub')}
          action={t('common.notBuilt')}
          last
        />
      </Card>
    </SettingsPage>
  );
}
