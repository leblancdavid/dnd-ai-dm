import { ABILITY_LABELS, CommandWordSchema, ContagionDiseaseSchema, type ControlCast } from "@dnd/shared";

export default function ControlSpellFields({ spell, value, onChange, disabled }: {
  spell: string;
  value?: ControlCast;
  onChange: (value?: ControlCast) => void;
  disabled: boolean;
}) {
  if (spell === "command") {
    const word = value?.kind === spell ? value.word : "";
    return <label className="field">
      <span>Command the targets understand and can safely obey</span>
      <select value={word} disabled={disabled} required onChange={(event) => {
        const selected = CommandWordSchema.safeParse(event.target.value);
        onChange(selected.success ? { kind: spell, word: selected.data, understoodAndSafe: true } : undefined);
      }}>
        <option value="">Choose a command</option>
        {CommandWordSchema.options.map((word) => <option key={word}>{word}</option>)}
      </select>
    </label>;
  }
  if (spell === "contagion") {
    const disease = value?.kind === spell ? value.disease : "";
    return <label className="field">
      <span>Disease</span>
      <select value={disease} disabled={disabled} required onChange={(event) => {
        const selected = ContagionDiseaseSchema.safeParse(event.target.value);
        onChange(selected.success ? { kind: spell, disease: selected.data } : undefined);
      }}>
        <option value="">Choose a disease</option>
        {ContagionDiseaseSchema.options.map((disease) => <option key={disease}>{disease}</option>)}
      </select>
    </label>;
  }
  if (spell === "flesh_to_stone") return <label>
    <input type="checkbox" checked={value?.kind === spell} disabled={disabled} required
      onChange={(event) => onChange(event.target.checked ? { kind: spell, flesh: true } : undefined)} />
    The target's body is made of flesh.
  </label>;
  if (spell === "bestow_curse") {
    const curse = value?.kind === spell ? value.curse : undefined;
    return <>
      <label className="field"><span>Curse</span>
        <select value={curse?.kind ?? ""} required disabled={disabled} onChange={(event) => {
          const kind = event.target.value;
          if (kind === "ability") onChange({ kind: spell, curse: { kind, ability: "str" } });
          else if (kind === "attacks" || kind === "inaction" || kind === "damage") onChange({ kind: spell, curse: { kind } });
          else onChange(undefined);
        }}>
          <option value="">Choose a curse</option>
          <option value="ability">Disadvantage with one ability</option>
          <option value="attacks">Disadvantage on attacks against you</option>
          <option value="inaction">Wisdom save to keep its action</option>
          <option value="damage">Extra necrotic damage from your attacks and spells</option>
        </select>
      </label>
      {curse?.kind === "ability" && <label className="field"><span>Affected ability</span>
        <select value={curse.ability} disabled={disabled} onChange={(event) => onChange({
          kind: spell, curse: { kind: "ability", ability: event.target.value as keyof typeof ABILITY_LABELS },
        })}>
          {Object.entries(ABILITY_LABELS).map(([ability, name]) => <option key={ability} value={ability}>{name}</option>)}
        </select>
      </label>}
    </>;
  }
  return null;
}
