type Theme = "system" | "tavern" | "parchment";

export const themeStorageKey = "lorekeeper.theme";

export function applyTheme(value: string | null): Theme {
  if (value === "tavern" || value === "parchment") {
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
