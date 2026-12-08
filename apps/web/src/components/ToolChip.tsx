import type { ToolEvent } from "@dnd/shared";
import { toolFailed, toolLabel, toolSummary } from "../format";

export default function ToolChip({ event }: { event: ToolEvent }) {
  const pending = event.result == null;
  const failed = toolFailed(event.result);
  const summary = toolSummary(event.result);

  return (
    <details
      className={`tool-chip${pending ? " tool-pending" : ""}${failed ? " tool-failed" : ""}`}
    >
      <summary>
        <span className="tool-mark" aria-hidden="true">
          {pending ? "…" : failed ? "!" : "◆"}
        </span>
        <span className="tool-name">{toolLabel(event.name)}</span>
        {pending ? (
          <span className="tool-brief">resolving</span>
        ) : (
          summary && <span className="tool-brief">{summary}</span>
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
