import { combatantReadiness, type Combatant, type CombatState, type EndConcentrationInput, type Player } from "@dnd/shared";
import { BESTIARY, combatArmorClass, combatConditions, formatMonsterSaves, hasInitiative, isDying, isMonsterKey, partySide, pendingCombatReaction, pendingCombatTravel } from "@dnd/rules-engine";
import CombatantToken from "./CombatantToken";
import { combatEnemyLabels } from "./CombatEnemyOptions";
import { combatEffectLabels, HitPointChange } from "./CombatPartyStatus";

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
  const labels = combatEnemyLabels(combat);

  return (
    <header className="initiative-heading">
      <div>
        <h2>Initiative</h2>
        <p className="combat-current">{pendingCombatTravel(combat).length ? "Separated heroes’ travel turns"
          : current ? `${labels.get(current.id) ?? characterLabel(current)}’s turn` : "No active turn"}</p>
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
  const labels = combatEnemyLabels(combat);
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
              {(isDm || combatant.kind === "pc") && <HitPointChange hp={combatant.hp} />}
              <span className="side-label" data-enemy={!partySide(combatant) || undefined}>{partySide(combatant) ? mine ? "You" : "Ally" : "Enemy"}</span>
              <strong>{labels.get(combatant.id) ?? characterLabel?.(combatant) ?? combatant.name}</strong>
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
           const effects = combatEffectLabels(combat, combatant);
          const position = combat.layout?.zones.find(({ id }) => id === combatant.zoneId)?.name;
          const ac = combatArmorClass(combat, combatant);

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
                  <strong>{labels.get(combatant.id) ?? characterLabel?.(combatant) ?? combatant.name}</strong>
                  <span className="side-label" data-enemy={!partySide(combatant) || undefined}>{partySide(combatant) ? "Party" : "Enemy"}</span>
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
                   {showStats && <span>AC {ac}</span>}
                   {effects.map((effect) => <span key={effect} className="conditions">{effect}</span>)}
                   {isCurrent && Boolean(combat.turn?.survivorRestored) && (
                     <span className="conditions">Survivor: +{combat.turn?.survivorRestored} HP</span>
                   )}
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
