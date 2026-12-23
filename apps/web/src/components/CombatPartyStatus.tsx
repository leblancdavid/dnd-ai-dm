import { combatantReadiness, type Combatant, type CombatState } from "@dnd/shared";
import { combatEnemyLabels } from "./CombatEnemyOptions";
import ActionIcon from "./ActionIcon";
import CombatantToken from "./CombatantToken";
import { useEffect, useRef, useState } from "react";
import { SPELLS, canLocateCombatant, combatConditions, hasAttackHelp, hasAuraOfCourage, hasConcentrationWard, hasMindlessRage, healingBlocked, isCombatTarget, isSilenced, lifeAtZero, partySide, wildShapeStats } from "@dnd/rules-engine";
import { lifeLabel } from "../format";

export function HitPointChange({ hp }: { hp: number }) {
  const previous = useRef(hp);
  const [change, setChange] = useState(0);
  useEffect(() => {
    if (previous.current === hp) return;
    setChange(hp - previous.current);
    previous.current = hp;
    const timer = window.setTimeout(() => setChange(0), 1500);
    return () => window.clearTimeout(timer);
  }, [hp]);
  return change ? <span key={hp} aria-hidden="true" className="hp-change" data-heal={change > 0}>
    {change > 0 ? "+" : ""}{change} HP
  </span> : null;
}

export function combatEffectLabels(combat: CombatState, actor: Combatant): string[] {
  const conditions = combatConditions(actor, combat);
  const vulnerabilities = actor.vulnerabilities?.map(({ type }) => type) ?? [];
  const concentration = actor.concentration;
  return [...new Set([
    ...conditions.map((condition) => condition.charAt(0).toUpperCase() + condition.slice(1)),
    actor.surprised && "Surprised",
    actor.withdrawn && "Retreated",
    actor.kind === "pc" && actor.hp === 0 && lifeLabel(lifeAtZero(actor)),
    actor.shielded && "Shield",
    actor.divineSenseEndsRound && "Divine Sense",
    actor.holyNimbusExpiresRound && !actor.antimagicSuppressed && "Holy Nimbus",
    actor.sacredWeapon && !actor.antimagicSuppressed && `Sacred Weapon (${actor.sacredWeapon.offhand ? "offhand" : "main hand"})`,
    hasAuraOfCourage(combat, actor) && "Aura of Courage",
    actor.devotionProtected && "Aura of Devotion",
    (actor.devotionLevel ?? 0) >= 15 && !actor.antimagicSuppressed && "Purity of Spirit",
    actor.rage && (actor.rage.frenzyFromRound ? "Frenzied Rage" : "Raging"),
    actor.exhaustion && `Exhaustion ${actor.exhaustion}`,
    hasMindlessRage(actor) && "Mindless Rage",
    actor.rage?.relentless && "Relentless Rage enabled",
    actor.reckless && "Reckless",
    actor.hiding && `Hidden from ${actor.hiding.from.length}`,
    actor.wildShape && `${actor.wildShape.magic ? SPELLS[actor.wildShape.magic.spell].name : "Wild Shape"} · ${wildShapeStats(actor)?.name ?? "Beast form"}`,
    actor.emptyBodyExpiresRound !== undefined && "Empty Body",
    vulnerabilities.length > 0 && `Vulnerable to ${vulnerabilities.includes("all") ? "all damage types" : [...new Set(vulnerabilities)].join(", ")}`,
    actor.mockeryExpiresRound !== undefined && "Vicious Mockery: next attack disadvantaged",
    actor.inspiration && `Inspiration d${actor.inspiration.sides} · ${actor.inspiration.expiresRound - combat.round} rounds left`,
    ...combat.combatants.flatMap(helper => {
      if (helper.checkHelp?.targetId !== actor.id) return [];
      const { check } = helper.checkHelp;
      const task = check.kind === "search" ? "Search" : check.kind === "medicine"
        ? `Medicine for ${combat.combatants.find(c => c.id === check.patientId)?.name ?? "ally"}`
        : combat.layout?.tasks?.find(t => t.id === check.taskId)?.name;
      return task ? [`${helper.name} helps: ${task}`] : [];
    }),
    actor.temporaryHp?.amount && `${actor.temporaryHp.amount} temporary HP`,
    Boolean(actor.heroism?.length) && "Heroism",
    actor.poisonProtectionExpiresRound !== undefined && "Protected from poison",
    actor.deathWardExpiresRound !== undefined && "Death Ward",
    actor.shillelagh && "Shillelagh",
    concentration && `Concentrating: ${SPELLS[concentration.spell].name}${concentration.energyType ? ` (${concentration.energyType})` : ""}`,
    actor.aid && `Aid: +${actor.aid.amount} max HP`,
    Boolean(actor.acidArrows?.length) && "Acid Arrow: lingering damage",
    actor.ignited && "Burning",
    healingBlocked(actor) && "Cannot heal",
    isSilenced(combat, actor) && "Silenced",
    ...[...new Set(actor.timedEffects?.map(({ spell }) => spell))].map((spell) =>
      spell === "sanctuary" && actor.timedEffects?.some((effect) => effect.tranquility) ? "Tranquility (Sanctuary)"
        : spell === "ray_of_frost" ? "Ray of Frost: −10 ft speed"
        : spell === "longstrider" ? "Longstrider: +10 ft speed"
          : spell === "holy_aura_blindness" ? "Holy Aura blindness" : SPELLS[spell].name),
    ...(["shield_of_faith", "stoneskin", "barkskin", "protection_from_evil_and_good"] as const)
      .filter((spell) => hasConcentrationWard(combat, actor, spell))
      .map((spell) => SPELLS[spell].name),
  ].filter((label): label is string => typeof label === "string" && label.length > 0))];
}

