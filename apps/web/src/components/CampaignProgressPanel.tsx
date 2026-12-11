import { useId } from "react";
import { STORY_STAGE_PERCENT, type StoryStage } from "@dnd/shared";

const stageLabels: Record<StoryStage, string> = {
  lead: "Following a lead",
  discovery: "Key discovery made",
  climax: "Decisive moment reached",
  resolved: "Resolved",
};

interface Props {
  stages: (StoryStage | null)[];
  visitedAreas: number;
  totalAreas: number;
}

export default function CampaignProgressPanel({ stages, visitedAreas, totalAreas }: Props) {
  const storyLabel = useId();
  const mapLabel = useId();
  const resolved = stages.filter((stage) => stage === "resolved").length;
  const ended = stages.at(-1) === "resolved";
  const nextAct = stages.findIndex((stage) => stage !== "resolved");
  const stage = stages[nextAct];
  const storyPercent = ended ? 100 :
    Math.round(stages.reduce((sum, entry) => sum + (entry ? STORY_STAGE_PERCENT[entry] : 0), 0) / stages.length);
  const storyStatus = ended ? "Final act resolved." :
    `${stages.length > 1 ? `Next unfinished act: ${nextAct + 1} of ${stages.length} · ` : ""}${stage ? stageLabels[stage] : "No story checkpoint recorded yet"}.`;
  const actCount = stages.length === 1 ? "1 act" : `${stages.length} acts`;

  return (
    <section className="panel campaign-progress">
      <header className="panel-head"><h2>Campaign progress</h2></header>
      <div className="campaign-progress-meters">
        <div>
          <h3 id={storyLabel}>Main story estimate</h3>
          <p><strong>{storyPercent}%</strong> · {resolved} of {actCount} resolved</p>
          <progress aria-labelledby={storyLabel} value={storyPercent} max={100} />
          <p className="muted small">{storyStatus}</p>
        </div>
        <div>
          <h3 id={mapLabel}>Map exploration</h3>
          <p><strong>{Math.round(100 * visitedAreas / totalAreas)}%</strong> · {visitedAreas} of {totalAreas} areas visited</p>
          <progress aria-labelledby={mapLabel} value={visitedAreas} max={totalAreas} />
          <p className="muted small">Based on areas recorded in the journal.</p>
        </div>
      </div>
      <p className="muted small">Story checkpoints come from narrated outcomes and the journal. Play time remaining can vary.</p>
    </section>
  );
}
