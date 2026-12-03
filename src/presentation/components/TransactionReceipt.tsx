import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { receiptUri, pickReceipt, removeReceipt } from '@/infrastructure/storage/receipts';
import { Transaction } from '@/domain/transaction';
import { haptic } from '../haptics';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { OptionRow } from '../ui/OptionRow';
import { Sheet } from '../ui/Sheet';

interface Props {
  tx: Transaction;
  /** Saves the photo's file name, or null when it is removed. Never closes the sheet. */
  onSave: (photo: string | null) => void;
}

/**
 * A receipt photo for one payment. Choosing one copies it into the app's private folder (no permission needed); the
 * thumbnail opens a larger view, and Replace and Remove sit beside it. Removing asks first and deletes the file.
 */
export function TransactionReceipt({ tx, onSave }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { height } = useWindowDimensions();
  const [photo, setPhoto] = useState<string | undefined>(tx.photo);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [broken, setBroken] = useState(false);
  const [big, setBig] = useState(false);

  const choose = async () => {
    if (busy) return;
    haptic.select();
    setBusy(true);
    setProblem(undefined);
    try {
      const name = await pickReceipt(tx.id);
      if (name) {
        const old = photo;
        setPhoto(name);
        setBroken(false);
        onSave(name);
        if (old) await removeReceipt(old);
      }
    } catch {
      setProblem('Could not add the photo. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  const remove = () => Alert.alert('Remove this receipt photo?', 'The photo is deleted from BirrPulse. Your original stays in your gallery.', [
    { text: 'Keep', style: 'cancel' },
    {
      text: 'Remove',
      style: 'destructive',
      onPress: async () => {
        const old = photo;
        setPhoto(undefined);
        setBig(false);
        onSave(null);
        if (old) await removeReceipt(old);
      },
    },
  ]);

  if (!photo) {
    return (
      <View style={styles.stack}>
        <OptionRow
          title={busy ? 'Opening your photos…' : 'Add receipt photo'}
          subtitle="Kept on this phone only"
          selected={false}
          mark="none"
          leading={busy ? <ActivityIndicator color={colors.muted} /> : <Icon name="camera" size={20} color="muted" />}
          trailing={busy ? undefined : <Icon name="chevronRight" size={18} color="muted" />}
          onPress={choose}
        />
        {problem && <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">{problem}</AppText>}
      </View>
    );
  }

  const uri = receiptUri(photo);
  return (
    <View style={styles.stack}>
      <View style={styles.row}>
        <Pressable onPress={() => setBig(true)} accessibilityRole="button" accessibilityLabel="Receipt photo. Tap to enlarge" style={[styles.thumb, { backgroundColor: colors.surfaceAlt }]}>
          {broken ? <Icon name="image" size={28} color="muted" /> : <Image source={{ uri }} style={styles.fill} resizeMode="cover" onError={() => setBroken(true)} accessibilityIgnoresInvertColors />}
        </Pressable>
        <View style={styles.side}>
          <AppText variant="subtitle" numberOfLines={2}>{broken ? 'Photo not found' : 'Receipt photo'}</AppText>
          <View style={styles.actions}>
            <View style={styles.action}><Button title={busy ? 'Opening…' : 'Replace'} icon="camera" variant="secondary" loading={busy} onPress={choose} /></View>
            <View style={styles.action}><Button title="Remove" icon="trash" variant="ghost" disabled={busy} onPress={remove} /></View>
          </View>
        </View>
      </View>
      {problem && <AppText variant="caption" color="expense" accessibilityLiveRegion="polite">{problem}</AppText>}
      <Sheet visible={big} onClose={() => setBig(false)} title="Receipt photo">
        {broken ? <AppText variant="body" color="muted">This photo is no longer on the phone. Replace it or remove it.</AppText> : <Image source={{ uri }} style={[styles.big, { height: Math.round(height * 0.6) }]} resizeMode="contain" accessibilityLabel="Receipt photo, enlarged" onError={() => setBroken(true)} accessibilityIgnoresInvertColors />}
      </Sheet>
    </View>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    stack: { gap: spacing.sm },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    thumb: { width: 88, height: 88, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    fill: { width: '100%', height: '100%' },
    side: { flex: 1, minWidth: 0, gap: spacing.sm },
    actions: { gap: spacing.xs },
    action: { alignSelf: 'stretch' },
    big: { width: '100%', borderRadius: radius.md },
  });
