/* Allfold — the invite link, on the goal or the debt it belongs to.

   One card for both, because a debt is a goal with terms on it: the same code,
   the same link, the same two buttons. What differs is the sentence above them —
   a debt is shared to be paid down together, not saved toward — and that is the
   only thing the card asks `goal.debt` about.

   The link carries the goal's own description (see `logic/invite.ts`), plus the
   terms when it is a debt, so the other phone can file a debt rather than a
   savings goal with the same name. No server is involved: the payload *is* the
   invitation.

   A goal shared before links existed has no code yet; the effect makes one once,
   rather than leaving a card with nothing in it. */

import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { font, metric, type } from './theme';
import { useTheme } from './ThemeProvider';
import { useT } from './useT';
import { Button } from './forms';
import { Card, SectionHead } from './components';
import { Text } from './Text';
import { inviteLink, inviteShortLink, type InviteGoal } from '../logic/invite';
import { canCopy, copyText, shareText } from './share';
import { useApp } from '../state/AppState';
import type { Goal } from '../types.ts';

/** What a link says about the thing being shared. */
export function invitePayload(goal: Goal, from: string): InviteGoal {
  return {
    name: goal.name,
    target: goal.target,
    currency: goal.currency,
    due: goal.due,
    from,
    ...(goal.emoji ? { emoji: goal.emoji } : {}),
    ...(goal.debt ? { debt: goal.debt } : {}),
  };
}

/** The working link for a goal or debt, or nothing while it has no code. */
export function inviteFor(goal: Goal, from: string): string | undefined {
  const code = goal.shared?.invite;
  return code ? inviteLink(code, invitePayload(goal, from)) : undefined;
}

export function InviteCard({ goal }: { goal: Goal }) {
  const app = useApp();
  const t = useT();
  const { palette: p } = useTheme();
  const [copied, setCopied] = useState(false);
  const code = goal.shared?.invite;
  const debt = !!goal.debt;

  useEffect(() => {
    if (goal.shared && !goal.shared.invite) app.ensureGoalInvite(goal.id);
  }, [app, goal.id, goal.shared]);

  if (!code) return null;

  const link = inviteLink(code, invitePayload(goal, app.settings.issuerName ?? ''));

  return (
    <>
      <SectionHead title={t(debt ? 'dl.invite' : 'gl.invite')} />
      <Card>
        <Text style={[s.sub, { color: p.text2 }]}>{t(debt ? 'dl.inviteSub' : 'gl.inviteSub')}</Text>
        <Text selectable style={[s.link, { color: p.text, borderColor: p.border, backgroundColor: p.surface2 }]}>
          {inviteShortLink(code)}
        </Text>
        <View style={s.actions}>
          {canCopy() ? (
            <View style={s.action}>
              <Button
                label={copied ? t('gl.copied') : t('gl.copyLink')}
                variant="ghost"
                onPress={() => {
                  void copyText(link).then((ok) => setCopied(ok));
                }}
              />
            </View>
          ) : null}
          <View style={s.action}>
            <Button label={t('gl.sendLink')} onPress={() => void shareText(link, goal.name)} />
          </View>
        </View>
      </Card>
    </>
  );
}

const s = StyleSheet.create({
  sub: { fontFamily: font.regular, fontSize: type.label, marginBottom: 12 },
  link: {
    fontFamily: font.regular,
    fontSize: type.label,
    borderWidth: 1,
    borderRadius: metric.radius,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  action: { flex: 1 },
});
