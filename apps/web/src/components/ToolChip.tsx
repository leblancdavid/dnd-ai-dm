import type { ToolEvent } from "@dnd/shared";
import { toolDetails, toolLabel } from "../format";
import { toolDice } from "../roll-results";
import RollResults from "./RollResults";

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
      {dice.length > 0 && <RollResults dice={dice} />}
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
