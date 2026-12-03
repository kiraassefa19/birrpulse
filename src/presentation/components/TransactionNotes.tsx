import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { MAX_NOTE, MAX_TAGS, parseTags, recentTags } from '@/application/annotations';
import { Transaction } from '@/domain/transaction';
import { Palette, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { OptionRow } from '../ui/OptionRow';
import { TextField } from '../ui/TextField';

interface Props {
  tx: Transaction;
  /** All transactions, for the quick-pick tags people already use. */
  transactions: readonly Transaction[];
  /** Saves for this one payment only; never closes the sheet. */
  onSave: (change: { note?: string | null; tags?: string[] }) => void;
}

/**
 * "Note & tags" for any payment. Empty, it is one compact row so the bucket choices stay in view; with something in it
 * (or once opened) it shows a note box and removable tag chips. The note is saved when the field is left, on Done, or
 * when the sheet goes away, never on every keystroke; a tag is saved the moment it is added or removed.
 */
export function TransactionNotes({ tx, transactions, onSave }: Props) {
  const { styles } = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(!!tx.note || (tx.tags?.length ?? 0) > 0);
  const [note, setNote] = useState(tx.note ?? '');
  const [tags, setTags] = useState<string[]>(tx.tags ?? []);
  const [typed, setTyped] = useState('');
  const [editingNote, setEditingNote] = useState(false);
  const saved = useRef(tx.note ?? '');
  const latest = useRef({ note, onSave });
  latest.current = { note, onSave };

  const saveNote = () => {
    const text = note.trim();
    if (text !== saved.current) {
      saved.current = text;
      onSave({ note: text || null });
    }
  };
  // Leaving the sheet by any route (a bucket choice, Close, Back) still keeps what was typed.
  useEffect(() => () => {
    const text = latest.current.note.trim();
    if (text !== saved.current) latest.current.onSave({ note: text || null });
  }, []);

  const picks = useMemo(() => recentTags(transactions, 12), [transactions]);
  const suggestions = picks.filter((t) => !tags.includes(t)).slice(0, 6);
  const full = tags.length >= MAX_TAGS;

  const changeTags = (next: string[]) => {
    setTags(next);
    onSave({ tags: next });
  };
  const addTyped = (text = typed) => {
    const added = parseTags(text);
    setTyped('');
    if (added.length === 0) return;
    const next = [...new Set([...tags, ...added])].slice(0, MAX_TAGS);
    if (next.length !== tags.length) changeTags(next);
  };

  if (!open) {
    return (
      <OptionRow
        title="Add a note or tag"
        subtitle="Remember what it was for, find it later"
        selected={false}
        mark="none"
        leading={<Icon name="tag" size={20} color="muted" />}
        trailing={<Icon name="chevronRight" size={18} color="muted" />}
        onPress={() => setOpen(true)}
      />
    );
  }

  return (
    <View style={styles.wrap}>
      <TextField
        label="Note"
        value={note}
        onChangeText={(t) => setNote(t.slice(0, MAX_NOTE))}
        onFocus={() => setEditingNote(true)}
        onBlur={() => { setEditingNote(false); saveNote(); }}
        placeholder="What was it for?"
        multiline
        maxLength={MAX_NOTE}
        autoCapitalize="sentences"
      />
      {(editingNote || note.length >= MAX_NOTE - 40) && (
        <View style={styles.noteFoot}>
          {note.length >= MAX_NOTE - 40 ? <AppText variant="caption" color={note.length >= MAX_NOTE ? 'expense' : 'muted'} style={styles.counter}>{note.length}/{MAX_NOTE}</AppText> : <View style={styles.counter} />}
          {editingNote && <Button title="Done" icon="check" variant="secondary" onPress={() => Keyboard.dismiss()} />}
        </View>
      )}

      {tags.length > 0 && (
        <View style={styles.chips}>
          {tags.map((t) => <Chip key={t} icon="close" label={`#${t}`} selected accessibilityPrefix="Remove tag" onPress={() => changeTags(tags.filter((x) => x !== t))} />)}
        </View>
      )}
      {full ? (
        <AppText variant="caption" color="muted">Up to {MAX_TAGS} tags. Remove one to add another.</AppText>
      ) : (
        <TextField
          label="Add tags"
          value={typed}
          onChangeText={(t) => (/[,;\n]/.test(t) ? addTyped(t) : setTyped(t))}
          onSubmitEditing={() => addTyped()}
          onBlur={() => addTyped()}
          placeholder="wedding, mum, #gift"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          submitBehavior="submit"
          maxLength={60}
        />
      )}
      {!full && suggestions.length > 0 && (
        <View style={styles.chips}>
          {suggestions.map((t) => <Chip key={t} icon="plus" label={`#${t}`} accessibilityPrefix="Add tag" onPress={() => addTyped(t)} />)}
        </View>
      )}
    </View>
  );
}

const makeStyles = (_colors: Palette) =>
  StyleSheet.create({
    wrap: { gap: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    noteFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    counter: { flex: 1, minWidth: 0 },
  });
