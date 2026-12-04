import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Answer, answerQuestion, QUESTIONS, QuestionId, suggestedQuestions } from '@/application/assistant/advisor';
import { Insights } from '@/application/analytics/insights';
import { BudgetPlan } from '@/application/pay-cycle';
import { Palette, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { IconName } from '../ui/icons';
import { OptionRow } from '../ui/OptionRow';
import { Sheet } from '../ui/Sheet';

interface Props {
  visible: boolean;
  onClose: () => void;
  plan: BudgetPlan;
  insights: Insights;
  balance?: number;
  /** Opens straight on this answer. */
  initialQuestion?: QuestionId;
}

const FIRST = 4;

/** "Ask BirrPulse": plain answers about the plan and money in general, worked out on the phone from the user's own numbers. */
export function AssistantSheet({ visible, onClose, plan, insights, balance, initialQuestion }: Props) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const [picked, setPicked] = useState<QuestionId | null>(initialQuestion ?? null);
  const [more, setMore] = useState(false);
  useEffect(() => { if (visible) setPicked(initialQuestion ?? null); }, [visible, initialQuestion]);

  const input = useMemo(() => ({ plan, insights, balance }), [plan, insights, balance]);
  const order = useMemo(() => suggestedQuestions(input), [input]);
  const answer: Answer | null = useMemo(() => (picked ? answerQuestion(picked, input) : null), [picked, input]);
  const shown = more ? order : order.slice(0, FIRST);
  const close = () => { setMore(false); onClose(); };

  const look = (tone: 'good' | 'warn' | 'info'): { icon: IconName; tint: string } =>
    tone === 'good' ? { icon: 'check', tint: colors.income } : tone === 'warn' ? { icon: 'alert', tint: colors.warning } : { icon: 'info', tint: colors.muted };

  return (
    <Sheet visible={visible} onClose={close} title="Ask BirrPulse">
      <AppText variant="caption" color="muted">Works on your phone with your own numbers. Nothing is sent anywhere.</AppText>
      {!answer ? (
        <View style={styles.list}>
          {shown.map((id) => (
            <OptionRow key={id} title={QUESTIONS.find((q) => q.id === id)!.label} onPress={() => setPicked(id)} />
          ))}
          {order.length > FIRST && <Button title={more ? 'Fewer questions' : 'More questions'} icon={more ? undefined : 'chevronDown'} variant="ghost" onPress={() => setMore((v) => !v)} />}
        </View>
      ) : (
        <View style={styles.list}>
          <Button title="All questions" icon="chevronLeft" variant="ghost" onPress={() => setPicked(null)} />
          <AppText variant="label" color="muted">{answer.question}</AppText>
          <Card>
            <View style={styles.card}>
              <AppText variant="subtitle">{answer.headline}</AppText>
              {answer.points.map((p, i) => {
                const l = look(p.tone);
                return (
                  <View key={i} style={styles.point}>
                    <View style={styles.pointIcon}><Icon name={l.icon} size={16} color={l.tint} strokeWidth={2.2} /></View>
                    <AppText variant="body" style={styles.pointText}>{p.text}</AppText>
                  </View>
                );
              })}
              {answer.tips.length > 0 && (
                <View style={styles.tips}>
                  <AppText variant="label" color="muted">What you can do</AppText>
                  {answer.tips.map((t, i) => (
                    <View key={i} style={styles.point}>
                      <View style={styles.pointIcon}><Icon name="sparkle" size={14} color={colors.accent} /></View>
                      <AppText variant="body" style={styles.pointText}>{t}</AppText>
                    </View>
                  ))}
                </View>
              )}
              <AppText variant="caption" color="muted">{answer.note}</AppText>
            </View>
          </Card>
        </View>
      )}
    </Sheet>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    list: { gap: spacing.sm },
    card: { gap: spacing.md },
    point: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    pointIcon: { width: 24, height: 24, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', marginTop: 0 },
    pointText: { flex: 1, minWidth: 0 },
    tips: { gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.border },
  });
