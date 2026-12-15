import { combatantReadiness, type Combatant, type CombatState, type EndConcentrationInput, type Player } from "@dnd/shared";
import { BESTIARY, SHIELD_AC_BONUS, SPELLS, combatArmorClass, combatConditions, formatMonsterSaves, hasConcentrationWard, hasInitiative, healingBlocked, isDying, isMonsterKey, lifeAtZero, pendingCombatReaction, pendingCombatTravel, wildShapeStats } from "@dnd/rules-engine";
import { lifeLabel } from "../format";
import CombatantToken from "./CombatantToken";

interface Props {
  combat: CombatState;
  players: Player[];
  characterLabel?: (combatant: Combatant) => string;
  isDm: boolean;
  viewerId: string;
  busy?: boolean;
  onAdvance: () => void;
  onEndCombat: () => void;
  onEndConcentration: (input: EndConcentrationInput) => void;
}

export function InitiativeHeading({ combat, characterLabel = ({ name }) => name }: Pick<Props, "combat" | "characterLabel">) {
  const current = combat.combatants[combat.turnIndex];

  return (
    <header className="initiative-heading">
      <div>
        <h2>Initiative</h2>
        <p className="combat-current">{pendingCombatTravel(combat).length ? "Separated heroes’ travel turns"
          : current ? `${characterLabel(current)}’s turn` : "No active turn"}</p>
      </div>
      <span className="combat-round">Round <strong>{combat.round}</strong></span>
    </header>
  );
}

