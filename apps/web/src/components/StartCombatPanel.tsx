import { useId, useState } from "react";
import {
  DEFAULT_COMBAT_APPROACH_FEET,
  EncounterPresetSchema,
  RecurringGhostKeySchema,
  EncounterTaskInputSchema,
  EncounterTaskKindSchema,
  ENCOUNTER_TASK_LABELS,
  encounterOpeningLine,
  encounterMonsters,
  plannedPartySize,
  type CampaignDifficulty,
  type CampaignPlan,
  type Character,
  type CombatState,
  type EncounterPreset,
   type EncounterTaskInput,
   type DivineSenseSite,
  type AmbushSide,
  type PartyScenes,
} from "@dnd/shared";
import {
  BESTIARY,
  MAX_ENCOUNTER_GROUPS,
  MAX_ENCOUNTER_MONSTERS,
  MAX_MONSTERS_PER_GROUP,
  MONSTER_KEYS,
  balanceEncounter,
  encounterBudget,
  encounterLayout,
  formatMonsterSaves,
  randomEncounter,
  scoreEncounter,
} from "@dnd/rules-engine";
import { api } from "../api";
import EncounterLayoutPanel from "./EncounterLayoutPanel";

const CREATURE_PAGE_SIZE = 12;
const creatureCatalog = [...MONSTER_KEYS].sort((a, b) => BESTIARY[a].name.localeCompare(BESTIARY[b].name));

