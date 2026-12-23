import type {DiscoveryPlan,StoryBible,NarrativeReport,CampaignPlan,Scenario} from "@dnd/shared";
import {approvedReport} from "../narrative/authoring";
import {playerPassages} from "../narrative/playback";

// Private, versioned fiction. The story is identical across durations and
// mechanisms. A fresh table needs no network call to play this edition.
export const hollybrook:StoryBible={
  premise:"A theft that looks selfish is a frightened attempt to save a life.",
  place:"Hollybrook, a village beneath a snowy mountain pass",time:"Christmas Eve",hook:"borrow",
  rules:[
    {id:"sunfire",rule:"The toy makers store sunshine as enchanted fire. Ordinary heat cannot kindle it. Daylight can."},
    {id:"hunger",rule:"Mountain soot sprites follow the scent of enchanted fire. A gale can blow them down a flue."},
    {id:"charge",rule:"The star holds one day’s sunfire. Once spent, it needs daylight to charge again."},
    {id:"song",rule:"Pip’s spark remembers Grandad’s songs. If it dies, sunlight can wake Pip but cannot recover those memories."},
    {id:"call",rule:"In fog, drivers listen for an echo of their bell to guide them down. Grandad tuned the feather to that pitch. A blast from the workshop bellows will sound it across the valley once, splitting the delicate reed."},
  ],
  entities:[
    {id:"roof",kind:"place",name:"Chimney Walk",origin:"The village sweeps built a path along the ridge.",purpose:"Access to every flue.",limits:"Exposed to the gale.",relations:["bakery","workshop"],knowledge:"The brass chimney is visible here."},
    {id:"bakery",kind:"place",name:"Hollybrook Bakery",origin:"The village meeting place beside the field.",purpose:"Feeds the village and welcomes the driver.",limits:"Its oven burns ordinary wood.",relations:["clem"],knowledge:"The window overlooks the ladder and star post."},
    {id:"clem",kind:"person",name:"Clem",origin:"Village baker and mender of mittens.",purpose:"Get the giant biscuit to the driver.",limits:"Cannot see the roof from the ovens.",relations:["dotti"],knowledge:"Recognises the stitching and the bird’s call. Did not see who took the star."},
    {id:"workshop",kind:"place",name:"Hearth Workshop",origin:"Dotti inherited her grandfather’s workshop.",purpose:"Kindle mechanical toys with stored sunlight.",limits:"A cold hearth cannot wake a stopped heart.",relations:["dotti","sunfire"],knowledge:"The old hearth and charging lantern are here. Grandad built the bench so he could operate hot fittings without burning his hands."},
    {id:"dotti",kind:"person",name:"Dotti",origin:"Apprenticed to her grandfather.",purpose:"Save the last bird they made together.",limits:"She knows how to wind toys but has never serviced the lantern.",relations:["pip","star"],knowledge:"Found Pip by the flue. Mistakes the dead fire for storm damage."},
    {id:"pip",kind:"object",name:"Pip",origin:"Dotti and her grandfather built the bird together.",purpose:"Whistle the children awake.",limits:"The wings play the tune. A stopped heart needs sunfire.",relations:["feather","sunfire"],knowledge:"Brass feathers whistle in the wind."},
    {id:"feather",kind:"object",name:"brass feather",origin:"A tuned reed on Pip’s left wing.",purpose:"Sounds the missing note and supplies a pattern for repair.",limits:"The root tore. A new hinge is needed.",relations:["pip"],knowledge:"The hinge fits the injured wing."},
    {id:"star",kind:"object",name:"village star",origin:"Made to feed the workshop hearth.",purpose:"Its light guides the sleigh through snow.",limits:"Open the lantern before aiming the light.",relations:["charge","workshop"],knowledge:"The old carol records its first use."},
    {id:"sprites",kind:"threat",name:"soot sprites",origin:"Mountain chimneys.",purpose:"Devour sunfire.",limits:"Cannot reach a sealed flame.",relations:["hunger"],knowledge:"They follow the light in the ash but can only reach the star once the lantern opens."},
  ],
  timeline:[
    {id:"beacon",when:"Long ago",event:"The toy makers hung their star above the bakery.",why:"Its light had guided a lost driver home.",causes:["sunfire"],involves:["star","bakery"],evidence:"A framed carol."},
    {id:"gale",when:"At dusk",event:"A gale blew hungry spirits down the workshop flue.",why:"The enchanted hearth drew them.",causes:["hunger"],involves:["sprites","workshop"],evidence:"Soot moving against the wind."},
    {id:"cold",when:"Minutes later",event:"The hearth went dark. Ice started forming on the flue.",why:"The spirits ate its flame and snow froze in the cold chimney.",causes:["gale"],involves:["workshop","sprites","dotti"],evidence:"No smoke, ice and a broken brush."},
    {id:"escape",when:"Before the first bell",event:"Pip tore his wing escaping before ice sealed the flue. Clem heard him. Dotti carried him inside.",why:"He flew up the cooling flue to call for help.",causes:["cold","sunfire"],involves:["pip","dotti","feather","clem","roof"],evidence:"A broken note and a torn feather at the rim."},
    {id:"borrow",when:"The opening",event:"Dotti took the star from the roof.",why:"She hoped a spark would revive Pip before the sleigh arrived.",causes:["beacon","escape"],involves:["dotti","star","bakery"],evidence:"Sooty prints, a swinging hook and silver-stitched wool."},
    {id:"jam",when:"While the party searches",event:"The frozen catch bent when Dotti fitted the star. Thawing it left the lantern stuck shut.",why:"The cold workshop froze the release. She has never had to reset it.",causes:["cold","borrow"],involves:["dotti","star","workshop"],evidence:"A bent catch on the brass casing."},
  ],
  world:{
    objects:[
      {entity:"star",owner:"bakery",place:"workshop",condition:"Full of daylight.",changes:[
        {event:"beacon",holder:"bakery",place:"bakery",condition:"Hanging from the roof post."},
        {event:"borrow",holder:"dotti",place:"roof",condition:"Carried across the roofs."},
        {event:"jam",holder:"workshop",place:"workshop",condition:"Caught inside the lantern, still charged."}]},
      {entity:"pip",owner:"dotti",place:"workshop",condition:"Singing.",changes:[
        {event:"escape",holder:"dotti",place:"workshop",condition:"Stopped heart and torn wing."}]},
      {entity:"feather",owner:"dotti",place:"workshop",condition:"Part of Pip’s wing.",changes:[
        {event:"escape",holder:"roof",place:"roof",condition:"Torn off at the hinge."}]},
    ],
    witnesses:[
      {person:"clem",observed:["escape"],believes:"Recognises the broken call but cannot see who took the star.",absentAction:"Keep the children singing and the biscuit warm."},
      {person:"dotti",observed:["cold","escape","borrow","jam"],believes:"Blames the storm. Only after taking the star did she learn she could not pour out a single drop.",absentAction:"Thaw the latch and try to work out Grandad’s release."},
    ],
    alternatives:[
      {source:"jam",kind:"ordinary",approach:"Warm the latch.",effect:"The ice melts.",limit:"The catch is bent."},
      {source:"gale",kind:"ordinary",approach:"Reflect light.",effect:"Sprites follow it.",limit:"Trap them before battle."},
      {source:"call",kind:"ordinary",approach:"Whistle back.",effect:"Pitch identifies home.",limit:"Only the reed and bellows carry that far here."},
      {source:"escape",kind:"magic",approach:"Mending on the torn feather.",effect:"A single small tear can be repaired with both pieces present.",limit:"Repairing metal cannot rekindle sunfire."},
      {source:"beacon",kind:"magic",approach:"Cast Light on the roof.",effect:"Nearby travellers can see the roof.",limit:"A small pool of light is lost in the blizzard above the clouds."},
      {source:"charge",kind:"inaction",approach:"Wait for daylight.",effect:"Pip can wake in daylight.",limit:"Grandad’s songs fade away and the children miss their ride."},
    ],
  },
  story:`The first winter the toy makers caught sunshine in a brass star, they kept it for the workshop. Then a lost driver followed its glow through a blizzard. After that the star spent Christmas Eve on the bakery roof.

Years later Dotti and her grandfather made a bird to whistle the village awake. He tuned one reed to the sleigh bell that called the children out for their midnight ride. She gave the heart its first spark. That spark remembers every tune he taught the bird. Every morning since he died, Dotti has heard a little of his whistle in Pip’s song.

Tonight a storm blew soot sprites down the flue. They drank the fire. Pip flew for help as ice crept up the chimney. His last note broke off on the rim. Dotti carried him down, but his heart was already slowing.

She could see the village star from the workbench. One spark, she thought. She slipped across the roofs and took it. By the time the first bell sounded she was already on her way back. Only then did she find Grandad’s warning: tip the star once and all the sunshine pours out. Everyone came to her for repairs. She couldn’t bring herself to ask Clem for help.

The old lantern closed round the star and stuck fast. Now Dotti needs someone to help free it. The sprites that drank the hearth fire are still hiding in the ashes. They follow each glimmer of sunlight across the hearth, waiting for the glass to lift.`,
  withoutHeroes:"The star stays trapped. The children miss their midnight ride and Pip loses Grandad’s songs.",
  resolutions:[
    {id:"guide",requires:["jam","charge","song"],outcome:"Guide the driver tonight. Dotti repairs Pip and sunlight wakes him at dawn.",cost:"Grandad’s songs fade forever.",unresolved:["songs"]},
    {id:"warm",requires:["jam","charge","song"],outcome:"Wake Pip now. His repaired song welcomes the driver in daylight.",cost:"The children miss their midnight ride.",unresolved:["ride"]},
    {id:"whistle",requires:["escape","charge","call"],outcome:"Signal through the returned feather while Dotti gives Pip the light. The children ride and Pip remembers.",cost:"The reed splits and needs replacing.",unresolved:[]},
  ],
};

