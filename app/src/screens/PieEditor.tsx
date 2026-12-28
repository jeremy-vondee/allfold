/* Allfold — create a pie, or weight one.

   One sheet with two jobs, because they are the same job at different moments:

   - **Create.** Name it, pick a currency, and either start empty or copy a
     ready-made pie from `data/pieTemplates.ts`. A template fills in the slices
     and their targets, so the user gets a real mix in one tap and can change
     every figure afterwards.
   - **Weight.** Open a pie that exists and set what each slice is meant to be.

   The rule the editor is built around: **the targets must sum to 100.** A pie
   whose weights do not add up cannot be rebalanced — there is no well-defined
   target to trade back to — so the sheet shows the running total and refuses to
   save anything but 100. It does *not* normalise the figures to make them fit:
   the user typed them, and silently moving one to fix the arithmetic changes a
   number they chose. The refusal names the sum, so they know how far off it is.

   "Split evenly" is the escape hatch, and it is what a fresh pie is anyway:
   every slice the same, with the remainder on the first so the total is exactly
   100 rather than 99.99. */

import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { font, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Button, Field, ListPicker, Notice, Sheet, TextField, currencyOptions } from '../ui/forms';
import { Avatar, Divider } from '../ui/components';
import { errorFor } from '../logic/fieldError';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { remainingPieTemplates, type PieTemplate } from '../data/pieTemplates';
import { stockHoldingsForWallet } from '../logic/finance';
import { evenSplit, targetsBalanced, targetsSum } from '../logic/pie';
import { Text } from '../ui/Text';

export function PieEditor({ id }: { id?: string }) {
  const app = useApp();
  const nav = useNav();

  const wallet = id ? app.data.wallets.find((w) => w.id === id) : undefined;

  return wallet
    ? <WeightEditor walletId={wallet.id} onClose={() => nav.back()} />
    : <CreatePie onClose={() => nav.back()} />;
}

/* ---------------- create ---------------- */

function CreatePie({ onClose }: { onClose: () => void }) {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(app.primaryCurrency);
  const [template, setTemplate] = useState<PieTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);

  const offered = useMemo(
    () => remainingPieTemplates(app.data.wallets.map((w) => w.name)),
    [app.data.wallets],
  );

  const save = () => {
    if (!template) {
      setError('Pick a ready-made pie to copy, or build one from the Holdings tab afterwards.');
      return;
    }
    const result = app.createPie({
      name: name.trim() || template.name,
      emoji: template.emoji,
      tint: template.tint,
      note: template.note,
      currency,
      slices: template.slices.map((s) => ({
        type: s.type,
        symbol: s.symbol,
        name: s.name,
        currency: s.currency,
        sector: s.sector,
        targetWeight: s.targetWeight,
      })),
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // Straight into the new pie, so the user sees what they just made rather
    // than a list they have to find it in.
    const created = result.data.wallets.find((w) => w.name === (name.trim() || template.name));
    onClose();
    if (created) nav.push({ name: 'pie', id: created.id });
  };

  return (
    <Sheet
      onClose={onClose}
      title="New pie"
      subtitle="A group of holdings with a target mix. Copy one ready-made, then change anything."
    >
      <Field label="Ready-made pies">
        <View style={{ gap: 8 }}>
          {offered.map((t) => (
            <Pressable
              key={t.name}
              onPress={() => setTemplate(t)}
              accessibilityRole="button"
              accessibilityLabel={`Copy the ${t.name} pie`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 16,
                padding: 16,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: template?.name === t.name ? p.accent : p.border,
                backgroundColor: template?.name === t.name ? p.accentSoft : p.surface2,
              }}
            >
              <Avatar label={t.emoji} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: p.text, fontSize: type.body, fontFamily: font.bold }}>{t.name}</Text>
                <Text style={{ color: p.text2, fontSize: type.label, marginTop: 2 }}>{t.note}</Text>
                <Text style={{ color: p.text3, fontSize: type.tiny, marginTop: 2 }} numberOfLines={1}>
                  {t.slices.map((s) => `${s.symbol} ${s.targetWeight}%`).join(' · ')}
                </Text>
              </View>
              <Text style={{ color: template?.name === t.name ? p.accent : p.text3, fontSize: type.label, fontFamily: font.bold }}>
                {template?.name === t.name ? '✓' : 'Copy'}
              </Text>
            </Pressable>
          ))}
          {offered.length === 0 ? (
            <Text style={{ color: p.text2, fontSize: type.label }}>
              You have copied every ready-made pie. Open one and set its weights to make a new mix.
            </Text>
          ) : null}
        </View>
      </Field>

      <Field label="Name" error={errorFor(error, 'name')}>
        <TextField
          value={name}
          onChangeText={setName}
          placeholder={template?.name ?? 'e.g. Retirement'}
          invalid={Boolean(errorFor(error, 'name'))}
        />
      </Field>

      <Field label="Currency">
        <ListPicker
          options={currencyOptions()}
          value={currency}
          onChange={setCurrency}
          placeholder="Pick a currency"
          searchPlaceholder="Search currencies"
          accessibilityLabel={t('a.pieCurrency')}
        />
        <Text style={{ color: p.text2, fontSize: type.label, marginTop: 8 }}>
          {`A pie is an investment wallet, so it holds ${currency} accounts. The instruments inside may be in other currencies and are converted for the weights.`}
        </Text>
      </Field>

      {template ? (
        <>
          <Divider />
          <Text style={{ color: p.text, fontSize: type.label, fontFamily: font.bold, marginBottom: 16 }}>
            WHAT YOU WILL GET
          </Text>
          {template.slices.map((s) => (
            <Text key={s.symbol} style={{ color: p.text2, fontSize: type.label, marginBottom: 3 }}>
              {s.symbol} · {s.name} · {s.targetWeight}%
            </Text>
          ))}
          <Text style={{ color: p.text3, fontSize: type.tiny, marginTop: 8 }}>
            The slices are created unfunded — no quantity, no money. Record buys against
            them to put money in.
          </Text>
        </>
      ) : null}

      {error ? <Notice message={error} /> : null}

      <Button label="Create pie" onPress={save} disabled={!template} />
      <Button label="Cancel" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}

