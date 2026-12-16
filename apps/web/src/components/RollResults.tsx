import type { DiceResult } from "../roll-results";
import DieIcon from "./DieIcon";

export default function RollResults({ dice }: { dice: DiceResult[] }) {
  return (
    <span className="roll-results">
      {dice.map(({ label, expression, sides, faces, discarded, effectiveFace, rolledTotal, mode, total, outcome }, index) => (
        <span className="roll-result" key={index}>
          <span><DieIcon sides={sides} className="roll-die-icon" />{label} · {expression}{mode && ` (${mode})`}:</span>
          {faces.map((face, die) => <span className="roll-face" key={die}>{face}</span>)}
          {discarded !== undefined && (
            <span className="roll-face roll-discarded">{discarded} discarded</span>
          )}
          {effectiveFace !== undefined && <span className="small">Reliable Talent → {effectiveFace}</span>}
          {rolledTotal !== undefined && <span className="small">{rolledTotal} → Indomitable Might</span>}
          <strong>= {total}</strong>
          {outcome && <span className="small">{outcome}</span>}
        </span>
      ))}
    </span>
  );
}
