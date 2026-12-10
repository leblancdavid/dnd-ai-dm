import { CAMPAIGN_LENGTH_LABELS, type CampaignPlan } from "@dnd/shared";

export default function CampaignPlanPanel({ plan }: { plan: CampaignPlan }) {
  const areaNames = new Map(plan.areas.map(({ id, name }) => [id, name]));
  return (
    <details className="panel campaign-plan">
      <summary>Campaign plan · Host only</summary>
      <p className="muted small">{CAMPAIGN_LENGTH_LABELS[plan.length]} · SRD 5.1</p>
      <h3>Main story</h3>
      <p>{plan.mainStory.conflict}</p>
      <p>{plan.mainStory.stakes}</p>
      <ol>{plan.mainStory.milestones.map(({ areaId, objective }, index) => (
        <li key={index}><strong>{areaNames.get(areaId)}:</strong> {objective}</li>
      ))}</ol>
      <h3>Possible endings</h3>
      <ul>{plan.mainStory.endings.map((ending, index) => <li key={index}>{ending}</li>)}</ul>
      <h3>Environment and area map</h3>
      <p>{plan.environment}</p>
      <ul>{plan.areas.map(({ id, name, description }) => (
        <li key={id}><strong>{name}:</strong> {description}</li>
      ))}</ul>
      <ul>{plan.routes.map(({ from, to, description }, index) => (
        <li key={index}>{areaNames.get(from)} ↔ {areaNames.get(to)}: {description}</li>
      ))}</ul>
      <h3>Side stories</h3>
      {plan.sideStories.length ? (
        <ul>{plan.sideStories.map(({ title, areaId, hook, outcome }, index) => (
          <li key={index}><strong>{title} · {areaNames.get(areaId)}:</strong> {hook} {outcome}</li>
        ))}</ul>
      ) : <p>No planned side stories.</p>}
      <h3>NPCs</h3>
      <ul>{plan.npcs.map(({ name, role, motive, areaId }, index) => (
        <li key={index}><strong>{name} · {areaNames.get(areaId)}:</strong> {role}. {motive}</li>
      ))}</ul>
      <h3>Encounters</h3>
      <ul>{plan.encounters.map(({ areaId, kind, setup, objective, alternatives, monsterKeys }, index) => (
        <li key={index}>
          <strong>{areaNames.get(areaId)} · {kind}:</strong> {setup} {objective} {alternatives}
          {monsterKeys.length > 0 && <span> Monsters: {monsterKeys.join(", ")}.</span>}
        </li>
      ))}</ul>
      <h3>If the party takes a detour</h3>
      <p>{plan.detourGuidance}</p>
    </details>
  );
}
