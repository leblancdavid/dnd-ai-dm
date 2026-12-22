import type {CampaignPlan} from "@dnd/shared";

type Rooms=NonNullable<CampaignPlan["nearby"]>;
type Cache=NonNullable<Rooms[number]["cache"]>;
export type Detail=[subject:string,finding:string];
export type ExplorationSet={details:Detail[];caches:Cache[]};

// Each device can also be installed without its trigger. A peculiar mark
// deserves a look, but isn't a promise that the container is dangerous.
export const caches:Cache[]=[
  {subject:"painted chest",warning:"A fan of little dents marks the wood opposite a painted chest.",
    inside:"Inside lies a wooden dragon, one wing still unpainted. Under its belly someone carved, “For Elsie, who isn’t afraid of monsters.”",
    trap:{effect:"impact",sign:"A taut wire vanishes under the lid.",mechanism:"Lifting the lid pulls a pin out of a spring loaded with clay pellets.",
      aftermath:{recent:"A clay pellet rolls underfoot.",later:"Broken clay pellets have been ground to red dust underfoot."},
      bypass:"Wedge the spring with a loose peg",release:"Clay pellets whistle across the room.",miss:"A pellet clips a shoulder."}},
  {subject:"wicker hamper",warning:"One end of a wide ribbon sticks out of a wicker hamper. The other runs up the wall.",
    inside:"Three cups nest inside one another. The smallest is just big enough for a mouse.",
    trap:{effect:"tangle",sign:"The ribbon twitches whenever the wicker bends.",mechanism:"The clasp releases a net of knotted ribbons overhead.",
      aftermath:{recent:"The loose ends of the ribbon net sway overhead.",later:"The ribbon net hangs in a limp knot."},
      bypass:"Tie the ribbon to the hamper handle",release:"A net of ribbons drops from above.",miss:"It takes a little work to untangle the knots."}},
  {subject:"brass dispatch box",warning:"A brass dispatch box gives a tiny tick whenever a foot falls nearby.",
    inside:"A letter begins, “Dear Dad, I got the job!” The rest of the page is covered in tiny, jubilant ships.",
    trap:{effect:"alarm",sign:"A thin rod links the latch to a brass striker.",mechanism:"The rod swings a hammer against a shrill alarm bell.",
      aftermath:{recent:"The little hammer rests against the rim of the bell.",later:"A bright nick in the bell marks where the hammer swung."},
      bypass:"Muffle the bell with a folded cloth",release:"A little hammer swings toward a bell.",miss:"The clang brings answering footsteps. Everyone waits under cover until they fade."}},
  {subject:"blue biscuit tin",warning:"A powdery crescent outlines the lid of a blue biscuit tin.",
    inside:"Only crumbs remain. On the inside of the lid, a child has written a very small apology.",
    trap:{effect:"powder",sign:"A tiny nozzle points up from the rim.",mechanism:"A bellows below the lid blows a cloud of sleeping powder.",
      aftermath:{recent:"Pale powder dusts the ground around the nozzle.",later:"A faint ring of powder marks the edge of the spray."},
      bypass:"Turn the nozzle into an empty jar",release:"A pale cloud blooms above the tin.",miss:"Heavy eyelids close. The others keep watch until the spell of sleep passes."}},
  {subject:"tool case",warning:"The catch on a narrow tool case sits crooked. Fine grooves score the floor in front of it.",
    inside:"Every tool has its own felt pocket, including a tiny spoon labelled ‘emergency pudding’.",
    trap:{effect:"impact",sign:"A steel spring curls behind the catch.",mechanism:"Opening the case lets a wooden mallet swing out at shin height.",
      aftermath:{recent:"The wooden mallet dangles at shin height.",later:"The slack spring has let the mallet sink to the ground."},
      bypass:"Brace the mallet with a scrap of wood",release:"A wooden mallet swings low.",miss:"The blow leaves a smarting bruise."}},
];

