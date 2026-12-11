import { useEffect, useState } from "react";
import { saveTypography, typographyPreferences, typographyStorageKey, type TypographyPreference } from "../theme";

interface Props {
  preference: TypographyPreference;
  compact?: boolean;
}

export default function TypographySelect({ preference, compact }: Props) {
  const { label, defaultValue, options } = typographyPreferences[preference];
  const [value, setValue] = useState(() => document.documentElement.dataset[preference] ?? defaultValue);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === typographyStorageKey(preference) || event.key === null)) {
        setValue(document.documentElement.dataset[preference] ?? defaultValue);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [preference, defaultValue]);

  return (
    <label className={compact ? "theme-picker" : "field"}>
      <span aria-hidden={compact || undefined}>{compact ? "Aa" : label}</span>
      <select
        aria-label={compact ? label : undefined}
        value={value}
        onChange={(event) => setValue(saveTypography(preference, event.currentTarget.value))}
      >
        {Object.entries(options).map(([option, text]) => (
          <option key={option} value={option}>{compact ? `${option}%` : text}</option>
        ))}
      </select>
    </label>
  );
}