const discoveries:DiscoveryPlan={deductions:[{beat:"found",purpose:"Open the lantern.",whyNow:"The catch bent in the frost.",bypass:"Break the brass casing."}],beats:[
  {id:"missing",source:"borrow",requires:[],essential:true,reveal:"The beacon is gone before the third bell.",opportunity:"Trace the thief from the window.",alternative:"Follow the path by the stairs."},
  {id:"thread",source:"borrow",requires:["missing"],essential:false,reveal:"Red wool is snagged on the hook.",opportunity:"Inspect the hook.",alternative:"Ask the baker about the song."},
  {id:"wing",source:"escape",requires:["missing"],essential:false,reveal:"A torn feather marks an escape.",opportunity:"Inspect the soot.",alternative:"Ask the maker."},
  {id:"found",source:"jam",requires:["missing"],essential:true,reveal:"The lantern has trapped the star.",opportunity:"Examine the release.",alternative:"Break the casing."},
  {id:"motive",source:"escape",requires:["found"],essential:false,reveal:"Dotti wants to save a last link to her grandfather.",opportunity:"Ask Dotti.",alternative:"Read her note."},
  {id:"danger",source:"gale",requires:["found"],essential:true,reveal:"The spirits that ate the fire want the star.",opportunity:"Protect the workshop.",alternative:"Retreat."},
  {id:"cost",source:"charge",requires:["danger"],essential:true,reveal:"There is only enough stored light for one task. Daylight cannot bring back a lost song or a missed ride.",opportunity:"Choose who gets the light.",alternative:"Find another way to guide the driver."},
]};

export function hollybrookReport(s:Scenario,p:CampaignPlan):NarrativeReport {
  const direct=playerPassages(s,p,false),all=playerPassages(s,p,true);
  const index=p.areas.findIndex(a=>a.id==="final");
  function observation(label:string) {
    const key=Object.keys(all).find(k=>all[k].startsWith(`${label}: `));
    if(!key) throw Error(`Missing authored observation: ${label}`);
    return key;
  }
  const paths:Record<string,string>={missing:"opening",thread:observation("Inspect the iron hook"),
    wing:observation("Inspect the soot"),found:`areas[${index}].description`,
    motive:observation("Ask Dotti what happened"),danger:"warning",cost:"choices"};
  const bindings=discoveries.beats.map(({id:beat,essential})=>{
    const passage=paths[beat];
    if(!(essential?direct:all)[passage]) throw Error(`Missing passage for ${beat}`);
    return {beat,passage};
  });
  return approvedReport({version:1,bible:hollybrook,discoveries,bindings,revisions:[],readings:[]});
}
