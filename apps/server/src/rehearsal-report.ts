import {z} from "zod";

const id=z.string().trim().min(1).max(64);
const result=z.strictObject({
  id,ending:z.enum(["completed","defeat","partial","failed","abandoned","voluntary-exit","unfinished"]),
  justified:z.boolean().nullable(),repairs:z.number().int().nonnegative().nullable(),
  minutes:z.number().nonnegative().nullable(),
  seats:z.array(z.strictObject({turn:z.boolean().nullable(),enjoyment:z.number().int().min(1).max(5).nullable()})).min(2).max(8),
});

// Human observations have their own denominator. Never fill a missing
// response with a synthetic reviewer score or infer enjoyment from a win.
export function rehearsalReport(schedule:unknown,observations:unknown) {
  const ids=z.array(id).nonempty().parse(schedule);
  const rows=z.array(result).parse(observations);
  const byId=new Map(rows.map(r=>[r.id,r]));
  if(new Set(ids).size!==ids.length || rows.length!==byId.size || rows.some(r=>!ids.includes(r.id)))
    throw new Error("Duplicate or unscheduled table");
  const tables=ids.map(id=>{
    const r=byId.get(id);
    if(!r) return {id,outcome:"missing"};
    const outcome=r.ending==="voluntary-exit" || r.ending==="unfinished" ? r.ending :
      r.repairs || r.justified===false ? "needs-review" :
      r.justified===null || r.repairs===null ? "unknown" : "justified-without-repair";
    return {...r,outcome,seats:r.seats.length};
  });
  const justified=tables.filter(t=>t.outcome==="justified-without-repair").length;
  const seats=rows.flatMap(r=>r.seats);
  const ratings=seats.flatMap(s=>s.enjoyment ?? []);
  return {scheduled:ids.length,justifiedWithoutRepair:justified,rate:justified/ids.length,
    repaired:rows.filter(r=>r.repairs).length,reportedSeats:seats.length,
    missedTurns:seats.filter(s=>s.turn===false).length,unknownTurns:seats.filter(s=>s.turn===null).length,
    ratings:ratings.length,meanEnjoyment:ratings.length ? ratings.reduce((a,b)=>a+b,0)/ratings.length : null,
    lowRatings:ratings.filter(n=>n<=2).length,tables};
}
