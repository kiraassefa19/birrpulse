import { useState } from 'react';
import { Alert, Share, StyleSheet, Switch, View } from 'react-native';
import { BUNDLED_LOGO_IDS } from '@/application/bank-logo-ids.generated';
import { bankKeyOf } from '@/domain/known-banks';
import { summarizeHealth } from '@/application/bank-health';
import { DiscoveredSender } from '@/application/discover-senders';
import { BANK_PRESETS, coveredBy, newProviderId, presetFor, ProviderConfig, senderMatches } from '@/domain/providers';
import { BankTile } from '../../components/BankTile';
import { TeachSheet } from '../../components/TeachSheet';
import { pickBankImage, removeBankImage } from '@/infrastructure/widget/bank-images';
import { Palette, radius, spacing, useThemedStyles } from '../../theme';
import { AppText } from '../../ui/AppText';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { IconButton } from '../../ui/IconButton';
import { InfoButton } from '../../ui/InfoButton';
import { Sheet } from '../../ui/Sheet';
import { Group, ListRow } from '../../ui/ListRow';
import { TextField } from '../../ui/TextField';
import { Block, Page, Wrap } from './parts';
import { PageProps, SettingsData } from './types';

type Props = PageProps & Pick<SettingsData, 'onDiscover' | 'onCollectSamples' | 'diagnostics' | 'messages'>;

