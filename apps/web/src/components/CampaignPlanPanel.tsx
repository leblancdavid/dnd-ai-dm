import { CAMPAIGN_LENGTH_LABELS, encounterMonsters, oneOffPacing, plannedPartySize, type CampaignPlan } from "@dnd/shared";

export default function CampaignPlanPanel({ plan, partySize, entryLevel }: { plan: CampaignPlan; partySize: number; entryLevel?: number }) {
  const areaNames = new Map(plan.areas.map(({ id, name }) => [id, name]));
  const { levelRange, partyRange, preparation, oneOffHours, oneOffRoute } = plan;
  const pacing = oneOffHours && oneOffPacing(oneOffHours, oneOffRoute);
  const rosterSize = partyRange && plannedPartySize(partyRange, partySize);
  return (
    <details className="panel campaign-plan">
      <summary>Campaign plan · Host only</summary>
      <p className="muted small">{CAMPAIGN_LENGTH_LABELS[plan.length]} · SRD 5.1</p>
      {pacing && oneOffRoute && (
        <>
          <h3>Session pacing · About {oneOffHours} {oneOffHours === 1 ? "hour" : "hours"}</h3>
          <ol>
            <li>Opening · ~{pacing.opening} min</li>
            {oneOffRoute.map(({ kind, index }, position) => (
              <li key={`${kind}:${index}`}>
                {kind === "puzzle"
                  ? preparation?.puzzles[index]?.title
                   : `${kind === "investigation" ? "Investigation" : "Combat"} at ${areaNames.get(plan.encounters[index].areaId)}`} · ~{pacing.beats[position].minutes} min
              </li>
            ))}
            <li>Payoff · ~{pacing.payoff} min</li>
          </ol>
        </>
      )}
      {levelRange && (
        <p className="muted small">
          {levelRange.min === levelRange.max ? `Character level: ${levelRange.min}.` : `Campaign levels ${levelRange.min}–${levelRange.max}.`}
          {levelRange.min !== levelRange.max && entryLevel !== undefined && ` New characters currently start at level ${entryLevel}.`}
        </p>
      )}
      {partyRange && (
        <p className="muted small">
          Prepared for {partyRange.min === partyRange.max ? partyRange.min : `${partyRange.min}–${partyRange.max}`} players.
          {partySize > 0 && ` Using the ${rosterSize}-hero combat roster for ${partySize} ${partySize === 1 ? "hero" : "heroes"} at the table.`}
        </p>
      )}
      <h3>Main story</h3>
      <p>{plan.mainStory.conflict}</p>
      <p>{plan.mainStory.stakes}</p>
      <ol>{plan.mainStory.milestones.map(({ areaId, objective, clue }, index) => (
        <li key={index}>
          <strong>{areaNames.get(areaId)}:</strong> {objective}
          {clue && (
            <ul>
              <li><strong>Revelation:</strong> {clue.revelation}</li>
              <li><strong>Discovery:</strong> {clue.discovery}</li>
              <li><strong>Fallback:</strong> {clue.fallback}</li>
            </ul>
          )}
        </li>
      ))}</ol>
      {plan.mainStory.climax && (
        <>
          <h3>Final confrontation</h3>
          <p>{plan.encounters[plan.mainStory.climax.encounterIndex]?.setup}</p>
          <p><strong>Decision:</strong> {plan.mainStory.climax.decision}</p>
          <p><strong>Payoff:</strong> {plan.mainStory.climax.payoff}</p>
        </>
      )}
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
      {preparation && (
        <>
          <h3>History</h3>
          <ul>{preparation.history.map(({ event, presentDayImpact }, index) => (
            <li key={index}>{event} <strong>Today:</strong> {presentDayImpact}</li>
          ))}</ul>
        </>
      )}
      <h3>Side quests</h3>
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
      <ul>{plan.encounters.map((encounter, index) => {
        const { areaId, kind, setup, objective, alternatives, prep } = encounter;
        const monsters = encounterMonsters(encounter, rosterSize ?? 0);
        return (
          <li key={index}>
            <strong>{prep && `Act ${prep.act} · `}{areaNames.get(areaId)} · {kind}:</strong> {setup}
            <ul>
              {prep && <li><strong>Trigger:</strong> {prep.trigger}</li>}
              <li><strong>Objective:</strong> {objective}</li>
              <li><strong>Alternative:</strong> {alternatives}</li>
              {prep && <li><strong>Aftermath:</strong> {prep.aftermath}</li>}
              {monsters.length > 0 && <li><strong>Monsters{rosterSize ? ` for ${rosterSize}` : ""}:</strong> {monsters.join(", ")}.</li>}
            </ul>
            {partyRange && !!prep?.partyVariants.length && (
              <details>
                <summary>All prepared rosters</summary>
                <ul>
                  <li>{partyRange.min} players: {encounter.monsterKeys.join(", ")}</li>
                  {[...prep.partyVariants].sort((a, b) => a.players - b.players).map(({ players, monsterKeys }) => (
                    <li key={players}>{players} players: {monsterKeys.join(", ")}</li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        );
      })}</ul>
      {preparation && (
        <>
          <h3>Puzzles</h3>
          <ul>{preparation.puzzles.map(({ areaId, title, setup, clues, solution, fallback }, index) => (
            <li key={index}>
              <strong>{title} · {areaNames.get(areaId)}:</strong> {setup}
              <ul><li>Clues: {clues}</li><li>Solution: {solution}</li><li>Fallback: {fallback}</li></ul>
            </li>
          ))}</ul>
          <h3>Traps</h3>
          <ul>{preparation.traps.map(({ areaId, title, warning, trigger, bypass, consequence }, index) => (
            <li key={index}>
              <strong>{title} · {areaNames.get(areaId)}</strong>
              <ul><li>Warning: {warning}</li><li>Trigger: {trigger}</li><li>Bypass: {bypass}</li><li>Consequence: {consequence}</li></ul>
            </li>
          ))}</ul>
          <h3>Treasure and loot</h3>
          <ul>{preparation.rewards.map(({ areaId, title, condition, loot }, index) => (
            <li key={index}><strong>{title} · {areaNames.get(areaId)}:</strong> {loot} <strong>Earned when:</strong> {condition}</li>
          ))}</ul>
          <h3>Adjusting for the party</h3>
          <p>{preparation.partyGuidance}</p>
        </>
      )}
      <h3>If the party takes a detour</h3>
      <p>{plan.detourGuidance}</p>
    </details>
  );
}
