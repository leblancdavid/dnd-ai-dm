import type {StoryBible,DiscoveryPlan} from "@dnd/shared";

export const bible:StoryBible={
  world:{objects:[],witnesses:[{person:"scouts",observed:["flood"],believes:"The bank is unsafe.",absentAction:"Signal from the far bank."}],
    alternatives:[
      {source:"jam",kind:"ordinary",approach:"Remove the reeds.",effect:"Water drains.",limit:"The bank is steep."},
      {source:"flood",kind:"magic",approach:"Fly across.",effect:"Reach the scouts.",limit:"The grain carts still cannot cross."},
      {source:"tide",kind:"inaction",approach:"Wait for low water.",effect:"The ford clears.",limit:"The harvest spoils."},
    ]},
  premise:"A flood leaves a harvest village without a safe road.",place:"Willow ford",time:"Harvest",hook:"flood",
  rules:[{id:"tide",rule:"The river backs up at high tide."}],
  entities:[
    {id:"ford",kind:"place",name:"Willow ford",origin:"An old crossing.",purpose:"Carries carts.",limits:"Low water only.",
      knowledge:"Visible tide marks show the old road.",relations:["scouts"]},
    {id:"scouts",kind:"person",name:"Scouts",origin:"Local volunteers.",purpose:"Guide travellers.",limits:"Stranded on the far bank.",
      knowledge:"Saw the flood arrive.",relations:["ford"]},
  ],
  timeline:[
    {id:"rain",when:"Yesterday",event:"Rain fills the river.",why:"Autumn storms.",involves:["ford"],causes:["tide"],evidence:"High water."},
    {id:"jam",when:"At dusk",event:"Reeds block the sluice.",why:"The water carries debris.",involves:["ford"],causes:["rain"],evidence:"Reeds."},
    {id:"flood",when:"Today",event:"The road floods.",why:"The river backs up.",involves:["scouts","ford"],causes:["jam"],evidence:"Stranded scouts."},
  ],
  story:"The autumn rains drove reeds against the sluice until it stuck fast. The road vanished under the rising river.",
  withoutHeroes:"The harvest spoils.",resolutions:[
    {id:"drain",outcome:"Clear the sluice and reopen the ford.",cost:"The scouts take turns clearing reeds.",requires:["jam"],unresolved:[]},
    {id:"bridge",outcome:"Raise a crossing above the tide.",cost:"The scouts care for the new bridge.",requires:["flood"],unresolved:[]}],
};
export const discoveries:DiscoveryPlan={deductions:[],beats:[
  {id:"water",source:"flood",requires:[],essential:true,reveal:"Flooded road.",opportunity:"Find the scouts.",alternative:"Look at the water."},
  {id:"crossing",source:"jam",requires:["water"],essential:true,reveal:"A blocked crossing.",opportunity:"Open the sluice.",alternative:"Divert the water."},
  {id:"tides",source:"tide",requires:["water"],essential:false,reveal:"The tide is high.",opportunity:"Study the marks.",alternative:"Ask the scouts."},
]};
export function reviewedOutcomes(story:StoryBible,endings:{after?:string}[]) {
  return story.resolutions.map(({id,unresolved},i)=>({resolution:id,unresolved,reachable:true,changeQuote:endings[i]?.after??""}));
}
export const alignment={outcomes:[],bindings:[{beat:"water",passage:"opening"},{beat:"crossing",passage:"choices"},{beat:"tides",passage:"options"}],issues:[],
  quality:{emotion:"Stranded villagers.",voice:"The scouts signal.",curiosity:"Why the flood?",pacing:"Reeds follow water.",
    agency:"Two ways across.",payoff:"Reopened crossing.",originality:"Harvest under threat."}};
