import { theme } from '../config';
import type { City, ThemeConfig } from './types';

export function getTheme(): ThemeConfig {
  return theme;
}

export function themeCssVars(config: ThemeConfig = theme): Record<string, string> {
  const vars: Record<string, string> = {};
  Object.entries(config.colors).forEach(([key, value]) => {
    vars[`--t-color-${kebab(key)}`] = value;
  });
  Object.entries(config.fonts).forEach(([key, value]) => {
    vars[`--t-font-${kebab(key)}`] = value;
  });
  Object.entries(config.spacing).forEach(([key, value]) => {
    vars[`--t-space-${kebab(key)}`] = value;
  });
  Object.entries(config.radius).forEach(([key, value]) => {
    vars[`--t-radius-${kebab(key)}`] = value;
  });
  Object.entries(config.shadows).forEach(([key, value]) => {
    vars[`--t-shadow-${kebab(key)}`] = value;
  });
  Object.entries(config.layout).forEach(([key, value]) => {
    vars[`--t-layout-${kebab(key)}`] = value;
  });
  Object.entries(config.breakpoints).forEach(([key, value]) => {
    vars[`--t-break-${kebab(key)}`] = value;
  });
  Object.entries(config.motion).forEach(([key, value]) => {
    if (typeof value === 'string') {
      vars[`--t-motion-${kebab(key)}`] = value;
    }
  });
  vars['--t-texture-opacity'] = String(config.texture.opacity);
  vars['--t-threshold-low'] = String(config.attributeThresholds.low);
  vars['--t-threshold-high'] = String(config.attributeThresholds.high);
  return vars;
}

function kebab(value: string): string {
  return value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

export function applyTheme(config: ThemeConfig = theme, animationsEnabled?: boolean): void {
  if (typeof document === 'undefined') {
    return;
  }
  const root = document.documentElement;
  Object.entries(themeCssVars(config)).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
  root.dataset.theme = config.preset;
  root.dataset.animations = String(animationsEnabled ?? config.motion.enabledByDefault === true);
}

export function themeCopy(key: string, values: Record<string, string | number> = {}, config: ThemeConfig = theme): string {
  const template = config.copy[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
}

export function cityAccent(city: City | undefined): string {
  return city?.themeColor ?? theme.colors.accent;
}

export function attributeTone(value: number, config: ThemeConfig = theme): 'low' | 'mid' | 'high' {
  if (value < config.attributeThresholds.low) {
    return 'low';
  }
  if (value < config.attributeThresholds.high) {
    return 'mid';
  }
  return 'high';
}