/* ---------------- weight an existing pie ---------------- */

function WeightEditor({ walletId, onClose }: { walletId: string; onClose: () => void }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();

  const wallet = app.data.wallets.find((w) => w.id === walletId);
  // The same set the pie screen shows: Stock holdings only. Listing an ETF here
  // would let the user "weight" something the pie then refuses to display.
  const holdings = useMemo(
    () => stockHoldingsForWallet(app.data, walletId),
    [app.data, walletId],
  );

  // The weights are held as strings so a half-typed figure ("7", "7.", "7.5")
  // survives being edited — parsing to a number on every keystroke would eat the
  // decimal point as the user types it.
  const [weights, setWeights] = useState<Record<string, string>>(() => {
    const even = evenSplit(holdings.length);
    const out: Record<string, string> = {};
    holdings.forEach((h, i) => {
      out[h.id] = String(h.targetWeight ?? even[i] ?? 0);
    });
    return out;
  });
  const [error, setError] = useState<string | null>(null);

  const values = holdings.map((h) => {
    const v = Number.parseFloat(weights[h.id] ?? '');
    return Number.isFinite(v) ? v : NaN;
  });
  const sum = values.some((v) => Number.isNaN(v)) ? NaN : targetsSum(values);
  const ok = !Number.isNaN(sum) && targetsBalanced(values);

  const save = () => {
    const parsed: Record<string, number> = {};
    for (const h of holdings) {
      const v = Number.parseFloat(weights[h.id] ?? '');
      if (!Number.isFinite(v) || v < 0) {
        setError('Every target weight must be a number, zero or more.');
        return;
      }
      parsed[h.id] = v;
    }
    const result = app.setPieTargets(parsed);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const evenOut = () => {
    const even = evenSplit(holdings.length);
    const next: Record<string, string> = {};
    holdings.forEach((h, i) => {
      next[h.id] = String(even[i]);
    });
    setWeights(next);
    setError(null);
  };

  if (!wallet) {
    return (
      <Sheet onClose={onClose} title="Pie">
        <Text style={{ color: p.text2, fontSize: type.body }}>That pie no longer exists.</Text>
        <Button label="Close" variant="ghost" onPress={onClose} />
      </Sheet>
    );
  }

  if (holdings.length === 0) {
    return (
      <Sheet onClose={onClose} title="Target weights">
        <Text style={{ color: p.text2, fontSize: type.body }}>
          This pie has no stock slices yet. A pie is a stock mix — add a Stock
          holding, then set what share each should be.
        </Text>
        <Button label="Add a holding" onPress={() => nav.push({ name: 'editHolding', id: 'new' })} />
        <Button label="Close" variant="ghost" onPress={onClose} />
      </Sheet>
    );
  }

  return (
    <Sheet
      onClose={onClose}
      title="Target weights"
      subtitle={`What each slice of ${wallet.name} is meant to be. They must add up to 100%.`}
    >
      {holdings.map((h) => (
        <Field key={h.id} label={`${h.symbol} · ${h.name}`}>
          <TextField
            value={weights[h.id] ?? ''}
            onChangeText={(v) => setWeights((prev) => ({ ...prev, [h.id]: v }))}
            keyboardType="decimal-pad"
            placeholder="0"
          />
        </Field>
      ))}

      {/* The running total, and whether it is a valid set. Shown always, not only
          on error: the sum is the thing the user is aiming at, so it belongs on
          screen while they type rather than in a message after they fail. */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingVertical: 16,
          borderTopWidth: 1,
          borderColor: p.border,
        }}
      >
        <Text style={{ color: p.text, fontSize: type.body, fontFamily: font.bold }}>Total</Text>
        <Text
          style={{
            color: Number.isNaN(sum) ? p.text2 : ok ? p.pos : p.neg,
            fontSize: type.body,
            fontFamily: font.bold,
          }}
        >
          {Number.isNaN(sum) ? '—' : `${sum}%`}
        </Text>
      </View>

      <Button label="Split evenly" variant="ghost" onPress={evenOut} />

      {error ? <Notice message={error} /> : null}
      {!ok && !error ? (
        <Notice message={`The weights add up to ${sum}%, not 100%. Adjust them, or split evenly.`} />
      ) : null}

      <Button label="Save weights" onPress={save} disabled={!ok} />
      <Button label="Cancel" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}
