/* Allfold — where a notice should take the user.

   A notification is opened from the phone's notification bar, not from inside
   the app, so the app has to know what the notice was *about* to land on it.
   The route therefore travels with the notice as a short string (`budget:b1`),
   never as a title the app would have to guess from: "Food is over budget"
   names a category, and two budgets can share one.

   Pure and navigation-free on purpose — the shape of a route is a fact about
   the notice, and `ui/noticeTaps.ts` is what turns it into a pushed screen. */

export type NoticeTargetKind = 'budget' | 'planned' | 'goal' | 'holding';

export interface NoticeTarget {
  kind: NoticeTargetKind;
  id: string;
}

const KINDS: readonly NoticeTargetKind[] = ['budget', 'planned', 'goal', 'holding'];

/** The route a notice carries. */
export function noticeRoute(kind: NoticeTargetKind, id: string): string {
  return `${kind}:${id}`;
}

/** Read one back. Anything malformed, or of a kind this build does not know,
    resolves to `undefined` — a notice from a newer version opens the app rather
    than a broken screen. An id may itself contain a colon, so only the first one
    splits. */
export function parseNoticeRoute(route: string | undefined | null): NoticeTarget | undefined {
  if (!route) return undefined;
  const at = route.indexOf(':');
  if (at < 1) return undefined;
  const kind = route.slice(0, at);
  const id = route.slice(at + 1);
  if (!id || !KINDS.includes(kind as NoticeTargetKind)) return undefined;
  return { kind: kind as NoticeTargetKind, id };
}
