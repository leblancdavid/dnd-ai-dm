import { useEffect, useState } from "react";
import { applyHeadingFont, headingFonts, headingFontStorageKey, isHeadingFontStorageEvent } from "../theme";

function currentFont() {
  return document.documentElement.dataset.headingFont ?? "classic";
}

export default function AppearanceSettings() {
  const [font, setFont] = useState(currentFont);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (isHeadingFontStorageEvent(event)) setFont(currentFont());
    }

    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function changeFont(value: string) {
    const selected = applyHeadingFont(value);
    setFont(selected);
    try {
      localStorage.setItem(headingFontStorageKey, selected);
    } catch {
      // Keep the selected font for the current page when storage is unavailable.
    }
  }

  return (
    <section className="panel appearance-panel">
      <header className="panel-head"><h2>Appearance</h2></header>
      <label className="field">
        <span>Heading font</span>
        <select
          value={font}
          aria-describedby="heading-font-help"
          onChange={(event) => changeFont(event.currentTarget.value)}
        >
          {Object.entries(headingFonts).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <p id="heading-font-help" className="muted small">
        Changes titles and section headings in this browser, including your stream view.
      </p>
      <div className="heading-font-preview">
        <p className="eyebrow">Font preview</p>
        <p className="heading-font-sample">Beyond the Shrouded Gate</p>
        <p className="muted small">The lanterns flicker as the road bends into the mist.</p>
      </div>
    </section>
  );
}
