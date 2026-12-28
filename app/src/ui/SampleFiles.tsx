/* Allfold — the sample files, as UI.

   The import samples are the app's way of answering "what does a file in this
   format even look like?" before the user commits a real one. They are shown in
   two places — the import screen, where they belong, and the Wallets home screen
   while the ledger is still empty, so a first-time user has something to try
   without hunting through Settings. The list and the download wiring live here
   once, so the two places cannot drift.

   The samples themselves are built in `logic/samples.ts`; this file only turns
   them into rows and buttons. */

import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { type } from './theme';
import { useTheme } from './ThemeProvider';
import { Card } from './components';
import { Button } from './forms';
import { saveFile } from './download';
import { Text } from './Text';
import { importSamples, sampleMime, type SampleFile } from '../logic/samples';

/** The import samples, built once on mount and held.

    Building them is async — the workbook deflates its own parts — so the list
    starts empty and fills in. A sample that fails to build is not worth a screen
    error: the list is simply shorter. */
export function useImportSamples(): SampleFile[] {
  const [samples, setSamples] = useState<SampleFile[]>([]);
  useEffect(() => {
    let live = true;
    importSamples()
      .then((s) => { if (live) setSamples(s); })
      .catch(() => { /* a sample failing to build is not worth a screen error */ });
    return () => { live = false; };
  }, []);
  return samples;
}

/** One sample: its name, what it is, and a Download link.

    Returns false from `saveFile` on native, where there is no download; the
    caller decides what to say. */
export function SampleDownloadRow({ sample, onUnavailable }: {
  sample: SampleFile;
  onUnavailable?: () => void;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.row, { borderBottomColor: p.border }]}>
      <View style={s.meta}>
        <Text style={[s.name, { color: p.text }]}>{sample.name}</Text>
        <Text style={[s.desc, { color: p.text2 }]}>{sample.description}</Text>
      </View>
      <Pressable
        onPress={() => {
          if (!saveFile(sample.name, sample.bytes, sampleMime(sample.format))) onUnavailable?.();
        }}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Download ${sample.name}`}
      >
        <Text style={{ color: p.accent, fontSize: type.label }}>Download</Text>
      </Pressable>
    </View>
  );
}

/** The whole sample-files card, for a screen that is not the import screen.

    Offered to a first-time user on an empty ledger: download a small file in any
    format Allfold reads, then bring it in through Import to see the feature work
    before committing a real export. The button is the second half of "download
    and try" — the download alone leaves the user with a file and no next step. */
export function TrySampleCard({ onOpenImport }: { onOpenImport: () => void }) {
  const { palette: p } = useTheme();
  const samples = useImportSamples();
  const [error, setError] = useState<string | null>(null);

  if (samples.length === 0) return null;

  return (
    <Card>
      <Text style={[s.title, { color: p.text }]}>Try a sample file</Text>
      <Text style={[s.blurb, { color: p.text2 }]}>
        Download a small example in any format Allfold reads, then open Import and add it back to
        see how the feature works. Nothing here touches your own money.
      </Text>
      <View style={{ marginTop: 8 }}>
        {samples.map((sample) => (
          <SampleDownloadRow
            key={sample.format}
            sample={sample}
            onUnavailable={() => setError('Saving a file needs the web build — file access arrives with the native build.')}
          />
        ))}
      </View>
      {error ? (
        <Text style={[s.error, { color: p.neg }]}>{error}</Text>
      ) : null}
      <View style={{ marginTop: 16 }}>
        <Button label="Open Import" variant="ghost" onPress={onOpenImport} />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  title: { fontSize: type.body },
  blurb: { fontSize: type.label, lineHeight: 18, marginTop: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16, borderBottomWidth: 1 },
  meta: { flex: 1 },
  name: { fontSize: type.label },
  desc: { fontSize: type.tiny, lineHeight: 16, marginTop: 2 },
  error: { fontSize: type.tiny, lineHeight: 16, marginTop: 8 },
});
