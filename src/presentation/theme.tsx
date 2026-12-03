import { createContext, ReactNode, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { AccentKey, darken, DENSITY_SCALE, Density, makePalette, palettes, Palette, resolveScheme, Scheme, ThemeMode } from './theme-tokens';

export { palettes, spacing, radius, resolveScheme, contrastRatio } from './theme-tokens';
export type { AccentKey, Density, Palette, Scheme, ThemeMode } from './theme-tokens';

interface Theme {
  /** 1 normally, smaller in compact mode. Multiply paddings and row heights by it. */
  density: number;
  scheme: Scheme;
  colors: Palette;
  /** A user-chosen colour (such as a bucket's) made readable as text on the current background. */
  legible: (hex: string) => string;
}

const ThemeContext = createContext<Theme>({ density: 1, scheme: 'dark', colors: palettes.dark, legible: (c) => c });

export function ThemeProvider({ mode, accent = 'green', density = 'comfortable', children }: { mode: ThemeMode; accent?: AccentKey; density?: Density; children: ReactNode }) {
  const system = useColorScheme();
  const scheme = resolveScheme(mode, system);
  const value = useMemo<Theme>(
    () => ({ density: DENSITY_SCALE[density], scheme, colors: makePalette(scheme, accent), legible: scheme === 'light' ? (c) => darken(c, 0.4) : (c) => c }),
    [scheme, accent, density],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = (): Theme => useContext(ThemeContext);

/** Builds a screen's styles from the current palette, rebuilding only when the theme changes. */
export function useThemedStyles<T>(make: (colors: Palette) => T): { styles: T; colors: Palette; scheme: Scheme; legible: Theme['legible']; density: number } {
  const { colors, scheme, legible, density } = useTheme();
  const styles = useMemo(() => make(colors), [make, colors]);
  return { styles, colors, scheme, legible, density };
}
