/* Allfold — creating the app's own PIN.

   Reached from Security › Unlock with, when the user picks "Allfold PIN" and has
   not made one. It is also where a PIN is changed: the current one is asked for
   first, so somebody holding an unlocked phone cannot simply replace it.

   Three steps, and the reason for the middle one: a PIN typed once is a PIN typed
   with a typo. The confirm step is what makes the app openable tomorrow. */

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Card } from '../ui/components';
import { Button } from '../ui/forms';
import { PinDots, PinPad } from '../ui/PinPad';
import { SettingsPage } from '../ui/settingsRows';
import { Text } from '../ui/Text';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { metric, type } from '../ui/theme';
import {
  createPinRecord,
  PIN_MAX,
  PIN_MIN,
  pinProblem,
  readPinRecord,
  verifyPin,
  type PinProblem,
} from '../logic/pin';

type Step = 'current' | 'choose' | 'confirm';

export function PinScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const t = useT();

  const existing = readPinRecord(app.settings.pin);
  /* Changing a PIN keeps its length: the digits are already in the owner's head
     and in their thumb, so a 4-digit PIN must not open on six empty slots. Only a
     first PIN picks its own length. */
  const keepLen = existing?.length ?? null;
  const say = (problem: PinProblem) =>
    problem === 'short'
      ? t('pin.tooShort', { min: PIN_MIN })
      : problem === 'long'
        ? t('pin.tooLong', { max: PIN_MAX })
        : problem === 'digits'
          ? t('pin.errDigits')
          : t('pin.errRepeated');
  const [step, setStep] = useState<Step>(existing ? 'current' : 'choose');
  const [value, setValue] = useState('');
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const clear = () => {
    setValue('');
    setError(null);
  };

  /** Let the busy state paint before the derivation starts.

      Argon2 is a few hundred milliseconds of real work on the one thread the UI
      also draws on. Without this the tap looked unregistered for that whole time —
      the button still read "Save PIN" and the pad still moved — which is what
      "the app freezes when I save" was. The derivation itself is cheap enough now
      (see `PIN_PARAMS`) that this frame is the only wait. */
  const paint = () => new Promise<void>((resolve) => setTimeout(resolve, 16));

  const submit = async () => {
    if (step === 'current') {
      if (!existing) return setStep('choose');
      setBusy(true);
      await paint();
      const ok = await verifyPin(existing, value).catch(() => false);
      setBusy(false);
      if (!ok) {
        clear();
        return setError(t('pin.wrong'));
      }
      clear();
      return setStep('choose');
    }
    if (step === 'choose') {
      const problem = pinProblem(value);
      if (problem) return setError(say(problem));
      setChosen(value);
      clear();
      return setStep('confirm');
    }
    if (value !== chosen) {
      clear();
      setStep('choose');
      return setError(t('pin.mismatch'));
    }
    setBusy(true);
    await paint();
    try {
      const record = await createPinRecord(chosen);
      // One update: two would re-render every consumer of the store twice, and
      // on a phone that is felt on the tap that saves.
      app.setSettings({ pin: JSON.stringify(record), unlock: 'pin' });
      app.showToast(t('pin.saved'));
      nav.back();
    } catch (e) {
      setBusy(false);
      return setError(e instanceof Error ? e.message : t('pin.failed'));
    }
    setBusy(false);
  };

  const canContinue =
    step === 'current'
      ? value.length >= (keepLen ?? PIN_MIN)
      : step === 'choose'
        ? pinProblem(value) === null
        : value.length === chosen.length;

  const heading =
    step === 'current' ? t('pin.current') : step === 'choose' ? t('pin.choose') : t('pin.confirm');
  const sub =
    step === 'current'
      ? t('pin.currentSub')
      : step === 'choose'
        ? keepLen
          ? t('security.pinLen', { n: keepLen })
          : t('pin.chooseSub', { min: PIN_MIN, max: PIN_MAX })
        : t('pin.confirmSub');

  return (
    <SettingsPage>
      <Card>
        <Text style={[s.title, { color: p.text }]} accessibilityRole="header">
          {heading}
        </Text>
        <Text style={[s.sub, { color: p.text2 }]}>{sub}</Text>
        <PinDots
          filled={value.length}
          total={step === 'confirm' ? chosen.length : (keepLen ?? PIN_MAX)}
        />
        {error ? (
          <Text style={[s.error, { color: p.neg }]} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <PinPad
          value={value}
          onChange={(v) => {
            setError(null);
            setValue(v);
          }}
          max={step === 'confirm' ? chosen.length : (keepLen ?? PIN_MAX)}
          disabled={busy}
        />
        <Button
          label={busy ? t('pin.checking') : step === 'confirm' ? t('pin.save') : t('pin.continue')}
          onPress={() => void submit()}
          disabled={busy || !canContinue}
          hint={!canContinue && step === 'choose' ? t('pin.tooShort', { min: PIN_MIN }) : undefined}
          style={s.button}
        />
        {existing ? (
          <View style={s.foot}>
            <Button
              label={t('pin.remove')}
              variant="ghost"
              onPress={() => {
                // Removing the PIN does not turn biometrics back on behind the
                // user's back. With biometrics off too there is no door left, so
                // the store turns auto-lock off and the toast says so.
                const noDoor = app.settings.unlock === 'pin';
                app.setSettings({ pin: '' });
                app.showToast(noDoor ? t('security.noLock') : t('pin.removed'));
                nav.back();
              }}
            />
          </View>
        ) : null}
      </Card>
    </SettingsPage>
  );
}

const s = StyleSheet.create({
  title: { fontSize: type.title },
  sub: { fontSize: type.body, lineHeight: 21, marginTop: 6 },
  error: { fontSize: type.small, textAlign: 'center', marginBottom: 10 },
  button: { marginTop: 18, alignSelf: 'stretch' },
  foot: { marginTop: 10, alignItems: 'center' },
  page: { paddingTop: metric.pad },
});
