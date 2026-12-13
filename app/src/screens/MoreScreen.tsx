/* Allfold — More.

   The fifth tab is a short list of names, and each one opens the page that holds
   everything for it: Goals, Invoices, Settings. It replaced the Settings tab,
   which was already an index — a second index inside it would be a page of
   doors to doors.

   The rows carry no sub-text on purpose. The page behind each one says what is
   in it; a sentence on the row would restate the destination. */

import { Card } from '../ui/components';
import { ReadOnlyRow, SettingsPage } from '../ui/settingsRows';
import { useNav } from '../state/nav';
import { useT } from '../ui/useT';

export function MoreScreen() {
  const t = useT();
  const nav = useNav();

  return (
    <SettingsPage>
      <Card>
        <ReadOnlyRow
          icon="target"
          title={t('more.goals')}
          onPress={() => nav.push({ name: 'goals', id: '' })}
        />
        <ReadOnlyRow
          icon="invoice"
          title={t('more.invoices')}
          onPress={() => nav.push({ name: 'invoices', id: '' })}
        />
        <ReadOnlyRow
          icon="settings"
          title={t('more.settings')}
          last
          onPress={() => nav.push({ name: 'settings', id: '' })}
        />
      </Card>
    </SettingsPage>
  );
}
