import { useState } from "react";
import { SceneMagicActionSchema, type CampaignProgressCommand, type ExplorationSpellEffect, type SceneMagicAction } from "@dnd/shared";

type Event = SceneMagicAction["event"];
type EventType = Event["type"];

export default function SceneMagicJournal({ effect, revision, now, inScene, disabled, onUpdate }: {
  effect: ExplorationSpellEffect;
  revision: number;
  now: number;
  inScene: boolean;
  disabled: boolean;
  onUpdate?: (command: CampaignProgressCommand) => Promise<boolean>;
}) {
  const [chosen, setChosen] = useState<EventType>();
  const [error, setError] = useState("");
  const magic = effect.sceneMagic;
  if (!magic) return null;
  const state = effect.sceneMagicState;
  const choices: [EventType, string][] = [];
  let status: string | undefined;
  switch (magic.spell) {
    case "forbiddance":
      status = `${magic.squareFeet} sq ft · ${magic.damageType} damage to ${magic.creatures.join(", ")}`;
      choices.push(["ward-travel", "Check magical entry"], ["ward-creature", "Check creature exposure"]);
      break;
    case "hallow":
      status = `${magic.radiusFeet}-foot radius${magic.extra ? ` · ${magic.extra.effect}: ${magic.extra.affects}` : ""}`;
      choices.push(["ward-creature", "Check Hallow exposure"]);
      if (state?.kind === "hallow" && state.resisted.length) choices.push(["leave-hallow", "Creature that resisted leaves"]);
      break;
    case "glyph_of_warding":
    case "symbol":
      status = state?.kind === "symbol" ? `Active ${magic.spell === "symbol" ? magic.effect : ""} Symbol` : `Trigger: ${magic.trigger}`;
      if (!state) choices.push(["inspect-inscription", "Search for the inscription"]);
      choices.push(["trigger-inscription", state ? "Resolve another exposure" : "Trigger the inscription"]);
      if (magic.inscription.kind === "object") choices.push(["move-inscription", "Record moving the object"]);
      break;
    case "imprisonment":
      status = `${magic.form} · ${magic.component}${magic.release ? ` · Release: ${magic.release}` : ""}`;
      if (magic.release) choices.push(["release-prisoner", "Release when the condition is fulfilled"]);
      break;
    case "mislead":
      if (state?.kind === "mislead") {
        status = `Double at ${state.doubleAt} · ${state.invisible ? "Caster invisible" : "Caster visible"} · ${state.remoteSenses ? "Using double’s senses" : "Using own senses"}`;
        choices.push(["move-double", "Move the double"], ["double-senses", "Switch senses"]);
        if (state.invisible) choices.push(["mislead-attack-or-cast", "Caster attacked or cast a spell"]);
      }
      break;
    case "gaseous_form":
      status = "Mist form · 10-ft flight · cannot attack or cast";
      choices.push(["gaseous-zero-hp", "End mist form at 0 HP"]);
      break;
    case "levitate":
      if (state?.kind === "levitate") status = `${state.altitudeFeet} ft above ground`;
      choices.push(["change-altitude", "Change altitude"]);
      break;
    case "clone":
      if (state?.kind === "clone") {
        status = `${magic.vessel} · ${state.maturesMinute > now ? `Matures in ${state.maturesMinute - now} min` : "Mature"}`;
        if (state.maturesMinute <= now) choices.push(["activate-clone", "Transfer the original's soul"]);
      }
      break;
    case "simulacrum":
      if (state?.kind === "simulacrum") status = `${state.hp} / ${Math.floor(magic.maximumHp / 2)} HP`;
      choices.push(["change-duplicate-hp", "Record damage or repair"]);
      break;
  }
  const selected = choices.find(([type]) => type === chosen) ?? choices[0];
  const type = selected?.[0];
  const submit = (form: FormData) => {
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const number = (name: string) => Number(text(name));
    let event: unknown = { type };
    switch (type) {
      case "ward-creature": event = { type, creature: text("creature"), creatureKind: text("kind") || undefined,
        password: text("password") || undefined, extraApplies: form.has("extra"), charismaModifier: number("modifier") }; break;
      case "leave-hallow": event = { type, creature: text("creature") }; break;
      case "inspect-inscription": event = { type, investigationModifier: number("modifier") }; break;
      case "move-inscription": event = { type, distanceFromOriginFeet: number("feet") }; break;
      case "trigger-inscription": event = { type, creature: text("creature"), password: text("password") || undefined,
        targets: text("targets").split(/\r?\n/).filter((line) => line.trim()).map((line) => {
          const [name, modifier, immune] = line.split(",").map((value) => value.trim());
          return { name, saveModifier: modifier ? Number(modifier) : NaN, sleepImmune: immune === "immune" };
        }) }; break;
      case "move-double": event = { type, destination: text("destination"), feet: number("feet") }; break;
      case "double-senses": event = { type, remote: state?.kind === "mislead" && !state.remoteSenses }; break;
      case "change-altitude": event = { type, feet: number("feet") }; break;
      case "activate-clone": event = { type, originalDeadAndSoulFreeAndWilling: true }; break;
      case "change-duplicate-hp": event = { type, amount: number("hp"), laboratoryAndMaterials: form.has("lab") || undefined }; break;
    }
    const action = SceneMagicActionSchema.safeParse({ kind: "scene-magic-event", effectId: effect.id, sceneConfirmed: true, event });
    if (!action.success) {
      setError("Check the creature names and numeric values before submitting.");
      return;
    }
    setError("");
    void onUpdate?.({ ...action.data, revision });
  };
  const field = (name: string, label: string, required = true) =>
    <label className="field"><span>{label}</span><input name={name} maxLength={160} required={required} disabled={disabled} /></label>;
  const number = (name: string, label: string, min: number, max: number, initial?: number) =>
    <label className="field"><span>{label}</span><input name={name} type="number" min={min} max={max} defaultValue={initial}
      required disabled={disabled} /></label>;
  return <>
    {status && <p className="small">{status}</p>}
    {onUpdate && type && (inScene || type === "activate-clone") && <form className="journal-controls" onSubmit={(event) => {
      event.preventDefault();
      submit(new FormData(event.currentTarget));
    }}>
      <label className="field"><span>Scene spell event</span><select value={type} disabled={disabled} onChange={(event) => {
        const choice = choices.find(([kind]) => kind === event.target.value);
        setChosen(choice?.[0]);
        setError("");
      }}>
        {choices.map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
      </select></label>
      <div key={type}>
        {["ward-creature", "leave-hallow", "trigger-inscription"].includes(type) && field("creature", type === "trigger-inscription" ? "Triggering creature or exposure source" : "Creature")}
        {type === "ward-creature" && <>
          <label className="field"><span>Creature type</span><select name="kind" disabled={disabled}>
            <option value="">Other creature type</option>
            {["celestial", "elemental", "fey", "fiend", "undead"].map((kind) => <option key={kind}>{kind}</option>)}
          </select></label>
          {magic.spell === "hallow" && magic.extra && <>
            <label><input name="extra" type="checkbox" disabled={disabled} /> The extra effect applies to this creature.</label>
            {number("modifier", "Charisma save modifier", -20, 30, 0)}
          </>}
        </>}
        {((type === "ward-creature" && magic.spell === "forbiddance") || (type === "trigger-inscription" && !state)) &&
          field("password", "Password spoken, if any", false)}
        {type === "trigger-inscription" && !(magic.spell === "glyph_of_warding" && magic.payload.kind === "spell") &&
          <label className="field"><span>Affected targets, one per line: name, save modifier (add “, immune” for magical sleep immunity)</span>
            <textarea name="targets" rows={3} maxLength={18_000} disabled={disabled} />
          </label>}
        {type === "inspect-inscription" && number("modifier", "Investigation modifier", -20, 30, 0)}
        {type === "move-double" && field("destination", "Double's destination")}
        {type === "move-double" && number("feet", "Distance in feet", 1, 1000)}
        {type === "change-altitude" && number("feet", "Feet up (positive) or down (negative)", -20, 20)}
        {type === "move-inscription" && number("feet", "Distance from original location in feet", 0, 1_000_000)}
        {type === "activate-clone" && <label><input type="checkbox" required disabled={disabled} /> The original is dead and the soul is free and willing.</label>}
        {type === "change-duplicate-hp" && <>
          {number("hp", "Damage (negative) or repaired HP (positive)", -10_000, 5000)}
          <label><input name="lab" type="checkbox" disabled={disabled} /> For repairs: laboratory and materials worth 100 gp per HP.</label>
        </>}
      </div>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="ghost-button" disabled={disabled}>{selected[1]}</button>
    </form>}
  </>;
}
