import type {CampaignPlan,TableState} from "@dnd/shared";

const words=(s:string)=>s.toLowerCase().match(/[\p{L}\p{N}’'-]+/gu)??[];
const key=(s:string)=>words(s).join(" ");

// Score observable properties separately. A named prop is a grounding
// signal, not a judgment about whether a scene feels immersive.
export function narrativeScore() {
  const rate=()=>({hits:0,total:0});
  const metrics={localReference:rate(),concisePassage:rate(),freshSentence:rate(),
    distinctChoices:rate(),citedDiscovery:rate(),consistentCheckpoint:rate()};
  const lengths:number[]=[];
  const repeats=new Map<string,number>();
  const samples=new Set<string>();
  function count(metric:keyof typeof metrics,pass:boolean) {
    metrics[metric].hits+=Number(pass);
    metrics[metric].total++;
  }
  function campaign() {
    const seen=new Set<string>();
    const prompts=new Set<string>();
    return {
      passage(text:string,plan:CampaignPlan,area:CampaignPlan["areas"][number]) {
        const tokens=words(text);
        if(process.env.GUIDED_SAMPLES && tokens.length>160 && !samples.has(area.id)){
          samples.add(area.id);
          console.log(area.id,text);
        }
        const line=` ${tokens.join(" ")} `;
        const site=plan.nearby?.find(s=>s.areaId===area.id);
        const anchors=[area.name,...plan.npcs.filter(n=>n.areaId===area.id).map(n=>n.name),
          ...area.observations?.flatMap(o=>o.subjects)??[],...site?.details.map(d=>d.subject)??[],
          site?.cache?.subject,...plan.preparation?.puzzles.filter(p=>p.areaId===area.id).flatMap(p=>p.writtenSources??[])??[]];
        count("localReference",anchors.some(a=>a && line.includes(` ${key(a)} `)));
        lengths.push(tokens.length);
        count("concisePassage",tokens.length<=120);
        for(const sentence of text.split(/(?<=[.!?][”"]?)\s+|\n+/u)) {
          const id=key(sentence);
          if(words(id).length<8) continue;
          count("freshSentence",!seen.has(id));
          if(seen.has(id)) repeats.set(id,1+(repeats.get(id)??0));
          seen.add(id);
        }
      },
      prompt(d:TableState["play"]["session"]["decision"]) {
        if(!d || d.skillCheck || prompts.has(d.id)) return;
        prompts.add(d.id);
        const labels=[...d.suggestions,...d.nearby?.options.map(o=>o.text)??[]].map(key);
        count("distinctChoices",new Set(labels).size>=2);
      }
    };
  }
  function report() {
    lengths.sort((a,b)=>a-b);
    return {metrics,wordsP95:lengths[Math.ceil(lengths.length*.95)-1],
      repeated:[...repeats].sort((a,b)=>b[1]-a[1]).slice(0,5)};
  }
  return {campaign,count,report};
}
