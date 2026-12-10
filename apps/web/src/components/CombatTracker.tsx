import type { CombatState, Player } from "@dnd/shared";
import { BESTIARY, formatMonsterSaves, isDying, isMonsterKey, lifeAtZero } from "@dnd/rules-engine";
import { lifeLabel } from "../format";

interface Props {
  combat: CombatState;
  players: Player[];
  isDm: boolean;
  busy?: boolean;
  onAdvance: () => void;
  onEndCombat: () => void;
}

export default function CombatTracker({
  combat,
  players,
  isDm,
  busy = false,
  onAdvance,
  onEndCombat,
}: Props) {
  const current = combat.combatants[combat.turnIndex] ?? null;

  return (
    <div className="combat">
      <header className="combat-head">
        <div>
          <span className="combat-round">Round {combat.round}</span>
          <p className="combat-current">
            {current ? `${current.name}'s turn` : "No active turn"}
          </p>
        </div>
        <span className="combat-badge">Combat</span>
      </header>

      <ol className="combat-list">
        {combat.combatants.map((combatant) => {
          const isCurrent = current?.id === combatant.id;
          const owner =
            combatant.kind === "pc" && combatant.playerId
              ? players.find((player) => player.id === combatant.playerId)?.name
              : null;
          const monster =
            combatant.kind === "monster" &&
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

          return (
            <li
              key={combatant.id}
              className={`combatant${isCurrent ? " current" : ""}${
                combatant.hp === 0 ? " down" : ""
              }${combatant.kind === "monster" ? " monster" : ""}`}
            >
              <span className="initiative" title="Initiative">
                {combatant.initiative}
              </span>
              <div className="combatant-main">
                <div className="combatant-line">
                  <strong>{combatant.name}</strong>
                  {owner && <span className="combatant-owner">{owner}</span>}
                </div>
                <div className="hp-track" aria-hidden="true">
                  <span style={{ width: `${hpPercent}%` }} />
                </div>
                <div className="combatant-meta">
                  <span>
                    {combatant.hp}/{combatant.maxHp} HP
                  </span>
                  <span>AC {combatant.ac}</span>
                  {combatant.conditions.length > 0 && (
                    <span className="conditions">
                      {combatant.conditions.join(", ")}
                    </span>
                  )}
                  {combatant.hp === 0 && (
                    <span className="downed">{combatant.kind === "pc" ? lifeLabel(lifeAtZero(combatant)) : "down"}</span>
                  )}
                  {combatant.withdrawn && <span className="conditions">retreated</span>}
                </div>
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
              {isCurrent && <span className="turn-tag">turn</span>}
            </li>
          );
        })}
      </ol>

      {isDm && (
        <div className="combat-controls">
          <button
            type="button"
            className="ghost-button"
            onClick={onAdvance}
            disabled={busy}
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
