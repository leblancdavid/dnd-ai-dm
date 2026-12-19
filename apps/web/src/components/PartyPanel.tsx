import type { Character, Player } from "@dnd/shared";
import { CharacterProfileDetails } from "./CharacterProfile";
import { Portrait } from "./CombatantToken";

interface Props {
  characters: Character[];
  players: Player[];
  characterLabel?: (character: Character) => string;
  activeCombatantId?: string | null;
  waitingPlayerIds?: string[];
  myPlayerId?: string;
  isDm?: boolean;
  combatActive?: boolean;
  busy?: boolean;
  onClaim?: (characterId: string) => void;
  onEdit?: (characterId: string) => void;
  onRemove?: (characterId: string) => void;
}

function ownerOf(character: Character, players: Player[]): Player | null {
  if (!character.playerId) return null;
  return players.find((player) => player.id === character.playerId) ?? null;
}

export default function PartyPanel({
  characters,
  players,
  characterLabel,
  activeCombatantId,
  waitingPlayerIds,
  myPlayerId,
  isDm = false,
  combatActive = false,
  busy = false,
  onClaim,
  onEdit,
  onRemove,
}: Props) {
  if (characters.length === 0) {
    return (
      <p className="empty">
        No heroes yet. Players create characters from their own devices once they
        join with the code.
      </p>
    );
  }

  return (
    <ul className="party-list">
      {characters.map((character) => {
        const owner = ownerOf(character, players);
        const active = activeCombatantId === character.id;
        const status = [
          owner ? (characterLabel ? null : owner.name) : "Unclaimed",
          active ? "acting now" : null,
          character.hp === 0 ? "down" : null,
        ].filter(Boolean).join(" · ");
        const awaitingResponse = owner && waitingPlayerIds?.includes(owner.id);
        const canClaim = !character.playerId && Boolean(onClaim);
        const canEdit = isDm && Boolean(onEdit);
        const canRemove =
          Boolean(onRemove) &&
          (isDm || (character.playerId === myPlayerId && !combatActive));
        const hpPercent = Math.max(
          0,
          Math.min(100, Math.round((character.hp / Math.max(1, character.maxHp)) * 100)),
        );
        return (
          <li
            key={character.id}
            className={`party-member${active ? " party-active" : ""}${
              character.hp === 0 ? " party-down" : ""
            }${owner?.id === myPlayerId ? " party-mine" : ""}`}
          >
            <div className="party-line">
              <strong><Portrait name={character.name} hero={character} /> {characterLabel?.(character) ?? character.name}</strong>
              <span className="party-hp">
                {character.hp}/{character.maxHp}
              </span>
            </div>
            <div className="hp-track" aria-hidden="true">
              <span style={{ width: `${hpPercent}%` }} />
            </div>
            {(status || awaitingResponse) && (
              <p className="party-meta">
                {status}
                {awaitingResponse && <>{status && " · "}<span className="party-response-pending">Awaiting response</span></>}
              </p>
            )}
            <CharacterProfileDetails profile={character.profile} />
            {(canClaim || canEdit || canRemove) && (
              <div className="party-actions">
                {canClaim && (
                  <button
                    type="button"
                    className="ghost-button small-button"
                    onClick={() => onClaim?.(character.id)}
                    disabled={busy}
                  >
                    Claim
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    className="ghost-button small-button"
                    onClick={() => onEdit?.(character.id)}
                    disabled={busy}
                  >
                    Edit
                  </button>
                )}
                {canRemove && (
                  <button
                    type="button"
                    className="ghost-button small-button danger"
                    onClick={() => onRemove?.(character.id)}
                    disabled={busy}
                  >
                    {isDm ? "Remove" : "Retire"}
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
