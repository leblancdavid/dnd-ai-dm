import type { ToolEvent } from "@dnd/shared";
import { toolFailed, toolLabel, toolSummary } from "../format";
import { toolDice } from "../roll-results";
import DieIcon from "./DieIcon";

export default function ToolChip({ event }: { event: ToolEvent }) {
  const pending = event.result == null;
  const failed = toolFailed(event.result);
  const summary = toolSummary(event.result);
  const dice = toolDice(event);

  return (
    <details
      className={`tool-chip${pending ? " tool-pending" : ""}${failed ? " tool-failed" : ""}`}
    >
      <summary>
        <span className="tool-mark" aria-hidden="true">
          {pending ? "…" : failed ? "!" : dice.length ? "⬡" : "◆"}
        </span>
        <span className="tool-name">{toolLabel(event.name)}</span>
        {pending ? (
          <span className="tool-brief">resolving</span>
        ) : (
          summary && <span className="tool-brief">{summary}</span>
        )}
        {dice.length > 0 && (
          <span className="roll-results">
            {dice.map(({ label, expression, sides, faces, discarded, mode, total }, index) => (
              <span className="roll-result" key={index}>
                <span><DieIcon sides={sides} className="roll-die-icon" />{label} · {expression}{mode && ` (${mode})`}:</span>
                {faces.map((face, die) => <span className="roll-face" key={die}>{face}</span>)}
                {discarded !== undefined && (
                  <span className="roll-face roll-discarded">{discarded} discarded</span>
                )}
                <strong>= {total}</strong>
              </span>
            ))}
          </span>
        )}
      </summary>
      <div className="tool-detail">
        <div>
          <span className="tool-key">Called with</span>
          <pre>{JSON.stringify(event.input ?? {}, null, 2)}</pre>
        </div>
        {event.result != null && (
          <div>
            <span className="tool-key">Result</span>
            <pre>{JSON.stringify(event.result, null, 2)}</pre>
          </div>
        )}
      </div>
    </details>
  );
}
