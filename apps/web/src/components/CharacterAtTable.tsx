import { useState } from "react";
import { characterSupplies, type Character } from "@dnd/shared";
import {
  actionSurgeRemaining, canUseMartialArts, channelDivinityRemaining, channelDivinityUses,
  isDevotion, cleansingTouchRemaining, cleansingTouchUses,
  divineSenseRemaining, divineSenseUses,
  relentlessRageDC,
  inspirationUses, kiRemaining, layOnHandsRemaining, rageUses, sorceryPointLimit,
  sorceryPointsRemaining, supportsCombatSpell, wildShapeRemaining, type Spell,
} from "@dnd/rules-engine";

const PIN_LIMIT = 3;

function readPins(key: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(saved)) return [...new Set(saved.filter((item): item is string => typeof item === "string"))].slice(0, PIN_LIMIT);
  } catch {
    // Browser storage may be unavailable.
  }
  return ["attack"];
}

function classResources(character: Character): [string, string][] {
  const { className, level } = character;
  const supplies = characterSupplies(character);
  const charge = (spent?: boolean) => spent ? "Spent" : "Ready";
  switch (className) {
    case "barbarian": {
      const maximum = rageUses(level);
      const values: [string, string][] = [["Rage", Number.isFinite(maximum) ? `${Math.max(0, maximum - (supplies.rageSpent ?? 0))}/${maximum}` : "Unlimited"]];
      if (level >= 11) values.push(["Relentless Rage", `DC ${relentlessRageDC(supplies.relentlessRageAttempts)}`]);
      return values;
    }
    case "bard": {
      const maximum = inspirationUses(character);
      return [["Bardic Inspiration", `${Math.max(0, maximum - (supplies.inspirationSpent ?? 0))}/${maximum}`]];
    }
    case "cleric":
      return level >= 2 ? [["Channel Divinity", `${channelDivinityRemaining(character)}/${channelDivinityUses(level)}`]] : [];
    case "druid":
      return level >= 2 ? [["Wild Shape", level >= 20 ? "Unlimited" : `${wildShapeRemaining(character)}/2`]] : [];
    case "fighter":
      return level >= 2
        ? [["Second Wind", charge(supplies.secondWindSpent)], ["Action Surge", `${actionSurgeRemaining(character)}/${level >= 17 ? 2 : 1}`]]
        : [["Second Wind", charge(supplies.secondWindSpent)]];
    case "monk":
      return level >= 2 ? [["Ki", `${kiRemaining(character)}/${level}`]] : [];
    case "paladin": {
      const values: [string, string][] = [["Lay on Hands", `${layOnHandsRemaining(character)}/${5 * level} HP`]];
      values.push(["Divine Sense", `${divineSenseRemaining(character)}/${divineSenseUses(character)}`]);
      if (isDevotion(character, 20)) values.push(["Holy Nimbus", charge(supplies.holyNimbusSpent)]);
      if (isDevotion(character)) values.push(["Channel Divinity", `${channelDivinityRemaining(character)}/1`]);
      if (level >= 14) values.push(["Cleansing Touch", `${cleansingTouchRemaining(character)}/${cleansingTouchUses(character)}`]);
      return values;
    }
    case "sorcerer":
      return sorceryPointLimit(character) ? [["Sorcery Points", `${sorceryPointsRemaining(character)}/${sorceryPointLimit(character)}`]] : [];
    case "warlock":
      return level >= 20 ? [["Eldritch Master", charge(supplies.eldritchMasterSpent)]] : [];
    case "wizard":
      return [["Arcane Recovery", charge(supplies.arcaneRecoverySpent)]];
    default:
      return [];
  }
}

export default function CharacterAtTable({ character, weaponName, spells, slots, slotUsage, concentration, onChoose }: {
  character: Character;
  weaponName: string;
  spells: Spell[];
  slots: number[];
  slotUsage: number[];
  concentration?: string;
  onChoose?: (action: string) => void;
}) {
  const storageKey = `lorekeeper.action-pins.v1.${character.campaignId}.${character.id}`;
  const [savedPins, setSavedPins] = useState(() => readPins(storageKey));
  const options = [
    { id: "attack", name: `Attack · ${weaponName}` },
    ...(canUseMartialArts(character) ? [{ id: "unarmed", name: "Unarmed Strike" }] : []),
    ...spells.filter((spell) => supportsCombatSpell(spell) && spell.key !== "mass_heal")
      .map(({ key, name }) => ({ id: key, name })),
  ];
  const pinned = savedPins.flatMap((id) => options.find((option) => option.id === id) ?? []);
  const resources = classResources(character);
  const die = character.supplies?.carriedInspiration;
  if (die) resources.push(["Bardic Inspiration received", `d${die.sides} · ${die.rounds} rounds left`]);
  const tracksConcentration = Boolean(concentration) || spells.some((spell) => spell.concentration || spell.ritual?.concentration);

  function togglePin(id: string) {
    const active = pinned.map((option) => option.id);
    const next = active.includes(id) ? active.filter((pin) => pin !== id) : [...active, id];
    if (next.length > PIN_LIMIT) return;
    setSavedPins(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Pins still work for this visit.
    }
  }

  return (
    <section className="sheet-at-table" aria-label="At the table">
      <h3>At the table</h3>
      {(tracksConcentration || resources.length > 0) && <dl className="sheet-table-resources">
        {tracksConcentration && <div><dt>Concentration</dt><dd>{concentration ?? "None"}</dd></div>}
        {resources.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl>}
      {slots.some(Boolean) && <div className="sheet-line">
        <span>{character.className === "warlock" ? "Pact slots" : "Spell slots"}</span>
        <div className="slot-rows">
          {slots.map((max, index) => max > 0 && <div className="slot-row" key={index + 1}>
            <span className="slot-level" aria-label={`Level ${index + 1}`}>L{index + 1}</span>
            <span className="slot-pips" aria-hidden="true">
              {max <= 10 && Array.from({ length: max }, (_, pip) =>
                <span key={pip} className={`slot-pip${pip < slotUsage[index] ? " used" : ""}`} />)}
            </span>
            <span className="slot-count">{max - slotUsage[index]}/{max}</span>
          </div>)}
        </div>
      </div>}
      <div className="sheet-pinned-actions" role="group" aria-label="Pinned actions">
        {pinned.map(({ id, name }) => <button key={id} type="button" className="ghost-button"
          disabled={!onChoose} onClick={() => onChoose?.(id)}>{name}</button>)}
        {pinned.length === 0 && <p className="muted small">Pin an action to keep it handy.</p>}
      </div>
      <p className="muted small">{onChoose ? "Open the combat picker with an action selected." : "Use pinned actions when you can plan or act in combat."}</p>
      <details className="sheet-pin-editor">
        <summary>Pin actions ({pinned.length}/{PIN_LIMIT})</summary>
        <div className="sheet-pinned-actions">
          {options.map(({ id, name }) => {
            const selected = pinned.some((option) => option.id === id);
            return <button key={id} type="button" className="ghost-button" aria-pressed={selected}
              disabled={!selected && pinned.length >= PIN_LIMIT} onClick={() => togglePin(id)}>{name}</button>;
          })}
        </div>
      </details>
    </section>
  );
}