interface Targeting {
  options: { candidate: Combatant; inRange: boolean; distance: number | null; approach?:{feet:number} }[];
  selectedId?: string;
  choose: (id: string) => void;
}

export default function CombatPartyStatus({ combat, hero, targeting, characterLabel = ({ name }) => name }: {
  combat: CombatState;
  hero: Combatant;
  targeting?: Targeting;
  characterLabel?: (actor: Combatant) => string;
}) {
  const allies = combat.combatants.filter(actor => actor.id !== hero.id && partySide(actor) &&
    (actor.kind === "pc" || (isCombatTarget(actor) && canLocateCombatant(combat, hero, actor))));
  const enemies = combat.combatants.filter(actor => !partySide(actor) && isCombatTarget(actor) && canLocateCombatant(combat, hero, actor));
  const labels = combatEnemyLabels(combat);
  function vitals(actor: Combatant) {
    const option = targeting?.options.find(({ candidate }) => candidate.id === actor.id);
    const selected = targeting?.selectedId === actor.id;
    const name = labels.get(actor.id) ?? characterLabel(actor);
    const distance = option?.distance;
    const health = actor.kind === "pc" ? `${actor.hp}/${actor.maxHp} HP` : combatantReadiness(actor);
    const content = <>
      <strong><CombatantToken combatant={actor} />{name}{actor.id === hero.id && " (you)"}</strong>
      <span key={health} className="battle-health">{health}</span>
      {actor.kind === "pc" && <span className="hp-track" aria-hidden="true">
        <span style={{ width: `${Math.min(100, 100 * actor.hp / Math.max(1, actor.maxHp))}%` }} />
      </span>}
      {option && <span className="battle-reach">
        {selected && <ActionIcon kind="target" />}
        {selected ? "Selected" : option.inRange ? "Select" : "Out of range"}
        {option.approach ? ` · Move ${option.approach.feet} ft` : distance != null && Number.isFinite(distance) && ` · ${distance} ft`}
      </span>}
    </>;
    return option?.inRange && targeting
      ? <button type="button" className="combat-party-vitals" aria-pressed={selected}
          aria-label={`Target ${name} (${partySide(actor) ? "ally" : "enemy"})`}
          onClick={() => targeting.choose(actor.id)}>{content}</button>
      : <div className="combat-party-vitals">{content}</div>;
  }
  return (
    <section className="combat-party-status" aria-label="Party status">
      <h3><ActionIcon kind="shield" />Your party</h3>
      <ul role="list">
        {[hero, ...allies].map((actor) => {
          const mine = actor.id === hero.id;
          const effects = actor.kind === "pc" ? combatEffectLabels(combat, actor) : combatConditions(actor, combat);
          return (
            <li key={actor.id}>
              {actor.kind === "pc" && <HitPointChange hp={actor.hp} />}
              {vitals(actor)}
              {effects.length > 0 && <div className="combat-party-effects small">
                {effects.map((effect) => <span key={effect}>{effect}</span>)}
              </div>}
              {mine && combat.divineSenseReadings && <p className="small" role="status">
                 Divine Sense: {combat.divineSenseReadings.map(({ type, zoneId, name }) => {
                  const zone = combat.layout?.zones.find(entry => entry.id === zoneId);
                   const presence = name ? `${type} ${name}` : type;
                   return zone ? `${presence} in ${zone.name}` : `${presence} nearby`;
                 }).join("; ") || "No presence detected."}
              </p>}
              {mine && combatConditions(actor).includes("poisoned") && <p className="small muted">
                Poisoned gives disadvantage on attack rolls and ability checks.
              </p>}
            </li>
          );
        })}
      </ul>
      {enemies.length > 0 && <>
        <h3 data-enemy><ActionIcon kind="slashing" />Enemies</h3>
        <ul role="list" aria-label="Enemies">
          {enemies.map(enemy => {
            const conditions = combatConditions(enemy, combat);
            return <li key={enemy.id} data-enemy>
              {vitals(enemy)}
              {hasAttackHelp(combat, hero, enemy) && <div className="combat-party-effects small">Help on next attack</div>}
              {conditions.length > 0 && <div className="combat-party-effects small">{conditions.join(", ")}</div>}
            </li>;
          })}
        </ul>
      </>}
    </section>
  );
}