export default function CombatTracker({
  combat,
  players,
  characterLabel,
  isDm,
  viewerId,
  busy = false,
  onAdvance,
  onEndCombat,
  onEndConcentration,
}: Props) {
  const current = combat.combatants[combat.turnIndex] ?? null;
  const traveling = pendingCombatTravel(combat).length > 0;
  const waiting = Boolean(pendingCombatReaction(combat) || combat.turn?.pendingAttack);
  const order = [...combat.combatants.slice(combat.turnIndex), ...combat.combatants.slice(0, combat.turnIndex)]
    .filter((combatant) => combatant.id === current?.id || hasInitiative(combatant));

  return (
    <div className="combat">
      <InitiativeHeading combat={combat} characterLabel={characterLabel} />
      <ol className="initiative-tokens" aria-label="Upcoming turns" role="list" tabIndex={0}>
        {order.map((combatant, index) => {
          const mine = combatant.playerId === viewerId;
          const status = traveling ? "" : index === 0 ? mine ? "Your turn" : "Acting now" : index === 1 ? mine ? "You’re next" : "Up next" : "";
          const conditions = combatConditions(combatant);
          return (
            <li key={combatant.id} aria-current={(!traveling && index === 0) || undefined}>
              <CombatantToken combatant={combatant} />
              <strong>{characterLabel?.(combatant) ?? combatant.name}</strong>
              {status && <span className="turn-tag">{status}</span>}
              {!mine && combatant.kind === "monster" && <span className="initiative-conditions">{combatantReadiness(combatant)}</span>}
              {conditions.length > 0 && <span className="initiative-conditions">{conditions.join(", ")}</span>}
            </li>
          );
        })}
      </ol>
      <details className="initiative-details" open={isDm || undefined}>
        <summary>Combatant details</summary>
      <ol className="combat-list" role="list" aria-label="Turn order">
        {combat.combatants.map((combatant) => {
          const isCurrent = !traveling && current?.id === combatant.id;
          const showStats = isDm || combatant.kind === "pc";
          const owner =
            !characterLabel && combatant.kind === "pc" && combatant.playerId
              ? players.find((player) => player.id === combatant.playerId)?.name
              : null;
          const monster =
            isDm && combatant.kind === "monster" &&
            combatant.monsterKind &&
            isMonsterKey(combatant.monsterKind)
              ? BESTIARY[combatant.monsterKind]
              : null;
          const hpPercent = Math.max(
            0,
            Math.min(
              100,
              Math.round((combatant.hp / Math.max(1, combatant.maxHp)) * 100),
            ),
          );
          const concentration = combatant.concentration;
          const conditions = combatConditions(combatant);
          const vulnerabilities = new Set(combatant.vulnerabilities?.map(({ type }) => type));
          const position = combat.layout?.zones.find(({ id }) => id === combatant.zoneId)?.name;
          const ac = combatArmorClass(combat, combatant);
          const warded = ac > combatant.ac + (combatant.shielded ? SHIELD_AC_BONUS : 0);

          return (
            <li
              key={combatant.id}
              className={`combatant${isCurrent ? " current" : ""}${
                combatant.hp === 0 ? " down" : ""
              }${combatant.kind === "monster" ? " monster" : ""}`}
              aria-current={isCurrent || undefined}
            >
              <span className="initiative" title={showStats ? "Initiative" : "Turn order"}>
                {showStats ? combatant.initiative : "◆"}
              </span>
              <div className="combatant-main">
                <div className="combatant-line">
                  <strong>{characterLabel?.(combatant) ?? combatant.name}</strong>
                  {owner && <span className="combatant-owner">{owner}</span>}
                </div>
                {showStats && <div className="hp-track" aria-hidden="true">
                  <span style={{ width: `${hpPercent}%` }} />
                </div>}
                <div className="combatant-meta">
                  {showStats && <span>
                    {combatant.hp}/{combatant.maxHp} HP
                  </span>}
                  {combatant.kind === "monster" && <span>{combatantReadiness(combatant)}</span>}
                  {position && <span>{position}</span>}
                  {showStats && <span>AC {ac}{warded ? " (Shield of Faith)" : ""}</span>}
                  {combatant.shielded && <span className="conditions">Shield</span>}
                  {combatant.surprised && <span className="conditions">Surprised</span>}
                  {combatant.rage && <span className="conditions">Raging</span>}
                  {vulnerabilities.size > 0 && <span className="conditions">
                    Vulnerable to {vulnerabilities.has("all") ? "all damage types" : [...vulnerabilities].join(", ")}
                  </span>}
                  {combatant.emptyBodyExpiresRound !== undefined && <span className="conditions">Empty Body</span>}
                   {combatant.wildShape && <span className="conditions">
                     {combatant.wildShape.magic ? SPELLS[combatant.wildShape.magic.spell].name : "Wild Shape"} · {wildShapeStats(combatant)?.name}
                   </span>}
                  {combatant.reckless && <span className="conditions">Reckless</span>}
                  {combatant.hiding && <span className="conditions">Hidden from {combatant.hiding.from.length}</span>}
                  {combatant.mockeryExpiresRound !== undefined && <span className="conditions">Vicious Mockery: next attack disadvantaged</span>}
                  {combatant.inspiration && <span className="conditions">Inspiration d{combatant.inspiration.sides}</span>}
                   {isCurrent && Boolean(combat.turn?.survivorRestored) && (
                     <span className="conditions">Survivor: +{combat.turn?.survivorRestored} HP</span>
                   )}
                   {conditions.length > 0 && (
                    <span className="conditions">
                      {conditions.join(", ")}
                    </span>
                  )}
                  {combatant.kind === "pc" && combatant.hp === 0 && (
                    <span className="downed">{lifeLabel(lifeAtZero(combatant))}</span>
                  )}
                  {combatant.kind === "pc" && combatant.withdrawn && <span className="conditions">retreated</span>}
                    {showStats && combatant.temporaryHp && <span className="conditions">{combatant.temporaryHp.amount} temporary HP</span>}
                   {combatant.heroism?.length ? <span className="conditions">Heroism</span> : null}
                   {combatant.poisonProtectionExpiresRound !== undefined && <span className="conditions">Protected from poison</span>}
                   {combatant.deathWardExpiresRound !== undefined && <span className="conditions">Death Ward</span>}
                   {combatant.shillelagh && <span className="conditions">Shillelagh</span>}
                   {concentration && <span className="conditions">Concentrating: {SPELLS[concentration.spell].name}
                     {concentration.energyType ? ` (${concentration.energyType})` : ""}</span>}
                   {combatant.timedEffects?.some(({ spell }) => spell === "ray_of_frost") && (
                     <span className="conditions">Ray of Frost: −10 ft speed</span>
                   )}
                   {combatant.timedEffects?.some(({ spell }) => spell === "mage_armor") && <span className="conditions">Mage Armor</span>}
                   {combatant.timedEffects?.some(({ spell }) => spell === "longstrider") && <span className="conditions">Longstrider: +10 ft speed</span>}
                    {combatant.timedEffects?.some(({ spell }) => spell === "darkvision") && <span className="conditions">Darkvision spell</span>}
                    {combatant.timedEffects?.some(({ spell }) => spell === "true_seeing") && <span className="conditions">Truesight</span>}
                   {combatant.timedEffects?.some(({ spell }) => spell === "see_invisibility") && <span className="conditions">See Invisibility</span>}
                   {combatant.aid && <span className="conditions">Aid: +{combatant.aid.amount} max HP</span>}
                   {combatant.acidArrows?.length ? <span className="conditions">Acid Arrow: lingering damage</span> : null}
                   {hasConcentrationWard(combat, combatant, "stoneskin") && <span className="conditions">Stoneskin</span>}
                   {hasConcentrationWard(combat, combatant, "barkskin") && <span className="conditions">Barkskin</span>}
                   {hasConcentrationWard(combat, combatant, "protection_from_evil_and_good") && (
                     <span className="conditions">Protection from Evil and Good</span>
                   )}
                  {healingBlocked(combatant) && <span className="conditions">Chill Touch: cannot heal</span>}
                </div>
                {concentration && (isDm || combatant.playerId === viewerId) && (
                  <button
                    className="ghost-button"
                    type="button"
                    disabled={busy || waiting}
                    onClick={() => onEndConcentration({ id: concentration.id, characterId: combatant.id })}
                  >
                    End concentration
                  </button>
                )}
                {monster && (
                  <div className="combatant-stats">
                    <span>
                      ATK +{monster.attackBonus} · {monster.damage}
                    </span>
                    <span>saves {formatMonsterSaves(monster)}</span>
                    <span>{monster.xp} XP</span>
                  </div>
                )}
                {monster?.blurb && (
                  <p className="combatant-blurb">{monster.blurb}</p>
                )}
              </div>
              {isCurrent && <span className="turn-tag" aria-hidden="true">Acting</span>}
            </li>
          );
        })}
      </ol>
      </details>

      {isDm && (
        <div className="combat-controls">
          <button
            type="button"
            className="ghost-button"
            onClick={onAdvance}
            disabled={busy || waiting || traveling}
          >
            {current?.kind === "pc" && isDying(current) ? "Roll death save" : "Advance turn"}
          </button>
          <button
            type="button"
            className="ghost-button danger"
            onClick={onEndCombat}
            disabled={busy}
          >
            End combat
          </button>
        </div>
      )}
    </div>
  );
}
