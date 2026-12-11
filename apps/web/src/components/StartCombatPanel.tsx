import { useState } from "react";
import {
  EncounterPresetSchema,
  encounterMonsters,
  plannedPartySize,
  type CampaignPlan,
  type EncounterPreset,
} from "@dnd/shared";
import {
  BESTIARY,
  MONSTER_KEYS,
  formatMonsterSaves,
} from "@dnd/rules-engine";
import { api } from "../api";

interface Props {
  token: string;
  disabled?: boolean;
  plan?: CampaignPlan;
  partySize: number;
  onStarted: () => void;
  onError: (message: string) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Host-only controls for starting a fight without waiting on the language
 * model. The rules engine rolls initiative and the server resolves enemy
 * turns deterministically.
 */
export default function StartCombatPanel({
  token,
  disabled = false,
  plan,
  partySize,
  onStarted,
  onError,
}: Props) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [layout, setLayout] = useState<EncounterPreset | "">("close-quarters");
  const [starting, setStarting] = useState(false);
  const [selectedEncounter, setSelectedEncounter] = useState("");

  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const range = plan?.partyRange;
  const rosterSize = range && plannedPartySize(range, partySize);
  const selected = selectedEncounter !== "" ? plan?.encounters[Number(selectedEncounter)] : undefined;

  const loadRoster = () => {
    if (!selected || !rosterSize) return;
    const nextCounts: Record<string, number> = {};
    for (const monster of encounterMonsters(selected, rosterSize)) {
      nextCounts[monster] = (nextCounts[monster] ?? 0) + 1;
    }
    setCounts(nextCounts);
  };

  const setCount = (kind: string, value: number) => {
    const clamped = Math.max(0, Math.min(12, Math.floor(value) || 0));
    setCounts((previous) => ({ ...previous, [kind]: clamped }));
  };

  const start = async () => {
    if (total === 0 || starting || disabled) return;
    const monsters = MONSTER_KEYS.filter((kind) => (counts[kind] ?? 0) > 0).map(
      (kind) => ({ kind, count: counts[kind] ?? 0 }),
    );
    setStarting(true);
    try {
      await api.startCombat(token, {
        monsters,
        reason: reason.trim() || undefined,
        layout: layout || undefined,
      });
      setCounts({});
      setReason("");
      onStarted();
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="start-combat">
      <p className="muted small">
        Choose enemies to throw at the party. Initiative is rolled by the engine
        and enemy turns are resolved automatically.
      </p>

      {plan && rosterSize && (
        <>
          <label className="field">
            <span>Prepared encounter</span>
            <select value={selectedEncounter} onChange={(event) => setSelectedEncounter(event.target.value)}>
              <option value="">Choose an encounter</option>
              {plan.encounters.map(({ kind, areaId, prep, setup }, index) => kind === "combat" && (
                <option key={index} value={index}>
                  Act {prep?.act} · {plan.areas.find(({ id }) => id === areaId)?.name} · {setup}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="ghost-button" onClick={loadRoster} disabled={!selected || !partySize}>
            Load {rosterSize}-hero roster
          </button>
        </>
      )}

      <ul className="monster-picker">
        {MONSTER_KEYS.map((kind) => {
          const monster = BESTIARY[kind];
          const count = counts[kind] ?? 0;
          return (
            <li key={kind} className={`monster-row${count > 0 ? " chosen" : ""}`}>
              <div className="monster-info">
                <strong>{monster.name}</strong>
                <span className="monster-stats">
                  {monster.hp} HP · AC {monster.ac} · ATK +{monster.attackBonus} ·{" "}
                  {monster.damage} · {monster.xp} XP
                </span>
                <span className="monster-stats">
                  saves {formatMonsterSaves(monster)}
                </span>
                <span className="monster-blurb">{monster.blurb}</span>
              </div>
              <input
                className="monster-count"
                type="number"
                min={0}
                max={12}
                value={count}
                onChange={(event) => setCount(kind, Number(event.target.value))}
                aria-label={`${monster.name} count`}
              />
            </li>
          );
        })}
      </ul>

      <label className="field">
        <span>Encounter layout</span>
        <select value={layout} onChange={(event) => {
          setLayout(event.target.value ? EncounterPresetSchema.parse(event.target.value) : "");
        }}>
          <option value="close-quarters">Close quarters · 10 ft between sides</option>
          <option value="open-approach">Open approach · 40 ft between sides</option>
          <option value="barricaded-approach">Barricaded approach · half cover and difficult terrain</option>
          <option value="shadowed-ruins">Shadowed ruins · fog, rubble, and a blind corner</option>
          <option value="">Theater of the mind · no measured positions</option>
        </select>
      </label>
      <label className="field">
        <span>Battle cry (optional)</span>
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Ambush on the forest road"
          maxLength={120}
        />
      </label>

      <button
        type="button"
        className="primary-button"
        onClick={() => void start()}
        disabled={starting || disabled || total === 0}
      >
        {starting
          ? "Rolling initiative…"
          : total === 0
            ? "Select enemies"
            : `Start combat (${total})`}
      </button>
    </div>
  );
}
