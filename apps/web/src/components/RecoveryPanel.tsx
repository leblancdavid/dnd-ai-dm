import type { Character, RecoveryInput } from "@dnd/shared";
import { lifeAtZero } from "@dnd/rules-engine";
import { lifeLabel } from "../format";

interface Props {
  characters: Character[];
  disabled: boolean;
  onRecovery: (id: string, input: RecoveryInput) => void;
}

export default function RecoveryPanel({ characters, disabled, onRecovery }: Props) {
  const recovering = characters.flatMap((character) => {
    const life = lifeAtZero(character);
    return life && life.status !== "dead" ? [{ character, life }] : [];
  });
  if (!recovering.length) return null;
  return (
    <section className="panel">
      <header className="panel-head"><h2>Recovery outside combat</h2></header>
      {recovering.map(({ character, life }) => (
        <div key={character.id}>
          <p><strong>{character.name}</strong> · {lifeLabel(life)}</p>
          <button className="ghost-button" type="button" disabled={disabled} onClick={() => onRecovery(
            character.id,
            life.status === "dying"
              ? { kind: "death-save", successes: life.successes, failures: life.failures }
              : { kind: "wait-for-recovery" },
          )}>
            {life.status === "dying" ? "Roll next death save" : "Wait 1d4 hours for recovery"}
          </button>
        </div>
      ))}
    </section>
  );
}
