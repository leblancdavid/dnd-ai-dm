import { useEffect, useState } from "react";
import { applyTheme, themeStorageKey } from "../theme";

export default function ThemeSelect() {
  const [theme, setTheme] = useState(
    () => document.documentElement.dataset.theme ?? "system",
  );

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === themeStorageKey || event.key === null)) {
        setTheme(applyTheme(event.newValue));
      }
    }

    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function changeTheme(value: string) {
    const selected = applyTheme(value);
    setTheme(selected);
    try {
      localStorage.setItem(themeStorageKey, selected);
    } catch {
      // Keep the selected palette for the current page when storage is unavailable.
    }
  }

  return (
    <label className="theme-picker">
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor">
        <circle cx="10" cy="10" r="7" />
        <path d="M10 3a7 7 0 0 0 0 14Z" fill="currentColor" />
      </svg>
      <select
        aria-label="Theme"
        value={theme}
        onChange={(event) => changeTheme(event.currentTarget.value)}
      >
        <option value="system">System</option>
        <option value="tavern">Tavern · Dark</option>
        <option value="parchment">Parchment · Light</option>
      </select>
    </label>
  );
}
