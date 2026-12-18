import type { CampaignPlan, NarrativeMemory } from "@dnd/shared";
import { actorMention, assertedEvidence, command, nonEvent, thwarted, words } from "./story-intent";

// Read the physical state independently of who is allowed to hear about it.
// A departure with no destination supersedes the starting area, including
// when loading an older save. Never fall back to the start in that case.
export function npcPresence(plan: CampaignPlan, memory: NarrativeMemory | undefined, index: number) {
  const npc = plan.npcs[index];
  const moved = memory?.relationships?.find(r => r.npc === index && r.facet === "location");
  const status = memory?.relationships?.find(r => r.npc === index && r.facet === "availability");
  const areaId = moved ? moved.areaId : npc?.areaId;
  const dead = status?.availability === "dead" || (!status?.availability && /\b(dead|deceased)\b/i.test(status?.quote ?? ""));
  const available = !status || status.availability === "present";
  function witnessedBy(seats: string[]) {
    return seats.every(id => (!moved || moved.witnesses.includes(id)) && (!status || status.witnesses.includes(id)));
  }
  return {areaId, moved, dead, available, witnessedBy};
}

export function npcNames(plan: CampaignPlan, index: number) {
  const name = plan.npcs[index].name;
  const first = words(name)[0];
  const names = [command(name)];
  if (first && first !== names[0] && plan.npcs.filter(n => words(n.name)[0] === first).length === 1)
    names.push(first);
  return names.filter(Boolean);
}

// Narrative citations are evidence, not commands. An observation is the
// default. Only a direct statement about this particular person can move
// them. Travel with the party is recorded separately on the traversed edge.
const arrival = /^(?:arrives|enters|returns here|joins (?:you|group)|steps inside)\b/;
const departure = /^(?:departs|exits|flees|runs away|disappears|vanishes|(?:walks|heads|goes|rides|sails|moves) (?:away|out|off|home|for)|is (?:gone|absent|missing)|has (?:departed|fled)|is (?:carried|led|taken) away)\b/;
const leaves = /^(?:leaves|has left)(?:$| (?:for|by|through|via|with|toward|towards|now|immediately|room|building|area|scene)\b)/;

export function locationEvidence(quote: string, names: string[], spoken = quote) {
  if (!names.some(name => actorMention(quote, name))) return "unrelated";
  if (!assertedEvidence(spoken, quote)) return "sighting";
  const narration = quote.replace(/“[^”]*”|"[^"]*"/g, " ");
  let event: "arrival" | "departure" | "sighting" = "sighting";
  for (const line of narration.split(/(?<=[.!?])\s+/)) {
    if (thwarted(line) || nonEvent(line) || /[?;"“”]|\b(?:when|after|once|before|until|provided)\b/i.test(line)) continue;
    const text = command(line);
    for (const name of names) {
      if (!text.startsWith(name + " ")) continue;
      const action = text.slice(name.length + 1).replace(/^(?:says goodbye|waves goodbye|nods|turns|stands up) and /,"");
      if (arrival.test(action)) event = "arrival";
      if (departure.test(action) || leaves.test(action)) event = "departure";
    }
  }
  return event;
}
