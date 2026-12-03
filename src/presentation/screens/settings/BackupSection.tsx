import { useMemo, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { BackupContents, parseBackup, tooBigToShare } from '@/application/backup';
import { madeOn, summaryLines } from '@/application/backup-form';
import { fmtDate } from '@/application/dates';
import { Palette, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { TextField } from '../../ui/TextField';
import { Block, SwitchRow } from './parts';
import { SettingsData } from './types';

type Props = { isDemo: boolean } & Pick<SettingsData, 'onBackup' | 'onRestore'>;

/** Hands the backup text to Android's share sheet, like the CSV export. Resolves false when it could not be shared. */
async function shareBackup(text: string): Promise<boolean> {
  try {
    await Share.share({ title: 'BirrPulse backup', message: text });
    return true;
  } catch {
    return false;
  }
}

/** "Backup & restore": save everything as text you keep yourself, and paste it back to restore. Nothing leaves the phone unless the user shares it. */
export function BackupSection({ isDemo, onBackup, onRestore }: Props) {
  const { styles } = useThemedStyles(makeStyles);
  const [withMessages, setWithMessages] = useState(false);
  const [note, setNote] = useState<'big' | 'failed' | null>(null);
  const [restoring, setRestoring] = useState(false);

  const save = async () => {
    setNote(null);
    const text = onBackup(withMessages);
    if (withMessages && tooBigToShare(text)) return setNote('big');
    if (!(await shareBackup(text))) setNote('failed');
  };

  return (
    <>
      <Block title="Backup & restore" info={{ title: 'Backup & restore', text: ['A backup is one piece of text with your settings, buckets, bills, equbs, goals and every choice you made by hand. Keep it anywhere you like: a note to yourself, a chat or a drive.', 'BirrPulse sends nothing anywhere. To restore on this or another phone, paste the text back in. Saved messages are optional because they are read again from your inbox, and they make the backup much bigger.'] }}>
        {isDemo ? (
          <AppText variant="caption" color="muted">Backup is for your real data. It works once SMS access is on.</AppText>
        ) : (
          <>
            <SwitchRow title="Include saved messages" subtitle={withMessages ? 'Bigger, but keeps your history' : 'Off keeps the backup small'} icon="message" value={withMessages} onValueChange={(v) => { setWithMessages(v); setNote(null); }} />
            {note === 'big' && (
              <View style={styles.note} accessibilityLiveRegion="polite">
                <AppText variant="caption" color="warning">This backup is too big to share reliably. Leave the messages out.</AppText>
                <Button title="Leave messages out" variant="secondary" onPress={() => { setWithMessages(false); setNote(null); }} />
              </View>
            )}
            {note === 'failed' && <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">The backup could not be shared. Try again, or leave the messages out.</AppText>}
          </>
        )}
        <Button title="Save a backup" icon="download" variant="secondary" onPress={save} disabled={isDemo} />
        <Button title="Restore from a backup" icon="undo" variant="secondary" onPress={() => setRestoring(true)} disabled={isDemo} />
      </Block>
      <RestoreSheet visible={restoring} onClose={() => setRestoring(false)} onRestore={onRestore} onBackup={onBackup} />
    </>
  );
}

function RestoreSheet({ visible, onClose, onRestore, onBackup }: { visible: boolean; onClose: () => void } & Pick<SettingsData, 'onRestore' | 'onBackup'>) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [text, setText] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const parsed = useMemo(() => (text.trim() === '' ? null : parseBackup(text)), [text]);

  const close = () => {
    if (busy) return;
    setText('');
    setConfirming(false);
    setDone(false);
    setFailed(false);
    onClose();
  };
  const restore = async (contents: BackupContents) => {
    setBusy(true);
    setFailed(false);
    try {
      await onRestore(contents);
      setDone(true);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  if (done) {
    return (
      <Sheet visible={visible} onClose={close} title="Restored" footer={<Button title="Done" icon="check" onPress={close} />}>
        <View style={styles.row}>
          <Icon name="check" size={22} color={colors.accent} strokeWidth={2.6} />
          <AppText variant="body" style={styles.grow}>Your backup is back in place.</AppText>
        </View>
      </Sheet>
    );
  }

  const ok = parsed?.ok ? parsed : null;
  return (
    <Sheet
      visible={visible}
      onClose={close}
      title="Restore from a backup"
      footer={
        confirming && ok ? (
          <>
            <Button title={busy ? 'Restoring…' : 'Yes, replace my data'} icon="check" onPress={() => restore(ok.contents)} loading={busy} />
            <Button title="Go back" variant="ghost" onPress={() => setConfirming(false)} disabled={busy} />
          </>
        ) : (
          <Button title="Restore this backup" onPress={() => setConfirming(true)} disabled={!ok} />
        )
      }
    >
      {!confirming && (
        <TextField
          label="Backup text"
          value={text}
          onChangeText={setText}
          multiline
          numberOfLines={6}
          placeholder="Paste the whole backup here"
          autoCapitalize="none"
          autoCorrect={false}
          error={parsed && !parsed.ok ? parsed.error : undefined}
          info={{ title: 'Backup text', text: 'Paste all of the text you saved, from the first { to the last }. Anything that is not a whole BirrPulse backup is refused, so your current data is never half replaced.' }}
        />
      )}
      {ok && (
        <Card tone="inset" padding="md">
          <View style={styles.list}>
            <AppText variant="subtitle">This backup has</AppText>
            {summaryLines(ok.summary).map((line) => <AppText key={line} variant="body" color="muted">{line}</AppText>)}
            {ok.summary.createdAt && <AppText variant="caption" color="muted">{madeOn(ok.summary, (d) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' }))}</AppText>}
          </View>
        </Card>
      )}
      {confirming && ok && (
        <Card tone="warning" padding="md">
          <View style={styles.list}>
            <AppText variant="subtitle">Replace your data?</AppText>
            <AppText variant="body">Your settings and every sorting choice are replaced. The saved messages are added to yours.</AppText>
            <AppText variant="body">This cannot be undone.</AppText>
            <BackupFirst onBackup={onBackup} />
          </View>
        </Card>
      )}
      {failed && <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">The restore did not finish. Try again.</AppText>}
    </Sheet>
  );
}

/** Takes a backup of what is on the phone now, so a restore can be taken back by restoring that. */
function BackupFirst({ onBackup }: Pick<SettingsData, 'onBackup'>) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Button title="Save a backup of my current data first" icon="download" variant="secondary" onPress={async () => setFailed(!(await shareBackup(onBackup(false))))} />
      {failed && <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">The backup could not be shared.</AppText>}
    </>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    note: { gap: spacing.sm },
    list: { gap: spacing.xs },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    grow: { flex: 1, minWidth: 0 },
  });
