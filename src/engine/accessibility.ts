import { accessibility } from '../config';

export const ACCESSIBILITY_STORAGE_KEY = 'hui-ba-city-manager:accessibility:v1';

export interface AccessibilityPrefs {
  highContrast: boolean;
  colorBlind: boolean;
  fontSize: 'small' | 'medium' | 'large';
}

export function defaultAccessibilityPrefs(): AccessibilityPrefs {
  return {
    highContrast: accessibility.defaults.highContrast,
    colorBlind: false,
    fontSize: accessibility.defaults.fontSize,
  };
}

export function loadAccessibilityPrefs(): AccessibilityPrefs {
  try {
    if (typeof localStorage === 'undefined') {
      return defaultAccessibilityPrefs();
    }
    const raw = localStorage.getItem(ACCESSIBILITY_STORAGE_KEY);
    if (!raw) {
      return defaultAccessibilityPrefs();
    }
    const parsed = JSON.parse(raw) as Partial<AccessibilityPrefs>;
    const fontSize = parsed.fontSize && accessibility.fontSizes[parsed.fontSize]
      ? parsed.fontSize : accessibility.defaults.fontSize;
    return {
      highContrast: parsed.highContrast === true,
      colorBlind: parsed.colorBlind === true,
      fontSize,
    };
  } catch {
    return defaultAccessibilityPrefs();
  }
}

export function saveAccessibilityPrefs(prefs: AccessibilityPrefs): boolean {
  try {
    if (typeof localStorage === 'undefined') {
      return false;
    }
    localStorage.setItem(ACCESSIBILITY_STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

export function applyAccessibility(prefs: AccessibilityPrefs): void {
  if (typeof document === 'undefined') {
    return;
  }
  const palette = prefs.highContrast
    ? accessibility.palettes.highContrast
    : prefs.colorBlind
      ? accessibility.palettes.colorBlind
      : accessibility.palettes.default;
  const root = document.documentElement;
  root.dataset.highContrast = String(prefs.highContrast);
  root.dataset.colorBlind = String(prefs.colorBlind);
  root.dataset.fontSize = prefs.fontSize;
  Object.entries(palette).forEach(([key, value]) => {
    root.style.setProperty(`--a11y-${key}`, value);
  });
  root.style.setProperty('--a11y-font-size', `${accessibility.fontSizes[prefs.fontSize]}px`);
  saveAccessibilityPrefs(prefs);
}
