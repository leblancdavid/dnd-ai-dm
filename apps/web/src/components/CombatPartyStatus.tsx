import type { Combatant, CombatState } from "@dnd/shared";
import { SPELLS, combatConditions, hasAuraOfCourage, hasConcentrationWard, hasMindlessRage, healingBlocked, isSilenced, lifeAtZero, wildShapeStats } from "@dnd/rules-engine";
import { lifeLabel } from "../format";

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

export default function CombatPartyStatus({ combat, hero, characterLabel = ({ name }) => name }: {
  combat: CombatState;
  hero: Combatant;
  characterLabel?: (actor: Combatant) => string;
}) {
  const allies = combat.combatants.filter(({ kind, id }) => kind === "pc" && id !== hero.id);
  return (
    <section className="combat-party-status" aria-label="Party status">
      <ul role="list">
        {[hero, ...allies].map((actor) => {
          const mine = actor.id === hero.id;
          const effects = combatEffectLabels(combat, actor);
          return (
            <li key={actor.id}>
              <div className="combat-party-vitals">
                <strong>{characterLabel(actor)}{mine && " (you)"}</strong>
                <strong>{actor.hp}/{actor.maxHp} HP</strong>
              </div>
              <div className="combat-party-effects small">
                {effects.length ? effects.map((effect) => <span key={effect}>{effect}</span>) : <span className="muted">No active effects</span>}
              </div>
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
    </section>
  );
}
