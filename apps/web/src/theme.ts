export const themes = {
  system: "System",
  tavern: "Tavern · Dark",
  parchment: "Parchment · Light",
  feywood: "Feywood · Dark",
  moonstone: "Moonstone · Dark",
  rosekeep: "Rosekeep · Light",
  christmas: "Christmas Tree · Dark",
  "christmas-santa": "Christmas Santa · Dark",
  "christmas-light": "Christmas · Light",
} as const;

export const themeStorageKey = "lorekeeper.theme";

export function applyTheme(value: string | null) {
  if (value && value !== "system" && Object.hasOwn(themes, value)) {
    document.documentElement.dataset.theme = value;
    return value;
  }

  delete document.documentElement.dataset.theme;
  return "system";
}

export function restoreTheme() {
  try {
    applyTheme(localStorage.getItem(themeStorageKey));
  } catch {
    // The system palette still works when storage is unavailable.
  }
}

const fontSizes = {
  "90": "90%",
  "100": "100% (default)",
  "115": "115%",
  "130": "130%",
  "150": "150%",
};

export const typographyPreferences = {
  headingFont: {
    label: "App font",
    defaultValue: "classic",
    options: {
      classic: "Classic serif",
      cinzel: "Cinzel · Chiseled capitals",
      uncial: "Uncial Antiqua · Illuminated manuscript",
    },
  },
  fontSize: { label: "App text size", defaultValue: "100", options: fontSizes },
  streamFontSize: { label: "Stream text size", defaultValue: "100", options: fontSizes },
} as const;

export type TypographyPreference = keyof typeof typographyPreferences;

export function typographyStorageKey(preference: TypographyPreference) {
  return `lorekeeper.${preference}`;
}

function applyTypography(preference: TypographyPreference, value: string | null) {
  const { defaultValue, options } = typographyPreferences[preference];
  const selected = value && Object.hasOwn(options, value) ? value : defaultValue;
  const root = document.documentElement;

  root.dataset[preference] = selected;
  if (preference === "fontSize") root.style.setProperty("--app-text-scale", String(Number(selected) / 100));
  if (preference === "streamFontSize") root.style.setProperty("--stream-text-scale", String(Number(selected) / 100));
  return selected;
}

export function saveTypography(preference: TypographyPreference, value: string) {
  const selected = applyTypography(preference, value);
  try {
    localStorage.setItem(typographyStorageKey(preference), selected);
  } catch {
    // Keep the selection for this page when storage is unavailable.
  }
  return selected;
}

export function restoreTypography() {
  const preferences = Object.keys(typographyPreferences) as TypographyPreference[];
  try {
    for (const preference of preferences) {
      applyTypography(preference, localStorage.getItem(typographyStorageKey(preference)));
    }
    window.addEventListener("storage", (event) => {
      if (event.storageArea !== localStorage) return;
      for (const preference of preferences) {
        if (event.key === typographyStorageKey(preference) || event.key === null) {
          applyTypography(preference, event.newValue);
        }
      }
    });
  } catch {
    // Defaults are also defined in CSS.
  }
}
