import { useEffect, useState } from "react";
import { applyTheme, themes, themeStorageKey } from "../theme";

const themeChangeEvent = "lorekeeper:theme-change";

function currentTheme() {
  return document.documentElement.dataset.theme ?? "system";
}

export default function ThemeSelect({ compact = true }: { compact?: boolean }) {
  const [theme, setTheme] = useState(currentTheme);

  useEffect(() => {
    function onThemeChange() {
      setTheme(currentTheme());
    }

    function onStorage(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === themeStorageKey || event.key === null)) {
        setTheme(applyTheme(event.newValue));
      }
    }

    window.addEventListener(themeChangeEvent, onThemeChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(themeChangeEvent, onThemeChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function changeTheme(value: string) {
    const selected = applyTheme(value);
    window.dispatchEvent(new Event(themeChangeEvent));
    try {
      localStorage.setItem(themeStorageKey, selected);
    } catch {
      // Keep the selected palette for the current page when storage is unavailable.
    }
  }

  return (
    <label className={compact ? "theme-picker" : "field"}>
      {compact ? (
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor">
          <circle cx="10" cy="10" r="7" />
          <path d="M10 3a7 7 0 0 0 0 14Z" fill="currentColor" />
        </svg>
      ) : <span>Theme</span>}
      <select
        aria-label={compact ? "Theme" : undefined}
        value={theme}
        onChange={(event) => changeTheme(event.currentTarget.value)}
      >
        {Object.entries(themes).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
    </label>
  );
}
