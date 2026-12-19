import ThemeSelect from "./ThemeSelect";
import { EffectsSettings } from "./TableEffects";
import TypographySelect from "./TypographySelect";

export default function AppearanceSettings({ canStream }: { canStream: boolean }) {
  return (
    <section className="panel">
      <header className="panel-head"><h2>Appearance</h2></header>
      <ThemeSelect compact={false} />
      <TypographySelect preference="headingFont" />
      <TypographySelect preference="fontSize" />
      {canStream && <TypographySelect preference="streamFontSize" />}
      <EffectsSettings />
      <p className="muted small">These settings are saved in this browser.</p>
      <div className="font-preview">
        <p className="eyebrow">Font preview</p>
        <p className="font-sample">Beyond the Shrouded Gate</p>
        <p className="muted small">The lanterns flicker as the road bends into the mist.</p>
      </div>
    </section>
  );
}