const winterSites:Cache[]=[
  ...caches,
  {subject:"frosted footbridge",interaction:{verb:"Cross",part:"icy boards"},
    warning:"A short footbridge leads to a wayside shrine. One board is frosted even on its underside.",
    inside:"At the shrine, someone has draped a tiny red scarf around the carved saint’s nose.",
    trap:{effect:"impact",sign:"There’s a gap under the icy board.",mechanism:"A rocking board tips unwary feet onto hard ice.",
      bypass:"Keep to the beams along the edges",release:"The board tips sideways.",miss:"A hard landing knocks the wind out of the traveler."}},
  {subject:"carol book",interaction:{verb:"Lift",part:"spine"},
    warning:"A large carol book rests on a stand. A line of white dust runs down its spine.",
    inside:"On the last page is a song for two voices. The second part consists entirely of sneezes.",
    trap:{effect:"powder",sign:"A narrow seam in the binding hides a pouch.",mechanism:"The book’s weight holds shut a pouch of enchanted snow.",
      bypass:"Pinch the pouch closed with the bookmark clip",release:"A flurry of snow swallows the stand.",miss:"The spell brings a brief, irresistible nap."}},
  {subject:"silver tassel",interaction:{verb:"Pull",part:"cord"},
    warning:"A silver tassel hangs beside a velvet curtain. A single brass clapper lies below it.",
    inside:"Behind the curtain is a painted moon with a ladder leaning against it. A little stage awaits its actors.",
    trap:{effect:"alarm",sign:"A second cord leads up behind the curtain.",mechanism:"The cord runs through a row of bells on a hidden rail.",
      bypass:"Slide the curtain aside by hand",release:"The bells start to swing.",miss:"A clang brings a curious patrol. Everyone ducks out of sight until it passes."}},
  {subject:"toy soldier’s key",interaction:{verb:"Turn",part:"winding mechanism"},
    warning:"A clockwork soldier holds a parcel. There are loops of wrapping paper around its boots.",
    inside:"The soldier bows and presents a paper medal. It reads ‘For staying awake on the longest night.’",
    trap:{effect:"tangle",sign:"A second cog grips a roll of paper.",mechanism:"Turning the key spins a wrapping arm around whoever stands in front.",
      bypass:"Slip the paper out of the cog",release:"The wrapping arm spins in a wide arc.",miss:"The party peels away layer upon layer of paper."}},
];

export function nearbyRooms(areas:string[],hours:number,set:ExplorationSet,offset:number,local:Detail[]=[]):Rooms {
  const rooms:Rooms=areas.map(areaId=>({areaId,details:[]}));
  if(rooms.length<=hours || set.caches.length<=hours || set.details.length+local.length<4*hours ||
      !Number.isSafeInteger(offset) || offset<0)
    throw Error("Supply four unique details per hour and one more optional site than hours.");
  const rotate=<T>(items:T[])=>items.map((_,i)=>items[(i+offset)%items.length]);
  const details=[...local,...rotate(set.details)].slice(0,4*hours);
  if(new Set(details.map(([name])=>name.toLowerCase())).size!==details.length) throw Error("Duplicate nearby detail.");
  details.forEach(([subject,finding],i)=>rooms[i%rooms.length].details.push({subject,finding}));
  const available=rotate(set.caches);
  for(const [i,room] of rotate(rooms).entries()){
    if(available[i]) room.cache={...available[i],rank:i+1};
  }
  return rooms;
}

export const winterExploration:ExplorationSet={caches:winterSites,details:[
  ["knitted scarf","It starts in careful red stitches and ends in wild loops of green. Two different pairs of hands made this scarf."],
  ["little boots","Two little boots stand toe to toe. A robin has tucked a feather into each one."],
  ["paper village","Each paper house has a different roof. Through a window you can just make out a second, even smaller village."],
  ["crooked portrait","The family in the portrait all wear their best clothes. Their dog wears the mayor’s chain."],
  ["pine wreath","A wren has lined the heart of the wreath with wool. One bright eye watches from inside."],
  ["carved sleigh","Tiny tooth marks run along one runner. Somebody tried to eat the sleigh before discovering it was wood."],
  ["ink blot","Two ink-stained thumbprints have become a pair of dancing penguins with the addition of a few fine strokes."],
  ["patchwork mittens","A string joins the mittens. A much shorter string joins a second pair sewn for a doll."],
  ["painted lantern","The flame makes a fox on the painted glass chase its own shadow."],
  ["sheet of music","A greasy fingerprint marks the same note in every verse. In the margin: ‘Take a breath here, Uncle.’"],
  ["porcelain goose","A crack runs down the goose’s neck. Whoever mended it gave it a smart gold collar."],
  ["bundle of letters","Every envelope bears the same address in a different hand. A whole street has written to their old teacher."],
  ["woolly hat","A pair of neat holes in the crown leaves room for two very small horns."],
  ["tiny cradle","A walnut shell rocks on curved slivers of bark. Inside, a hazelnut sleeps under a scrap of lace."],
  ["chalk marks","A row of dated marks climbs a wooden post. This year someone has added a second row for the puppy."],
  ["old skates","The leather is worn thin. On the soles are the words ‘Left’ and ‘Other left’."],
]};