export function BanksPage({ settings, onChange, onBack, isDemo, onDiscover, onCollectSamples, diagnostics, messages }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [bankName, setBankName] = useState('');
  const [bankSender, setBankSender] = useState('');
  const [found, setFound] = useState<DiscoveredSender[] | null>(null);
  const [finding, setFinding] = useState(false);
  const [findError, setFindError] = useState<string>();
  const [sampling, setSampling] = useState<string>();
  const [sampleNote, setSampleNote] = useState<string>();
  const [openId, setOpenId] = useState<string | null>(null);
  const [sendersText, setSendersText] = useState('');
  const [imageNote, setImageNote] = useState<string>();
  const [teaching, setTeaching] = useState<ProviderConfig | null>(null);

  const active = settings.providers.filter((p) => p.enabled).length;
  const healthOf = (id: string) => diagnostics.banks.find((b) => b.providerId === id);
  const overall = summarizeHealth(diagnostics.banks);
  const pct = (rate: number) => Math.floor(rate * 100);
  // Banks that need a look come first, then the rest in their usual order.
  const ordered = [...settings.providers].sort((x, y) => Number((healthOf(y.id)?.rate ?? 1) < 0.8) - Number((healthOf(x.id)?.rate ?? 1) < 0.8));
  const open = settings.providers.find((p) => p.id === openId);
  const openHealth = open ? healthOf(open.id) : undefined;
  const openSheet = (p: ProviderConfig) => {
    setOpenId(p.id);
    setSendersText(p.senders.join(', '));
    setSampleNote(undefined);
    setImageNote(undefined);
  };
  const choosePicture = async (p: ProviderConfig) => {
    setImageNote(undefined);
    try {
      const name = await pickBankImage(p.id);
      if (!name) return;
      if (p.image) await removeBankImage(p.image);
      setProvider(p.id, { image: name, useInitials: undefined });
    } catch (e) {
      setImageNote(e instanceof Error ? e.message : 'Could not use that picture');
    }
  };
  // Back to what ships with the app: the bank's logo if there is one, otherwise the initials tile.
  const useShipped = async (p: ProviderConfig) => {
    if (p.image) await removeBankImage(p.image);
    setProvider(p.id, { image: undefined, useInitials: undefined });
  };
  const useInitialsTile = async (p: ProviderConfig) => {
    if (p.image) await removeBankImage(p.image);
    setProvider(p.id, { image: undefined, useInitials: BUNDLED_LOGO_IDS.includes(bankKeyOf(p) ?? '') ? true : undefined });
  };
  // Payment messages the app could not read, for the bank being looked at, so the person can teach it one.
  const unreadFor = (p: ProviderConfig) => {
    const ids = new Set(diagnostics.unreadPayments);
    return messages.filter((m) => ids.has(m.id) && senderMatches(m.sender, p.senders)).sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime());
  };
  const taughtFor = (p: ProviderConfig) => settings.taught.filter((t) => t.provider === p.id);
  const hasLogo = !!open && BUNDLED_LOGO_IDS.includes(bankKeyOf(open) ?? '');
  const picture: 'LOGO' | 'PICTURE' | 'INITIALS' = open?.image ? 'PICTURE' : hasLogo && !open?.useInitials ? 'LOGO' : 'INITIALS';
  const newSenders = sendersText.split(',').map((s) => s.trim()).filter(Boolean);
  const clashes = open && newSenders.length > 0 ? settings.providers.some((x) => x.id !== open.id && coveredBy(newSenders, [x])) : false;
  const setProvider = (id: string, change: Partial<ProviderConfig>) => onChange({ ...settings, providers: settings.providers.map((p) => (p.id === id ? { ...p, ...change } : p)) });
  // A sender some bank already covers is never added twice; it just switches that bank on.
  const addProvider = (label: string, senders: string[]) => {
    const existing = coveredBy(senders, settings.providers);
    if (existing) {
      if (!existing.enabled) setProvider(existing.id, { enabled: true });
      return;
    }
    addNew(label, senders);
  };
  const addNew = (label: string, senders: string[]) => onChange({ ...settings, providers: [...settings.providers, { id: newProviderId(label, settings.providers), label, senders, enabled: true, builtin: false }] });

  const find = async () => {
    setFinding(true);
    setFindError(undefined);
    try {
      setFound(await onDiscover());
    } catch (e) {
      setFindError(e instanceof Error ? e.message : 'Could not read messages');
    } finally {
      setFinding(false);
    }
  };

  const shareSamples = async (p: ProviderConfig) => {
    setSampling(p.id);
    setSampleNote(undefined);
    try {
      const report = await onCollectSamples(p);
      if (!report) setSampleNote(`No messages from ${p.label} in the last ${settings.scanDays} days.`);
      else await Share.share({ message: report });
    } catch (e) {
      setSampleNote(e instanceof Error ? e.message : 'Could not collect messages');
    } finally {
      setSampling(undefined);
    }
  };

  const unaddedPresets = BANK_PRESETS.filter((b) => !settings.providers.some((p) => senderMatches(b.senders[0]!, p.senders) || p.senders.some((x) => senderMatches(x, b.senders))));
  const senders = bankSender.split(',').map((s) => s.trim()).filter(Boolean);
  const clash = senders.length > 0 ? coveredBy(senders, settings.providers) : undefined;
  const canAdd = bankName.trim().length > 0 && senders.length > 0 && !clash;

  return (
    <Page
      title="Banks & wallets"
      subtitle={`${active} of ${settings.providers.length} active`}
      onBack={onBack}
      info={{ title: 'Banks & wallets', text: 'BirrPulse reads text messages from the banks you switch on here. A bank is recognised by its sender name, ignoring capitals, spaces and dashes, so "Awash" also finds "AWASH-BANK".' }}
    >
      {overall.moneyMessages > 0 && (
        <Card tone={overall.attention.length > 0 ? 'warning' : 'accent'} padding="md">
          <View style={styles.summary}>
            <View style={styles.summaryHead}>
              <Icon name={overall.attention.length > 0 ? 'alert' : 'check'} size={22} color={overall.attention.length > 0 ? colors.warning : colors.accent} strokeWidth={2.4} />
              <View style={styles.summaryText}>
                <AppText variant="subtitle" numberOfLines={2}>{pct(overall.rate)}% of payment messages read</AppText>
                <AppText variant="caption" color="muted" numberOfLines={2}>
                  {overall.understood.toLocaleString()} of {overall.moneyMessages.toLocaleString()}{overall.notices > 0 ? ` · ${overall.notices.toLocaleString()} codes and promotions skipped` : ''}
                </AppText>
              </View>
            </View>
            <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel={`${pct(overall.rate)} percent of payment messages read`}>
              <View style={[styles.fill, { width: `${pct(overall.rate)}%`, backgroundColor: overall.attention.length > 0 ? colors.warning : colors.accent }]} />
            </View>
            {overall.attention.length > 0 && <AppText variant="caption" color="muted">{overall.attention.map((b) => b.label).join(', ')} {overall.attention.length === 1 ? 'needs' : 'need'} a look. Open it to share samples.</AppText>}
          </View>
        </Card>
      )}

      <Group>
        {ordered.map((p) => {
          const h = healthOf(p.id);
          return (
            <ListRow
              key={p.id}
              leading={<BankTile providerId={p.id} size={40} radius={12} />}
              tone={h && h.moneyMessages > 0 && h.rate < 0.8 ? 'warning' : 'default'}
              title={p.label}
              subtitle={p.enabled ? (h && h.moneyMessages > 0 ? `${h.understood.toLocaleString()} of ${h.moneyMessages.toLocaleString()} payment messages read${unreadFor(p).length > 0 ? ' · tap to teach the rest' : ''}` : p.note ?? `Sender: ${p.senders.join(', ')}`) : 'Off'}
              subtitleLines={3}
              value={p.enabled && h && h.moneyMessages > 0 ? `${pct(h.rate)}%` : undefined}
              trailing={<Switch value={p.enabled} onValueChange={(enabled) => setProvider(p.id, { enabled })} trackColor={{ true: colors.accent, false: colors.surfaceHigh }} thumbColor={colors.surface} accessibilityLabel={`${p.label} on or off`} />}
              onPress={() => openSheet(p)}
              accessibilityHint="Opens details for this bank"
            />
          );
        })}
      </Group>

      <Block title="Find my banks" info={{ title: 'Find my banks', text: 'Looks through your messages for senders that report money in or out, so you do not have to guess a sender name. Only senders with payment-like messages are listed.' }}>
        <Button title={finding ? 'Looking…' : found ? 'Scan again' : 'Scan my messages'} icon="search" variant="secondary" onPress={find} loading={finding} disabled={isDemo} />
        {findError && <AppText variant="caption" color="expense">{findError}</AppText>}
        {found && found.length === 0 && <AppText variant="caption" color="muted">No other senders with payment messages in the last {settings.scanDays} days.</AppText>}
        {found?.map((f) => {
          const preset = presetFor(f.sender);
          return (
            <View key={f.sender} style={styles.found}>
              <View style={styles.foundText}>
                <AppText variant="subtitle" numberOfLines={1}>{preset ? preset.label : f.sender}</AppText>
                <AppText variant="caption" color="muted" numberOfLines={1}>{f.sender} · {f.count} payment message{f.count === 1 ? '' : 's'}</AppText>
                <AppText variant="caption" color="muted" numberOfLines={2} style={styles.sample}>{f.sample}</AppText>
              </View>
              <Chip label="Add" selected onPress={() => { addProvider(preset?.label ?? f.sender, [f.sender]); setFound((cur) => cur?.filter((x) => x.sender !== f.sender) ?? null); }} />
            </View>
          );
        })}
      </Block>

      {unaddedPresets.length > 0 && (
        <Block title="Quick add" info={{ title: 'Quick add', text: 'Common sender names for Ethiopian banks. Sender names can differ, so run "Find my banks" to confirm.' }}>
          <Wrap>{unaddedPresets.map((b) => <Chip key={b.label} icon="plus" label={b.label} onPress={() => addProvider(b.label, b.senders)} />)}</Wrap>
        </Block>
      )}

      <Block title="Add another bank" info={{ title: 'Add another bank', text: 'Use the sender exactly as it appears in your messages app. Separate several names with commas. Unusual wording may be misread, so check Activity after adding.' }}>
        <TextField label="Bank name" value={bankName} onChangeText={setBankName} placeholder="e.g. Zemen" />
        <TextField label="Sender name" value={bankSender} onChangeText={setBankSender} placeholder="e.g. ZemenBank" autoCapitalize="none" error={clash ? `Already covered by ${clash.label}` : undefined} />
        <Button title="Add bank" icon="plus" onPress={() => { addProvider(bankName.trim(), senders); setBankName(''); setBankSender(''); }} disabled={!canAdd} />
      </Block>

      <Sheet
        visible={!!open}
        onClose={() => setOpenId(null)}
        title={open?.label}
        footer={open && !open.builtin ? (
          <Button
            title="Remove this bank"
            icon="trash"
            variant="danger"
            onPress={() =>
              Alert.alert(`Remove ${open.label}?`, 'Its messages are no longer read. Transactions already saved stay in Activity.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => { onChange({ ...settings, providers: settings.providers.filter((x) => x.id !== open.id) }); setOpenId(null); } },
              ])
            }
          />
        ) : undefined}
      >
        {open && (
          <View style={styles.sheetBody}>
            <Card tone="inset" padding="md">
              <View style={styles.pictureRow}>
                <BankTile providerId={open.id} size={64} radius={18} />
                <View style={styles.grow}>
                  <AppText variant="subtitle" numberOfLines={1}>{picture === 'PICTURE' ? 'Your picture' : picture === 'LOGO' ? 'Bank logo' : 'Initials tile'}</AppText>
                  <AppText variant="caption" color="muted" numberOfLines={2}>Shown here, on Home and on the widget.</AppText>
                </View>
              </View>
              <View style={styles.pictureChoices}>
                {hasLogo && <Chip label="Bank logo" selected={picture === 'LOGO'} accessibilityPrefix="Picture" onPress={() => useShipped(open)} />}
                <Chip label={open.image ? 'Change picture' : 'My picture'} icon="plus" selected={picture === 'PICTURE'} accessibilityPrefix="Picture" onPress={() => choosePicture(open)} />
                <Chip label="Initials" selected={picture === 'INITIALS'} accessibilityPrefix="Picture" onPress={() => useInitialsTile(open)} />
              </View>
              {imageNote && <AppText variant="caption" color="expense">{imageNote}</AppText>}
            </Card>

            <Group>
              <ListRow icon="message" title="Read this bank's messages" trailing={<Switch value={open.enabled} onValueChange={(enabled) => setProvider(open.id, { enabled })} trackColor={{ true: colors.accent, false: colors.surfaceHigh }} thumbColor={colors.surface} accessibilityLabel={`${open.label} on or off`} />} />
            </Group>

            {openHealth && openHealth.moneyMessages > 0 ? (
              <Card tone="inset" padding="md">
                <View style={styles.summary}>
                  <AppText variant="subtitle">{pct(openHealth.rate)}% of payment messages read</AppText>
                  <View style={styles.track}><View style={[styles.fill, { width: `${pct(openHealth.rate)}%`, backgroundColor: openHealth.rate < 0.8 ? colors.warning : colors.accent }]} /></View>
                  <AppText variant="caption" color="muted">
                    {openHealth.understood.toLocaleString()} of {openHealth.moneyMessages.toLocaleString()} read{openHealth.learned > 0 ? ` · ${openHealth.learned} self-taught` : ''}{openHealth.notices > 0 ? ` · ${openHealth.notices} codes and promotions skipped` : ''}
                  </AppText>
                </View>
              </Card>
            ) : (
              <AppText variant="caption" color="muted">No payment messages from this bank in the last {settings.scanDays} days.</AppText>
            )}

            <Card tone="inset" padding="md">
              <View style={styles.summary}>
                <View style={styles.summaryHead}>
                  <Icon name="sparkle" size={20} color={colors.accent} />
                  <View style={styles.summaryText}>
                    <AppText variant="subtitle">Teach it a message</AppText>
                    <AppText variant="caption" color="muted" numberOfLines={2}>{unreadFor(open).length > 0 ? `${unreadFor(open).length} message${unreadFor(open).length === 1 ? '' : 's'} it could not read` : 'Show it a layout it does not understand'}</AppText>
                  </View>
                  <InfoButton title="Teach it a message" text={['Pick a message BirrPulse could not read, or paste one. Say what each number is, whether money came in or went out, and who it was to or from. BirrPulse then reads every message with that layout, past and future.', 'Different layouts, such as money in and money out, are taught one message each. What you teach stays on this phone.']} />
                </View>
                <Button title="Teach a message" icon="plus" variant="secondary" disabled={isDemo} onPress={() => { const p = open; setOpenId(null); setTeaching(p); }} />
                {taughtFor(open).length > 0 && (
                  <View style={styles.summary}>
                    <AppText variant="label" color="muted">Taught so far</AppText>
                    {taughtFor(open).map((t) => (
                      <View key={t.id} style={styles.taughtRow}>
                        <AppText variant="caption" numberOfLines={2} style={styles.grow}>{t.body.replace(/\s+/g, ' ').slice(0, 110)}</AppText>
                        <IconButton icon="trash" label="Forget this message" size={18} onPress={() => Alert.alert('Forget this message?', 'Messages with this layout will no longer be read the way you taught.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Forget', style: 'destructive', onPress: () => onChange({ ...settings, taught: settings.taught.filter((x) => x.id !== t.id) }) }])} />
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </Card>

            {open.builtin ? (
              <AppText variant="caption" color="muted">Reads messages from: {open.senders.join(', ')}</AppText>
            ) : (
              <>
                <TextField label="Sender names" value={sendersText} onChangeText={setSendersText} autoCapitalize="none" error={clashes ? 'One of these is already used by another bank' : undefined} info={{ title: 'Sender names', text: 'Exactly as they appear in your messages app. Separate several with commas.' }} />
                <Button title="Save sender names" variant="secondary" disabled={newSenders.length === 0 || clashes || newSenders.join(',') === open.senders.join(',')} onPress={() => setProvider(open.id, { senders: newSenders })} />
              </>
            )}

            <View style={styles.shareRow}>
              <View style={styles.grow}><Button title={sampling === open.id ? 'Collecting…' : 'Share samples'} icon="message" variant="secondary" loading={sampling === open.id} disabled={isDemo || !!sampling} onPress={() => shareSamples(open)} /></View>
              <InfoButton title="Share samples" text="Shares this bank's recent messages, unreadable ones first, so its exact wording can be supported. Account and phone numbers are hidden, but names stay: edit them out if you want." />
            </View>
            {sampleNote && <AppText variant="caption" color="muted">{sampleNote}</AppText>}
          </View>
        )}
      </Sheet>
      {teaching && (
        <TeachSheet
          visible
          provider={teaching}
          unread={unreadFor(teaching)}
          taught={taughtFor(teaching)}
          onClose={() => setTeaching(null)}
          onSave={(sample) => onChange({ ...settings, taught: [...settings.taught, sample].slice(-80) })}
        />
      )}
    </Page>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    summary: { gap: spacing.sm },
    summaryHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    summaryText: { flex: 1, minWidth: 0, gap: 1 },
    track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: radius.pill },
    sheetBody: { gap: spacing.md },
    taughtRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    pictureRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
    pictureChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
    shareRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    grow: { flex: 1, minWidth: 0 },
    trailing: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    found: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border },
    foundText: { flex: 1, minWidth: 0, gap: 2 },
    sample: { fontStyle: 'italic' },
  });
