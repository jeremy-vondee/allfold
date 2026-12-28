/* Allfold — privacy and terms.

   Written as facts about what this build actually does, not as boilerplate: each
   line below is a thing in the code that a reader can check. Where the app sends
   something off the device it says what, to whom and why, because that is the
   only part of a privacy page a user cannot verify by looking at their own phone.

   It is deliberately short. A page nobody reads protects nobody. */

import { StyleSheet } from 'react-native';

import { font, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card } from '../ui/components';
import { SettingsPage } from '../ui/settingsRows';
import { Text } from '../ui/Text';

const SECTIONS: readonly { title: string; lines: readonly string[] }[] = [
  {
    title: 'Where your money lives',
    lines: [
      'Every account, transaction, budget, goal and holding is stored on this device, in this app’s own storage.',
      'On a phone your money is sealed with a key the operating system keeps in its keystore (Android Keystore or iOS Keychain). The key never leaves the device and Allfold has no copy of it.',
      'A browser has no keystore, so the web build keeps your money unsealed. That is a limit of the platform, not a setting.',
      'There is no Allfold account, no Allfold server and no copy of your money in the cloud. Nothing is uploaded unless you ask for a backup.',
    ],
  },
  {
    title: 'What leaves the device',
    lines: [
      'Exchange rates: the app asks a public rate feed for currency rates. It sends nothing but the request itself — no amounts, no balances, no identifiers.',
      'Share prices: the app asks for quotes for the tickers you hold. A ticker is public information, but the set of tickers you hold is yours; that is the one place a portfolio can be inferred.',
      'Company logos: a logo request carries the ticker, from the same list.',
      'A backup, only when you press Back up: the file goes to your own Google Drive, into a hidden app folder. Allfold cannot see the rest of your Drive, and Google cannot read the file if you set a passphrase.',
      'Feedback, only when you send it: the message you typed, plus the app version and platform, from your own mail app.',
      'Usage and crash reports: see the next section.',
    ],
  },
  {
    title: 'Usage and crash reports',
    lines: [
      'The app reports which screens you open and which features you use, and it reports a crash when it fails. PostHog receives these reports and stores them in the European Union.',
      'A report carries: the name of the screen or the feature, your platform (Android, iOS or web), the app version, a coarse count such as “1–9 rows”, and — for a crash — the error and where in the code it happened.',
      'A report never carries an amount, a balance, an account name, a payee, a category, a note, a currency you hold, or a date. The app keeps a closed list of what it may send, and anything not on the list is dropped before it leaves.',
      'There is no autocapture, no session recording, no advertising and no profile built from your spending. Reports are not linked to a name or an email address, and the install identifier they carry is random and reset by clearing the app’s data.',
      'They are two switches, not one, because they answer two questions. Settings › Privacy › Anonymous usage covers which screens you open; Settings › Privacy › Anonymous crash reports covers what broke. Either can be on without the other, and either can be off.',
      'Both are on by default, on the basis that knowing where the app breaks is what gets it fixed. Turning either off stops that stream at once, and neither is a condition of using the app.',
      'To check the crash switch rather than take its word for it, Settings › Privacy › Send a test report sends one small report that says nothing about your money. With the switch off, the row says it was not sent.',
    ],
  },
  {
    title: 'What Allfold never does',
    lines: [
      'No advertising, no tracking across other apps or websites, and no third-party script loaded into the app at run time — the reporting library ships inside the app and is described above.',
      'No selling or sharing of your data. There is no business that would receive it.',
      'No bank or broker connection: nothing is read from, or sent to, a bank.',
    ],
  },
  {
    title: 'Removing your data',
    lines: [
      'Settings › Account › Clear all data erases your money on this device and leaves it empty. It cannot be undone.',
      'If you made a backup, the copy in your Drive stays until you delete it there. Allfold cannot delete it for you.',
      'Uninstalling the app removes the keystore key, and with it every sealed value on the device.',
    ],
  },
  {
    title: 'Terms, in plain words',
    lines: [
      'Allfold is a record you keep, not advice. Figures are yours plus whatever the free rate and price feeds returned, and those feeds can be late, wrong or missing.',
      'Check anything that matters against your bank before you act on it.',
      'The app is provided as it is, with no warranty, and the person using it is responsible for the backups they keep.',
      'Anonymous usage and crash reports are sent as described above. What the reports contain is listed there, and each has its own switch in Settings › Privacy.',
    ],
  },
];

export function PrivacyScreen() {
  const { palette: p } = useTheme();

  return (
    <SettingsPage>
      {SECTIONS.map((section) => (
        <Card key={section.title}>
          <Text style={[s.heading, { color: p.text }]}>{section.title}</Text>
          {section.lines.map((line) => (
            <Text key={line} style={[s.line, { color: p.text2 }]}>
              {line}
            </Text>
          ))}
        </Card>
      ))}
    </SettingsPage>
  );
}

const s = StyleSheet.create({
  heading: { fontSize: type.body, fontFamily: font.bold, marginBottom: 8 },
  line: { fontSize: type.label, lineHeight: 21, marginBottom: 8 },
});