interface Props {
  token: string;
  disabled?: boolean;
  plan?: CampaignPlan;
  party: Character[];
  characterLabel?: (character: { name: string; playerId?: string | null }) => string;
  scenes?: PartyScenes;
  difficulty?: CampaignDifficulty;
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
  party,
  characterLabel = ({ name }) => name,
  scenes,
  difficulty,
  onStarted,
  onError,
}: Props) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [ghostKey, setGhostKey] = useState("");
  const [reason, setReason] = useState("");
  const [approachFeet, setApproachFeet] = useState<Record<string, string>>({});
  const [awareScenes, setAwareScenes] = useState<Record<string, boolean>>({});
  const [layout, setLayout] = useState<EncounterPreset | "">("close-quarters");
   const [tasks, setTasks] = useState<EncounterTaskInput[]>([]);
   const [divineSenseSites, setDivineSenseSites] = useState<DivineSenseSite[]>([]);
   const [siteName, setSiteName] = useState("");
   const [siteType, setSiteType] = useState<DivineSenseSite["type"]>("consecrated");
   const [siteZone, setSiteZone] = useState("");
  const [taskKind, setTaskKind] = useState<EncounterTaskInput["kind"]>("lock");
  const [taskName, setTaskName] = useState("");
  const [taskZone, setTaskZone] = useState("");
  const [taskDc, setTaskDc] = useState("15");
  const [starting, setStarting] = useState(false);
  const [selectedEncounter, setSelectedEncounter] = useState("");
  const [balance, setBalance] = useState(true);
  const [surprised, setSurprised] = useState<string[]>([]);
  const [ambushBy, setAmbushBy] = useState<AmbushSide | "">("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [creatureSearch, setCreatureSearch] = useState("");
  const [creatureLimit, setCreatureLimit] = useState(CREATURE_PAGE_SIZE);
  const previewId = useId();

  const recurringGhost = counts.ghost === 1 ? ghostKey.trim() || undefined : undefined;
  const monsters = MONSTER_KEYS.flatMap((kind) => counts[kind] ? [{
    kind, count: counts[kind]!, name: names[kind]?.trim() || undefined,
    ...(kind === "ghost" && recurringGhost && { ghostKey: recurringGhost }),
  }] : []);
  const creatureQuery = creatureSearch.trim().toLowerCase();
  const matches = creatureCatalog.filter((kind) => !creatureQuery ||
    BESTIARY[kind].name.toLowerCase().includes(creatureQuery));
  const budget = encounterBudget(party, difficulty);
  const proposed = scoreEncounter(budget, monsters);
  const allowedRoster = monsters.length <= MAX_ENCOUNTER_GROUPS && proposed.count <= MAX_ENCOUNTER_MONSTERS;
  const balanced = balance && allowedRoster && monsters.length > 0 ? balanceEncounter(party, monsters, difficulty) : null;
  const enemies = (balanced?.monsters ?? monsters).flatMap(({ kind, count, name }) =>
    Array.from({ length: count }, (_, index) => ({
      key: `monster:${kind}:${name ?? ""}:${index}`, name: `${name ?? BESTIARY[kind].name}${count > 1 ? ` ${index + 1}` : ""}`,
    })));
  const consciousHeroes = party.filter(({ hp }) => hp > 0);
  const distantScenes = scenes?.slice(1) ?? [];
  const approaches = distantScenes.map(({ location }) => ({
    location,
    distanceFeet: Number(approachFeet[location] || DEFAULT_COMBAT_APPROACH_FEET),
    aware: awareScenes[location] ?? false,
  }));
  const canStart = !starting && !disabled && allowedRoster && budget.heroes > 0 &&
    (!recurringGhost || RecurringGhostKeySchema.safeParse(recurringGhost).success) &&
    proposed.count > 0 && (!balance || balanced !== null) &&
    approaches.every(({ distanceFeet }) => Number.isInteger(distanceFeet) && distanceFeet > 0 && distanceFeet <= 1_000_000);
  const partySize = party.length;
  const range = plan?.partyRange;
  const rosterSize = range ? plannedPartySize(range, partySize) : partySize;
  const selected = selectedEncounter !== "" ? plan?.encounters[Number(selectedEncounter)] : undefined;
  const selectedLayout = layout ? encounterLayout(layout) : undefined;
  const previewLayout = previewOpen ? selectedLayout : undefined;
  const taskDraft = EncounterTaskInputSchema.safeParse({
    kind: taskKind, name: taskName, zoneId: taskZone || selectedLayout?.partyStart,
    dc: taskKind === "use-object" ? undefined : Number(taskDc),
  });
  const previewCombat: CombatState | undefined = previewLayout && {
    active: false, layout: previewLayout, round: 1, turnIndex: 0,
    combatants: party.map(({ id, name, playerId, hp, maxHp, ac }) => ({
      id, name, playerId, hp, maxHp, ac, kind: "pc", conditions: [], initiative: 0, zoneId: previewLayout.partyStart,
    })),
  };

  const loadRoster = () => {
    if (!selected || !rosterSize) return;
    const nextCounts: Record<string, number> = {};
    for (const monster of encounterMonsters(selected, rosterSize)) {
      nextCounts[monster] = (nextCounts[monster] ?? 0) + 1;
    }
    setCounts(nextCounts);
    setNames({});
    setGhostKey("");
  };

  const setCount = (kind: string, value: number) => {
    const clamped = Math.max(0, Math.min(MAX_MONSTERS_PER_GROUP, Math.floor(value) || 0));
    setCounts((previous) => ({ ...previous, [kind]: clamped }));
  };

  const rollRoster = () => {
    const encounter = randomEncounter(party, difficulty);
    if (!encounter) return;
    setCounts(Object.fromEntries(encounter.monsters.map(({ kind, count }) => [kind, count])));
    setNames({});
    setGhostKey("");
    setBalance(true);
  };

  const scoreLabel = ({ difficulty, adjustedXp }: ReturnType<typeof scoreEncounter>) =>
    `${difficulty} · ${adjustedXp} adjusted XP`;

  const start = async () => {
    if (!canStart) return;
    setStarting(true);
    try {
      const heroIds = consciousHeroes.filter(({ id, feats }) => !feats.includes("alert") && surprised.includes(`hero:${id}`)).map(({ id }) => id);
      const monsterIndices = enemies.flatMap(({ key }, index) => surprised.includes(key) ? [index] : []);
      await api.startCombat(token, {
        monsters,
        balance,
        reason: reason.trim() || undefined,
         layout: layout || undefined,
          ...(tasks.length && { tasks }),
          ...(divineSenseSites.length && { divineSenseSites }),
        ...(approaches.length && { approaches }),
        ...(ambushBy ? { ambushBy } : heroIds.length || monsterIndices.length ? { surprise: { heroIds, monsterIndices } } : {}),
      });
      setCounts({});
      setNames({});
      setGhostKey("");
       setReason("");
       setTasks([]);
       setTaskName("");
      setApproachFeet({});
      setAwareScenes({});
      setSurprised([]);
      setAmbushBy("");
      onStarted();
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setStarting(false);
    }
  };

  const surpriseChoice = (key: string, name: string, immune = false) => (
    <label key={key}>
      <input
        type="checkbox"
        checked={!immune && surprised.includes(key)}
        disabled={disabled || starting || immune}
        onChange={(event) => {
          const checked = event.target.checked;
          setSurprised((previous) => checked ? [...previous, key] : previous.filter((entry) => entry !== key));
        }}
      />
      {name}{immune ? " (Alert)" : ""}
    </label>
  );

  return (
    <div className="start-combat">
      <p className="muted small">
        Choose enemies to throw at the party. Initiative is rolled by the engine
        and enemy turns are resolved automatically.
      </p>

      {plan && rosterSize > 0 && (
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

      <button type="button" className="ghost-button" onClick={rollRoster} disabled={disabled || !budget.heroes}>
        Roll random roster
      </button>

      <label>
        <input type="checkbox" checked={balance} onChange={(event) => setBalance(event.target.checked)} />
        Balance enemy counts for this scene
      </label>
      {budget.heroes > 0 ? (
        <p className="muted small">
          {budget.heroes} conscious {budget.heroes === 1 ? "hero" : "heroes"} · Target: {budget.target} ({budget.minimum} to under {budget.ceiling} adjusted XP).
          {proposed.count > 0 && ` Selected: ${scoreLabel(proposed)}.`}
        </p>
      ) : (
        <p className="muted small">Combat needs at least one conscious hero in this scene.</p>
      )}
      {!allowedRoster && <p className="small">Choose at most {MAX_ENCOUNTER_GROUPS} kinds and {MAX_ENCOUNTER_MONSTERS} monsters.</p>}
      {balance && allowedRoster && proposed.count > 0 && budget.heroes > 0 && (
        <p className="small" aria-live="polite">
          {balanced
            ? `Balanced roster: ${balanced.monsters.map(({ kind, count, name }) => `${count} × ${name ?? BESTIARY[kind].name}`).join(", ")} (${scoreLabel(balanced.score)}).`
            : "No suitable fight with these enemies. Choose weaker foes or turn off balancing to use the exact roster."}
          {balanced && balanced.score.difficulty !== budget.target && " These enemies cannot reach the target difficulty."}
        </p>
      )}

      <section aria-label="Selected roster" className="encounter-roster">
        <h3>Selected roster · {proposed.count}</h3>
        {!monsters.length && <p className="muted small">Add creatures below or load a roster above.</p>}
        {monsters.length > 0 && <ul className="monster-picker">
          {monsters.map(({ kind, count }) => {
            const monster = BESTIARY[kind];
            return (
              <li key={kind} className="monster-row chosen">
                <div className="monster-info">
                  <strong>{monster.name}</strong>
                  <span className="monster-stats">
                    {monster.hp} HP · AC {monster.ac} · ATK +{monster.attackBonus} ·{" "}
                    {monster.damage} · {monster.xp} XP
                  </span>
                  <span className="monster-stats">saves {formatMonsterSaves(monster)}</span>
                  <label className="field">
                    <span>Public name (optional)</span>
                    <input value={names[kind] ?? ""} maxLength={80} placeholder={monster.name}
                      onChange={(event) => setNames({ ...names, [kind]: event.target.value })} />
                  </label>
                  {kind === "ghost" && count === 1 && <label className="field">
                    <span>Recurring ghost key (private, optional)</span>
                    <input value={ghostKey} maxLength={64} placeholder="e.g. abbey-ghost"
                      onChange={(event) => setGhostKey(event.target.value)} />
                    <span className="small">Reuse this key for the same ghost. Use letters, digits, hyphens or underscores, starting with a letter or digit.</span>
                  </label>}
                </div>
                <input
                  className="monster-count"
                  type="number"
                  min={1}
                  max={MAX_MONSTERS_PER_GROUP}
                  value={count}
                  onChange={(event) => setCount(kind, Math.max(1, Number(event.target.value)))}
                  aria-label={`${monster.name} count`}
                />
                <button className="ghost-button" type="button" aria-label={`Remove ${monster.name}`}
                  onClick={() => {
                    setCount(kind, 0);
                    setNames((previous) => ({ ...previous, [kind]: "" }));
                    if (kind === "ghost") setGhostKey("");
                  }}>Remove</button>
              </li>
            );
          })}
        </ul>}
      </section>

      <label className="field">
        <span>Encounter layout</span>
        <select value={layout} onChange={(event) => {
          setLayout(event.target.value ? EncounterPresetSchema.parse(event.target.value) : "");
          setTasks([]);
           setTaskZone("");
           setDivineSenseSites([]);
           setSiteZone("");
        }}>
          <option value="close-quarters">Close quarters · 10 ft between sides</option>
          <option value="open-approach">Open approach · 40 ft between sides</option>
          <option value="barricaded-approach">Barricaded approach · half cover and difficult terrain</option>
          <option value="shadowed-ruins">Shadowed ruins · fog, rubble, and a blind corner</option>
          <option value="unlit-cavern">Unlit cavern · natural darkness and long sightlines</option>
         <option value="rocky-escarpment">Rocky escarpment · a climbing shortcut and a switchback</option>
         <option value="raised-landing">Raised landing · a 4-ft high jump or stairs</option>
          <option value="flooded-crossing">Flooded crossing · a swim or a longer footbridge route</option>
          <option value="submerged-grotto">Submerged grotto · underwater routes and a dry exit</option>
          <option value="broken-bridge">Broken bridge · fly across or take the ravine path</option>
          <option value="earthen-bank">Earthen bank · burrow through or go around</option>
          <option value="snowbound-pass">Snowbound pass · snowy terrain and an icy drift</option>
          <option value="sunlit-clearing">Sunlit clearing · open sunlight and shaded edges</option>
          <option value="">Theater of the mind · no measured positions</option>
        </select>
      </label>
      {selectedLayout && <details>
        <summary>Encounter tasks</summary>
        <p className="muted small">Add visible tasks that heroes can attempt when they reach the zone. A Thief can use Fast Hands to attempt one as a bonus action.</p>
        <label className="field">Task
          <select value={taskKind} onChange={event => setTaskKind(EncounterTaskKindSchema.parse(event.target.value))}>
            {EncounterTaskKindSchema.options.map(kind => <option key={kind} value={kind}>{ENCOUNTER_TASK_LABELS[kind]}</option>)}
          </select>
        </label>
        <label className="field">Object or task name
          <input value={taskName} maxLength={80} onChange={event => setTaskName(event.target.value)} />
        </label>
        <label className="field">Zone
          <select value={taskZone || selectedLayout.partyStart} onChange={event => setTaskZone(event.target.value)}>
            {selectedLayout.zones.map(zone => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
          </select>
        </label>
        {taskKind !== "use-object" && <label className="field">Check DC
          <input type="number" min={1} max={30} step={1} value={taskDc} onChange={event => setTaskDc(event.target.value)} />
        </label>}
        <button type="button" className="ghost-button" disabled={disabled || starting || !taskDraft.success || tasks.length >= 12}
          onClick={() => {
            if (!taskDraft.success) return;
            setTasks([...tasks, taskDraft.data]);
            setTaskName("");
          }}>Add task</button>
        <ul>
          {tasks.map((task, index) => <li key={index}>
            {task.name} · {ENCOUNTER_TASK_LABELS[task.kind]} · {selectedLayout.zones.find(zone => zone.id === task.zoneId)?.name}
            <button type="button" className="ghost-button" disabled={starting} onClick={() => setTasks(tasks.filter((_, i) => i !== index))}>
              Remove {task.name}
            </button>
          </li>)}
        </ul>
      </details>}
       {selectedLayout && <details>
         <summary>Divine Sense sites</summary>
         <label className="field">Place or object <input maxLength={80} value={siteName} onChange={event => setSiteName(event.target.value)} /></label>
         <label className="field">Presence <select value={siteType} onChange={event =>
           setSiteType(event.target.value === "desecrated" ? "desecrated" : "consecrated")}>
           <option value="consecrated">Consecrated</option><option value="desecrated">Desecrated</option>
         </select></label>
         <label className="field">Zone <select value={siteZone || selectedLayout.partyStart} onChange={event => setSiteZone(event.target.value)}>
           {selectedLayout.zones.map(zone => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
         </select></label>
         <button type="button" className="ghost-button" disabled={disabled || starting || !siteName.trim() || divineSenseSites.length >= 12}
           onClick={() => {
             setDivineSenseSites([...divineSenseSites, { name: siteName.trim(), zoneId: siteZone || selectedLayout.partyStart, type: siteType }]);
             setSiteName("");
           }}>Add site</button>
         <ul>{divineSenseSites.map((site, index) => <li key={index}>{site.type} {site.name}
           <button type="button" className="ghost-button" disabled={starting}
             onClick={() => setDivineSenseSites(divineSenseSites.filter((_, i) => i !== index))}>Remove</button>
         </li>)}</ul>
       </details>}
       {distantScenes.length > 0 && <fieldset>
        <legend>Travel to {scenes?.[0]?.location}</legend>
        <p className="muted small">Estimate the route in feet. Give heroes a travel choice only if they can see or hear the fight, or have received a warning.</p>
        {distantScenes.map(({ location }) => (
          <div key={location}>
            <label className="field">
              <span>Distance from {location} (ft)</span>
              <input type="number" min={1} max={1_000_000} step={1} placeholder={String(DEFAULT_COMBAT_APPROACH_FEET)}
                value={approachFeet[location] ?? ""} onChange={(event) =>
                  setApproachFeet({ ...approachFeet, [location]: event.target.value })} />
            </label>
            <label>
              <input type="checkbox" checked={awareScenes[location] ?? false} onChange={(event) =>
                setAwareScenes({ ...awareScenes, [location]: event.target.checked })} />
              Heroes at {location} are aware of the fight
            </label>
          </div>
        ))}
      </fieldset>}
      <details>
        <summary>Ambush and surprise (optional)</summary>
        <label className="field">
          <span>Determine surprise</span>
          <select value={ambushBy} onChange={(event) => {
            const side = event.target.value;
            setAmbushBy(side === "heroes" || side === "monsters" ? side : "");
          }}>
            <option value="">Choose surprised creatures manually</option>
            <option value="heroes">Roll Stealth for the heroes</option>
            <option value="monsters">Roll Stealth for the enemies</option>
          </select>
        </label>
        {ambushBy ? <p className="muted small">Choose this when the entire attacking side is concealed. The engine compares Stealth checks to each defender’s passive Perception. Motionless creatures with False Appearance don’t roll.</p> : (
          <>
            <p className="muted small">Mark the creatures that did not notice a threat. They cannot move or act on their first turn, or react before it ends.</p>
            <fieldset>
              <legend>Surprised heroes</legend>
              {consciousHeroes.map((hero) => surpriseChoice(`hero:${hero.id}`, characterLabel(hero), hero.feats.includes("alert")))}
            </fieldset>
            <fieldset>
              <legend>Surprised enemies</legend>
              {enemies.map(({ key, name }) => surpriseChoice(key, name))}
            </fieldset>
          </>
        )}
      </details>
      <label className="field">
        <span>Opening narration (optional)</span>
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="A warning whistle cuts through the trees. Two wiry figures in patched leather step into the path. One keeps glancing over a shoulder while the other raises a spear to bar the way."
          rows={3}
          maxLength={800}
        />
      </label>

      <details className="encounter-creature-browser">
        <summary>Add creatures</summary>
        <label className="field">
          <span>Search creatures</span>
          <input type="search" value={creatureSearch} onChange={(event) => {
            setCreatureSearch(event.target.value);
            setCreatureLimit(CREATURE_PAGE_SIZE);
          }} />
        </label>
        <p className="muted small" role="status">{matches.length ? `Showing ${Math.min(creatureLimit, matches.length)} of ${matches.length} creatures` : "No creatures match."}</p>
        <ul className="monster-picker">
          {matches.slice(0, creatureLimit).map((kind) => {
            const monster = BESTIARY[kind];
            const atLimit = counts[kind] >= MAX_MONSTERS_PER_GROUP || proposed.count >= MAX_ENCOUNTER_MONSTERS ||
              (!counts[kind] && monsters.length >= MAX_ENCOUNTER_GROUPS);
            return <li key={kind} className="monster-row">
              <div className="monster-info">
                <strong>{monster.name}</strong>
                <span className="monster-stats">{monster.xp} XP · {monster.hp} HP · AC {monster.ac}</span>
                <span className="monster-blurb">{monster.blurb}</span>
              </div>
              <button className="ghost-button" type="button" aria-label={`Add ${monster.name}`}
                disabled={atLimit} onClick={() => setCount(kind, (counts[kind] ?? 0) + 1)}>
                Add{counts[kind] > 0 ? ` (${counts[kind]})` : ""}
              </button>
            </li>;
          })}
        </ul>
        {matches.length > creatureLimit && <button className="ghost-button" type="button"
          onClick={() => setCreatureLimit(creatureLimit + CREATURE_PAGE_SIZE)}>Show more creatures</button>}
      </details>

      <div id={previewId} className="encounter-setup-preview" hidden={!previewOpen} tabIndex={-1}>
        {previewOpen && <div className="encounter-setup-preview-pages">
          <section className="encounter-preview-opening" aria-label="Public opening narration">
            <p className="eyebrow">Public opening</p>
            <p>{encounterOpeningLine(reason)}</p>
            {party.length > 0 && <p className="small"><strong>In this scene:</strong> {party.map(characterLabel).join(", ")}</p>}
            <p className="small muted">Enemy details and rolled initiative aren’t part of the preview.</p>
          </section>
          {previewCombat ? <EncounterLayoutPanel key={layout} combat={previewCombat} characterLabel={characterLabel} setupPreview />
            : <p className="small muted">Theater of the mind · no map or measured starting positions.</p>}
        </div>}
      </div>

      <footer className="encounter-setup-controls">
        <button type="button" className="ghost-button" aria-expanded={previewOpen} aria-controls={previewId}
          onClick={() => {
            setPreviewOpen(!previewOpen);
            if (!previewOpen) window.requestAnimationFrame(() => document.getElementById(previewId)?.focus());
          }}>
          {previewOpen ? "Hide preview" : "Preview the player view"}
        </button>
        <button type="button" className="primary-button" onClick={() => void start()} disabled={!canStart}>
          {starting ? "Rolling initiative…" : proposed.count > 0
            ? `Start combat (${balanced?.score.count ?? proposed.count})` : "Start combat"}
        </button>
      </footer>
    </div>
  );
}
