import { useState } from "react";
import type { SpellKey } from "@dnd/rules-engine";

const weatherRows = [
  ["Precipitation", ["Clear", "Light clouds", "Overcast or fog", "Rain, hail, or snow", "Driving precipitation"]],
  ["Temperature", ["Unbearable heat", "Hot", "Warm", "Cool", "Cold", "Arctic cold"]],
  ["Wind", ["Calm", "Moderate wind", "Strong wind", "Gale", "Storm"]],
] as const;

export function environmentDraft(spell: SpellKey, form: FormData) {
  const value = (name: string) => String(form.get(name) ?? "").trim();
  switch (spell) {
    case "plant_growth":
      return value("plant-mode") === "enrich" ? "Spend eight hours enriching the land." :
        `Overgrow the area.${value("plant-exclusions") ? ` Exclude ${value("plant-exclusions")}.` : ""}`;
    case "speak_with_plants": return `Plant terrain: ${value("plant-terrain")}.`;
    case "control_water": {
      const mode = value("water-control");
      return `Use a ${value("env-size")}-foot cube. ${mode}${mode === "flood" ? ` by ${value("flood-rise")} feet`
        : mode === "whirlpool" ? ` in ${value("water-width")} feet square and ${value("water-depth")} feet deep`
          : value("water-direction") ? ` toward ${value("water-direction")}` : ""}.`;
    }
    case "control_weather": return `${weatherRows.map(([label]) =>
      `${label}: stage ${value(`current-${label}`)} to stage ${value(`desired-${label}`)}`).join("; ")}.${
        value("wind-direction") ? ` Wind direction: ${value("wind-direction")}.` : ""} I am outdoors with a clear path to the sky.`;
    case "move_earth": return `Reshape ${value("earth-material")} within ${value("env-size")} feet on a side, moving it by ${value("earth-shift")} feet: ${value("earth-shape")}.`;
    case "mirage_arcane": return `Within ${value("env-size")} miles on a side, make the terrain seem like ${value("mirage-design")}.`;
    case "magnificent_mansion": return `Use ${value("env-size")} ten-foot cubes. Design: ${value("mansion-design")}.${value("mansion-guests")
      ? ` Designated guests: ${value("mansion-guests")}.` : ""}`;
    case "demiplane": return value("demiplane-mode") === "reopen"
      ? `Reopen the recorded demiplane named ${value("demiplane-room")}.`
      : `Create a new ${value("demiplane-material")} demiplane named ${value("demiplane-room")}.`;
    case "guards_and_wards": return [
      `Ward ${value("env-size")} square feet and ${value("ward-height")} feet in height.`,
      value("ward-doors") && `Hide these doors: ${value("ward-doors")}.`,
      value("ward-exempt") && `Exempt: ${value("ward-exempt")}.`,
      value("ward-password") && `Password: ${value("ward-password")}.`,
      value("ward-extra") && `Additional effect: ${value("ward-extra")}; ${value("ward-extra-detail")}.`,
    ].filter(Boolean).join(" ");
  }
}

