/* Allfold — getting data in, out, and starting over.

   Import and export open their own pages; the two destructive rows live here,
   side by side so the difference is plain: Clear all data leaves an empty app,
   Reset to demo data puts the sample back. Neither is undoable, so each asks
   first. */

import { Card, SectionHead } from '../ui/components';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { DangerRow, ReadOnlyRow, SettingsPage } from '../ui/settingsRows';

export function DataScreen() {
  const app = useApp();
  const nav = useNav();

  return (
    <SettingsPage>
      <Card>
        <ReadOnlyRow
          title="Import from another app"
          sub="Wallet by BudgetBakers, Money Manager, CSV, QIF, OFX, Excel, JSON"
          action="Open"
          onPress={() => nav.push({ name: 'import', id: '' })}
        />
        <ReadOnlyRow
          title="Export & backup"
          sub="Save everything to a file, or restore one"
          action="Open"
          onPress={() => nav.push({ name: 'backup', id: '' })}
        />
        <ReadOnlyRow title="Sync" sub="Automatic · end-to-end encrypted" action="Not built" last />
      </Card>

      <SectionHead title="START OVER" />
      <Card>
        <DangerRow
          title="Clear all data"
          sub="Removes every wallet, account, holding and entry, leaving an empty app with just your primary currency. This cannot be undone."
          confirmLabel="Yes, clear everything"
          done="All data cleared"
          onConfirm={app.startEmpty}
        />
        <DangerRow
          title="Reset to demo data"
          sub="Replaces everything on this device with the sample dataset. Your entries are lost, and there is no undo."
          confirmLabel="Yes, replace with the sample"
          done="Sample data restored"
          onConfirm={app.resetData}
        />
      </Card>
    </SettingsPage>
  );
}
