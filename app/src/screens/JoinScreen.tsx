/* Allfold — what an invite link opens.

   Two states in one screen, because they are the same question asked twice: a
   link that arrived with its description shows the invitation, and anything else
   asks for the link. The description travels *in* the link (see `logic/invite.ts`),
   so this screen needs no server and works on a phone with no signal — the person
   can read what they are joining before they decide.

   Joining creates the goal here, from the link's own fields, and records the
   sender as the one other person. What it does not do is invent the sender's
   contributions: those live on their phone until sync is on, so this screen says
   what it knows and no more. */

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { readInviteLink } from '../logic/invite';
import { prettyDay } from '../logic/budgetPause';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useT } from '../ui/useT';
import { useTheme } from '../ui/ThemeProvider';
import { Card, Hero, HeroLabel } from '../ui/components';
import { Button, Field, TextField } from '../ui/forms';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Text } from '../ui/Text';
import { figure, HERO_ROOM } from '../logic/money';
import { font, HERO_INK, metric, type } from '../ui/theme';

export function JoinScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const t = useT();
  const { palette: p } = useTheme();
  const [text, setText] = useState(id);
  const [error, setError] = useState('');

  const invite = readInviteLink(text);
  const goal = invite?.goal;

  const join = () => {
    if (!invite) {
      setError(t('gl.joinBad'));
      return;
    }
    /* An invite from someone who never set a name still came from *someone*, and
       the goal's People list saying "Nobody has joined yet" to the person who
       just joined reads as though the invite did not work. The generic word is
       taken here, where the language is known. */
    const sender = invite.goal.from || t('gl.joinSomeone');
    const result = app.joinGoal({ ...invite, goal: { ...invite.goal, from: sender } });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    /* Land on the goal that was just joined. `back` put the user on whatever was
       behind the invitation — for a link opened from outside the app, the Wallets
       tab — so the one thing they came for was the one thing they did not see. */
    const joined = result.data.goals.find((g) => g.shared?.invite === invite.code);
    if (joined) nav.replace({ name: 'goal', id: joined.id });
    else nav.back();
  };

  return (
    <PullToRefresh
      onRefresh={app.refreshAll}
      style={[s.screen, { backgroundColor: p.bg }]}
      contentContainerStyle={s.content}
    >
      {goal ? (
        <>
          <Hero>
            <HeroLabel>{t('gl.joinInvited', { name: goal.from || t('gl.joinSomeone') })}</HeroLabel>
            <Text style={[s.heroName, { color: HERO_INK }]}>{goal.name}</Text>
            <Text style={[s.heroSub, { color: HERO_INK }]}>
              {t('gl.joinTarget', {
                amount: figure(goal.target, goal.currency, HERO_ROOM),
                date: prettyDay(goal.due),
              })}
            </Text>
          </Hero>

          <Card>
            <Text style={[s.privacy, { color: p.text2 }]}>{t('gl.joinPrivacy')}</Text>
            {error ? <Text style={[s.error, { color: p.neg }]}>{error}</Text> : null}
            <Button label={t('gl.joinCta')} onPress={join} />
            <View style={{ height: 8 }} />
            <Button label={t('gl.joinNotNow')} variant="ghost" onPress={() => nav.back()} />
          </Card>
        </>
      ) : (
        <Card>
          {/* No title here: the app bar already names the screen, and a card that
              repeats it reads as two headings for one thing. */}
          <Text style={[s.sub, { color: p.text2 }]}>{t('gl.joinSub')}</Text>
          <Field label={t('gl.joinPaste')} error={error || undefined}>
            <TextField
              value={text}
              onChangeText={(v) => {
                setText(v);
                setError('');
              }}
              placeholder="https://allfold.app/#/join/…"
              autoCapitalize="none"
            />
          </Field>
          <Button label={t('gl.joinCta')} onPress={join} disabled={!invite} hint={t('gl.joinBad')} />
        </Card>
      )}
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: metric.pad, paddingBottom: 160, gap: 12 },
  sub: { fontFamily: font.regular, fontSize: type.label, marginBottom: 14 },
  privacy: { fontFamily: font.regular, fontSize: type.label, marginBottom: 14 },
  error: { fontFamily: font.medium, fontSize: type.label, marginBottom: 10 },
  heroName: { fontFamily: font.bold, fontSize: type.title, letterSpacing: -0.4, marginTop: 8 },
  heroSub: { fontFamily: font.medium, fontSize: type.body, marginTop: 6, opacity: 0.85 },
});
