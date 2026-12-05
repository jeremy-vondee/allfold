/* Allfold — how large amounts are written.

   A display choice, and a real one: an exact figure is what a ledger is for, and
   a shortened one is what fits on a phone. It shortens only from 10,000 up, and
   a figure too wide for its space is shortened whatever this says — a clipped
   number is worse than a short one. */

import { Card } from '../ui/components';
import { useApp } from '../state/AppState';
import { SettingsPage, ToggleRow } from '../ui/settingsRows';

export function ShortNumbersScreen() {
  const app = useApp();
  return (
    <SettingsPage>
      <Card>
        <ToggleRow
          title="Shorten figures"
          sub="Shorten the length of your figures: 24.5m rather than 24,479,442.31. Amounts under 10,000 stay exact."
          value={app.settings.shortNumbers}
          onChange={(v) => app.setSetting('shortNumbers', v)}
          last
        />
      </Card>
    </SettingsPage>
  );
}
