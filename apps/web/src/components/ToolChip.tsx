import type { ToolEvent } from "@dnd/shared";
import { toolDetails, toolLabel } from "../format";
import { toolDice } from "../roll-results";
import DieIcon from "./DieIcon";

export default function ToolChip({ event }: { event: ToolEvent }) {
  const pending = event.result == null;
  const { summary, facts, failed } = toolDetails(event);
  const dice = toolDice(event);
  const expandable = Boolean(summary || facts.length);
  const className = `tool-chip${pending ? " tool-pending" : ""}${failed ? " tool-failed" : ""}`;

  const heading = (
    <>
      <span className="tool-mark" aria-hidden="true">
        {pending ? "…" : failed ? "!" : dice.length ? "⬡" : "◆"}
      </span>
      <span className="tool-name">{toolLabel(event.name)}</span>
      {pending ? <span className="tool-brief">Resolving…</span>
        : summary && <span className="tool-brief tool-preview">{summary}</span>}
      {expandable && <span className="tool-chevron" aria-hidden="true" />}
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
    </>
  );

  if (!expandable) return <div className={className}><div className="tool-heading">{heading}</div></div>;

  return (
    <details className={className}>
      <summary className="tool-heading">{heading}</summary>
      <div className="tool-detail">
        {summary && <p className="tool-recap">{summary}</p>}
        {facts.length > 0 && (
          <dl className="tool-facts">
            {facts.map(({ label, value }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </details>
  );
}
