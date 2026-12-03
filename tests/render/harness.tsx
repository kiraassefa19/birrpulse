import { render } from '@testing-library/react-native';
import { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppSettings, cloneDefaults } from '@/application/settings';
import { ConfigProvider } from '@/presentation/config-context';
import { ThemeProvider } from '@/presentation/theme';

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 760 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

/** Draws something the way the app does: with the theme, the user's settings and the safe area around it. */
export function renderWith(ui: ReactElement, settings: AppSettings = cloneDefaults(), mode: 'light' | 'dark' = 'light') {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider mode={mode} accent={settings.accent} density={settings.density}>
        <ConfigProvider settings={settings}>{ui}</ConfigProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}