export default function EnvironmentSpellFields({ spell, disabled }: { spell: SpellKey; disabled: boolean }) {
  const [plantMode, setPlantMode] = useState("overgrow");
  const [water, setWater] = useState("flood");
  const [roomMode, setRoomMode] = useState("create");
  const [wardExtra, setWardExtra] = useState("");
  const field = (label: string, name: string, required = true, maxLength = 160) =>
    <label className="field"><span>{label}</span><input name={name} required={required} maxLength={maxLength} disabled={disabled} /></label>;
  const number = (label: string, name: string, min: number, max: number, step: number | "any" = "any") =>
    <label className="field"><span>{label}</span>
      <input name={name} type="number" min={min} max={max} step={step} required disabled={disabled} /></label>;
  switch (spell) {
    case "plant_growth": return <>
      <label className="field"><span>Use</span>
        <select name="plant-mode" value={plantMode} onChange={(event) => setPlantMode(event.target.value)} disabled={disabled}>
          <option value="overgrow">Overgrow plants (1 action)</option><option value="enrich">Enrich the land (8 hours)</option>
        </select>
      </label>
      {plantMode === "overgrow" && field("Areas to leave clear (optional)", "plant-exclusions", false, 500)}
    </>;
    case "speak_with_plants": return <label className="field"><span>Effect on plant terrain</span>
      <select name="plant-terrain" disabled={disabled}><option value="unchanged">Leave it as is</option>
        <option value="clear">Clear difficult terrain</option><option value="hinder">Create difficult terrain</option></select>
    </label>;
    case "control_water": return <>
      {number("Cube width in feet", "env-size", 1, 100)}
      <label className="field"><span>Water effect</span>
        <select name="water-control" disabled={disabled} value={water} onChange={(event) => setWater(event.target.value)}>
          {["flood", "wave", "part", "redirect", "whirlpool"].map((mode) => <option key={mode}>{mode}</option>)}
        </select>
      </label>
      {water === "flood" && number("Rise in feet", "flood-rise", 1, 20)}
      {(water === "wave" || water === "redirect") && field("Direction of the water", "water-direction")}
      {water === "whirlpool" && <>{number("Width in feet", "water-width", 50, 100)}{number("Depth in feet", "water-depth", 25, 100)}</>}
    </>;
    case "control_weather": return <>
      {weatherRows.map(([label, choices]) => <fieldset key={label}><legend>{label}</legend>
        {["current", "desired"].map((stage) => <label className="field" key={stage}>
          <span>{stage === "current" ? "Current stage (confirm with DM)" : "Desired stage"}</span>
          <select name={`${stage}-${label}`} defaultValue="" required disabled={disabled}>
            <option value="" disabled>Choose a stage</option>
            {choices.map((choice, index) => <option key={choice} value={index + 1}>{choice}</option>)}
          </select>
        </label>)}
      </fieldset>)}
      {field("New wind direction (optional)", "wind-direction", false)}
      <label><input type="checkbox" required disabled={disabled} /> I have a clear path to the sky.</label>
    </>;
    case "move_earth": return <>
      <label className="field"><span>Terrain material</span><select name="earth-material" disabled={disabled}>
        <option>dirt</option><option>sand</option><option>clay</option></select></label>
      {number("Largest side in feet", "env-size", 1, 40)}
      {number("Shift in feet (up to half the largest side)", "earth-shift", 1, 20)}
      {field("Shape to create", "earth-shape")}
    </>;
    case "mirage_arcane": return <>{number("Miles per side", "env-size", 0.001, 1)}{field("New terrain", "mirage-design", true, 500)}</>;
    case "magnificent_mansion": return <>
      {number("Number of ten-foot cubes", "env-size", 1, 50, 1)}
      {field("Layout and furnishings", "mansion-design", true, 500)}
      {field("Designated guests (optional)", "mansion-guests", false, 500)}
    </>;
    case "demiplane": return <>
      <label className="field"><span>Door destination</span>
        <select name="demiplane-mode" value={roomMode} onChange={(event) => setRoomMode(event.target.value)} disabled={disabled}>
          <option value="create">Create a new demiplane</option><option value="reopen">Reopen an existing demiplane</option>
        </select>
      </label>
      {field("Demiplane name", "demiplane-room")}
      {roomMode === "create" && <label className="field"><span>Room material</span>
        <select name="demiplane-material" disabled={disabled}><option>wood</option><option>stone</option></select>
      </label>}
    </>;
    case "guards_and_wards": return <>
      {number("Warded floor area in square feet", "env-size", 1, 2500)}
      {number("Warded height in feet", "ward-height", 1, 20)}
      {field("Doors to disguise (up to ten)", "ward-doors", false, 500)}
      {field("Exempt creatures (optional)", "ward-exempt", false, 500)}
      {field("Password (optional)", "ward-password", false)}
      <label className="field"><span>Extra ward</span>
        <select name="ward-extra" value={wardExtra} onChange={(event) => setWardExtra(event.target.value)} disabled={disabled}>
          <option value="">None</option>
          {["dancing lights", "magic mouth", "stinking cloud", "gust of wind", "suggestion"].map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      {wardExtra && field("Location and behavior of the extra ward", "ward-extra-detail", true, 500)}
    </>;
    default: return null;
  }
}
