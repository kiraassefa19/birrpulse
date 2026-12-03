import { Component, ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

/**
 * Catches an error while drawing any screen, so the person sees a calm message and a way back instead of a blank white
 * screen. Their data is kept on the phone and is not touched by this. It uses plain React Native parts and fixed colours
 * on purpose: it must still work when the theme or settings are what failed.
 */
interface Props {
  children: ReactNode;
  /** Called when the person asks to try again; the screen is drawn afresh. */
  onRetry?: () => void;
}

interface State {
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  private retry = () => {
    this.setState({ error: undefined });
    this.props.onRetry?.();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">Something went wrong</Text>
        <Text style={styles.body}>BirrPulse hit a problem drawing this screen. Your data is safe on this phone and nothing was changed.</Text>
        <Pressable onPress={this.retry} accessibilityRole="button" accessibilityLabel="Try again" style={styles.button}>
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
        <View style={styles.detail}>
          <Text style={styles.detailLabel}>If it keeps happening, tell the developer this:</Text>
          <Text selectable style={styles.detailText}>{error.message || String(error)}</Text>
        </View>
      </ScrollView>
    );
  }
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0B1020' },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 16 },
  title: { color: '#F8FAFC', fontSize: 24, fontWeight: '800' },
  body: { color: '#CBD5E1', fontSize: 16, lineHeight: 24 },
  button: { backgroundColor: '#34D399', borderRadius: 24, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  buttonText: { color: '#06281C', fontSize: 16, fontWeight: '800' },
  detail: { gap: 6, marginTop: 8 },
  detailLabel: { color: '#94A3B8', fontSize: 13 },
  detailText: { color: '#94A3B8', fontSize: 13 },
});
