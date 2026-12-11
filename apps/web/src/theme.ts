export const themes = {
  system: "System",
  tavern: "Tavern · Dark",
  parchment: "Parchment · Light",
  feywood: "Feywood · Dark",
  moonstone: "Moonstone · Dark",
  rosekeep: "Rosekeep · Light",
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

export const headingFonts = {
  classic: "Classic serif",
  cinzel: "Cinzel · Chiseled capitals",
  uncial: "Uncial Antiqua · Illuminated manuscript",
} as const;

export const headingFontStorageKey = "lorekeeper.headingFont";

export function isHeadingFontStorageEvent(event: StorageEvent) {
  return event.storageArea === localStorage && (event.key === headingFontStorageKey || event.key === null);
}

export function applyHeadingFont(value: string | null) {
  if (value && value !== "classic" && Object.hasOwn(headingFonts, value)) {
    document.documentElement.dataset.headingFont = value;
    return value;
  }

  delete document.documentElement.dataset.headingFont;
  return "classic";
}

export function restoreHeadingFont() {
  try {
    applyHeadingFont(localStorage.getItem(headingFontStorageKey));
    window.addEventListener("storage", (event) => {
      if (isHeadingFontStorageEvent(event)) applyHeadingFont(event.newValue);
    });
  } catch {
    // Use the classic headings when storage is unavailable.
  }
}
