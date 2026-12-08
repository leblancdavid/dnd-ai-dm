import type { Character, Player } from "@dnd/shared";

interface Props {
  characters: Character[];
  players: Player[];
  activeCombatantId?: string | null;
  myPlayerId?: string;
}

function ownerOf(character: Character, players: Player[]): Player | null {
  if (!character.playerId) return null;
  return players.find((player) => player.id === character.playerId) ?? null;
}

export default function PartyPanel({
  characters,
  players,
  activeCombatantId,
  myPlayerId,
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
              <strong>{character.name}</strong>
              <span className="party-hp">
                {character.hp}/{character.maxHp}
              </span>
            </div>
            <div className="hp-track" aria-hidden="true">
              <span style={{ width: `${hpPercent}%` }} />
            </div>
            <p className="party-meta">
              {owner ? owner.name : "Unclaimed"}
              {active ? " · acting now" : ""}
              {character.hp === 0 ? " · down" : ""}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
