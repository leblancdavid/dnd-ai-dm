// The visible clues, controls and consequences live together. Changing an
// answer must change the clues, the safe previews and the proof together.
const title="The Christmas Star That Sneezed";
const cost="The stair opens without cover and the village loses its singing clock.";
const result="The guard rail rises to give cover, and the stair to the star opens.";
const clues="The songbook says the left socket plays the drum. The tag says the middle socket cannot play the bells. Both clues are available without a roll.";
const puzzle={
  areaId:"tower",title:"Three Sounds for a Star",
  setup:"A songbook and a tag hang beside a peg and a handle. Three sockets run left to right. Backup: Break the singing clock. The price: "+cost,
  clues,solution:"The drum goes on the left. The middle cannot play the bells, so it plays the pipe. Place the peg in the right socket and pull the handle.",
  writtenSources:["songbook","tag"],fallback:"Break the singing clock. "+cost,
  mechanics:{
    socketBoard:{reset:"free",commit:"handle",wrongCommit:"lock",previews:["blue","amber","green"]},
    proof:{evidence:clues,condition:"Pull the handle with the peg in the right socket.",result,requirements:[["handle"],["pull"]]},
    orientation:"To open the stair, find the bells socket. Left, middle and right serve pipe, bells, drum, one each in unknown order. Place the peg to see a light. Lift it to reset. Pull the handle to play. A wrong pull locks the board until you break the singing clock.",
    moves:[
      {at:0,action:"Test the left socket",response:"A blue line appears while the peg rests there.",effect:"test"},
      {at:0,action:"Test the middle socket",response:"An amber line appears while the peg rests there.",effect:"test"},
      {at:0,action:"Place the peg in the right socket",response:"A green line appears while the peg rests there.",effect:"advance"},
      {at:0,action:"Break the singing clock",response:cost,effect:"bypass"},
      {at:1,action:"Pull the handle",response:result,effect:"advance"},
      {at:1,action:"Lift the peg",response:"The peg comes free. No socket is selected.",effect:"test"},
      {at:1,action:"Break the singing clock",response:cost,effect:"bypass"},
    ],
    steps:["Place the peg in the right socket","Pull the handle"],
    rule:"Each sound belongs to one socket. Lights show position only. A wrong pull locks the handle.",
    misconception:"The light does not tell you the sound.",
    distinguishingTest:"Which two places can you rule out for the bells?",
    partialFeedback:"Lift the peg to undo your choice.",alternative:"Move the peg to the right socket, then pull the handle.",
    bypassCost:cost,
  },
  hints:{notice:"Read the songbook and the tag aloud.",compare:"Which two places can you rule out for the bells?"},
};

const openingCheck={skill:"sleightOfHand",dc:10,reason:"Catch the runaway parcels before they land in the icing."};
const openingDecision={question:"A stack of parcels slides uphill past your boots. Where do you start?",
  suggestions:["Ask Pip about the star","Catch the parcels","Read the delivery list","Travel to Toy Shop"],
  suggestionChecks:[null,openingCheck,null,null]};
const choice="The star has one big flash left. Open the sky hatch to guide the Christmas sleigh here tonight. The village will eat by candlelight. Or pull the lantern cord to light every home. The sleigh will have to wait for daylight.";
const routeChoices=[
  {approach:"Send the flash up through the roof.",consequence:"The sleigh arrives tonight. The house lamps stay dark until dawn.",
    objective:{condition:"sky-beacon",commands:["Open the sky hatch","Raise the sky hatch","Lift the sky hatch"],
      result:"The sky hatch opens and a gold beam shoots up through the snow.",
      explanation:"Open the sky hatch to guide the sleigh here tonight. The village will have to eat by candlelight.",
      aftermath:"Pip catches a red parcel as the sleigh skims the rooftops. Later, families pass candles down the long supper table so everyone can see to open their gifts."}},
  {approach:"Share the flash among all the houses.",consequence:"Every home shines tonight. Gifts arrive in the morning.",
    objective:{condition:"home-lights",commands:["Pull the lantern cord","Tug the lantern cord","Draw the lantern cord"],
      result:"The lantern cord drops and warm lights bloom in every window.",
      explanation:"Pull the lantern cord to light every home tonight. The sleigh must wait until morning to bring the gifts.",
      aftermath:"Pip spots a little face grinning in every bright window. Later, the children leave warm socks for the driver and wake to the sound of a sleigh at sunrise."}},
];

const square={
  id:"square",name:"Cookie Square",description:"A Christmas tree stands between a cake stall and the Toy Shop. A delivery list flaps on the stall.",
  arrivals:{first:"The smell of ginger fills the square.",peaceful:"Pip dusts sugar from his cap.",urgent:"Pip steadies the stack of parcels.",setback:"Pink icing drips off a parcel.",changed:"A row of candles shines along the stall."},
  observations:[
    {kind:"ask",publicIntroduction:true,subjects:["Pip","postmaster"],commands:["Ask Pip about the star","Ask Pip what needs attention","Ask Pip about the lights"],
      finding:"Pip says, “I heard a sneeze from the tower. Then every light flew up the blue tube. Nell built it. Try her toy shop!”",
      question:"Will you check the list or visit Nell?",suggestions:["Read the delivery list","Travel to Toy Shop"]},
    {kind:"read",subjects:["delivery list","list"],commands:["Read the delivery list","Inspect the list"],
      finding:"The list shows one last load for the Toy Shop: a whole sack of tickle feathers. Nell signed for it just before the lights went out.",
      question:"Who can tell you about that last delivery?",suggestions:["Ask Pip about the star","Travel to Toy Shop"]},
  ],
  geography:{entry:"Enter from the snowy lane.",distances:"The stall is ten feet from the shop.",elevation:"A slight slope rises to the shop.",
    sight:"The dark tower rises above the roofs.",concealed:"No hidden exits.",objects:"Cake stall, delivery list, parcels, tree and candles.",hazards:"Soft icing can spoil the wrapping."},
  discovery:"Pip saw lights fly up the blue tube. The list records the feather delivery. Either lead points to the Toy Shop.",
  atmosphere:"Warm ginger and the squeak of boots in snow.",
  scene:{goal:"Find out why the Christmas lights went out.",obstacle:"The parcels are sliding uphill.",pressure:"The sleigh needs a light to land.",
    evidence:"Pip saw light enter the blue tube. The list names Nell.",choice:"Read, help, ask or go straight to Nell.",departure:"The shop door stands open.",
    complete:"The party sets out for the shop.",consequence:"Pip lights candles while the party is away."},
};
const shop={
  id:"shop",name:"Toy Shop",description:"Nell stands on a stool below a blue tube. A torn sack rests beside a toy goose. A paper trail leads to Star Tower.",
  arrivals:{first:"A wooden goose sneezes a tiny feather onto Nell’s nose.",peaceful:"A line of toy ducks waddles round the bench.",urgent:"The tube gives a high whistle.",setback:"The goose sneezes again.",changed:"Nell sets a clean scarf over the goose."},
  observations:[
    {kind:"ask",onArrival:true,publicReply:true,subjects:["Nell","goose"],commands:["Ask Nell about the goose","Ask Nell about the feathers","Ask Nell about the star","Ask Nell about the tube"],
      finding:"Nell says, “I filled the goose with tickle feathers. One flew up the blue tube to the star! A sneeze makes the star suck light in. The tower has a switch to let it out.”",
      question:"Do you follow the tube or check Nell’s story?",suggestions:["Inspect the torn sack","Travel to Star Tower"]},
    {kind:"inspect",onArrival:true,subjects:["torn sack","sack"],commands:["Inspect the torn sack","Examine the sack"],
      finding:"One white feather sticks out of the torn sack. More feathers lead from the toy goose to the mouth of the blue tube.",
      question:"How do the feathers get up to the star?",suggestions:["Inspect the blue tube","Ask Nell about the goose"]},
    {kind:"inspect",onArrival:true,subjects:["blue tube","tube"],commands:["Inspect the blue tube","Examine the tube"],
      finding:"The blue tube has a label that reads: Release trapped light at the top of Star Tower. A feather shoots up the tube. The star sneezes and a spark flies after it.",
      question:"Do you go to the tower or talk to Nell first?",suggestions:["Travel to Star Tower","Ask Nell about the goose"]},
    {kind:"read",onArrival:true,subjects:["toy manual","manual"],commands:["Read the toy manual","Read the manual"],
      finding:"The toy manual warns that a sneeze winds up the tin guards. The guards protect the light switches until their springs run down in battle.",
      question:"What do you do about the tin guards?",suggestions:["Ask Nell about the star","Travel to Star Tower"]},
  ],
  geography:{entry:"The shop door opens onto Cookie Square.",distances:"The workbench is ten feet from either exit.",elevation:"A low ramp leads to the tower.",
    sight:"The tube and tower entrance are visible.",concealed:"No roll is needed to see the feathers.",objects:"Torn sack, toy goose, blue tube, toy manual, loose paper and a workbench.",hazards:"The toy goose can give a harmless nip."},
  discovery:"Nell explains the feather accident freely. The blue tube and a trail of feathers also reveal it. The toy manual explains the guards.",
  atmosphere:"Pine shavings smell sharp. The goose makes a noise like a wet boot.",
  scene:{goal:"Trace the sneeze.",obstacle:"Pip suspects the wind, but the feathers move uphill.",pressure:"The star is running out of sneezes.",
    evidence:"The goose lost feathers into the blue tube.",choice:"Examine the tube, ask Nell or follow the path.",departure:"A ramp runs to Star Tower.",
    complete:"The party knows where to release the light.",consequence:"Nell can stop more feathers getting in. Only the tower switches can free trapped light."},
};
const tower={
  id:"tower",name:"Star Tower",description:"A singing clock blocks a stair. A songbook and a tag hang next to its peg and handle. Tin guards stamp above. A star with a pink nose sniffs behind them.",
  arrivals:{first:"A tin boot taps in time with the ticking.",peaceful:"Snow brushes the little round windows.",urgent:"The star takes a very deep breath.",setback:"A tin boot stamps twice.",changed:"Gold dust floats in the air."},
  observations:[{kind:"read",onArrival:true,subjects:["switch labels","labels"],commands:["Read the switch labels","Inspect the switch labels"],
    finding:choice,question:"How do you reach the switches?",suggestions:["Read the songbook","Read the tag"]}],
  geography:{entry:"The ramp returns to the Toy Shop.",distances:"The clock is at the foot of a ten-foot stair. The guards stand twenty feet beyond it.",
    elevation:"A platform at the top holds the controls.",sight:"The switch labels are large enough to read from below.",
    concealed:"The star holds one last flash. The labels explain it.",objects:"Singing clock, peg, handle, sockets, songbook, tag, guard rail, sky hatch and lantern cord.",
    hazards:"The tin guards wake when the stair opens. A sack of snow hangs over the platform."},
  discovery:`The clock's two sources are free to read. A wrong pull locks the clock. Breaking it opens the stair without cover. The labels say: ${choice}`,
  atmosphere:"Cold brass smells of pennies. The star whistles through its nose.",
  scene:{goal:"Open the stair, defeat the guards and release the last flash.",obstacle:"The singing clock bars the stair.",pressure:"The guards are winding up.",
    evidence:"Two written clues explain the music. The switch labels explain the cost.",choice:"Solve or break the clock. Win the fight. Decide where the light goes.",
    departure:"The ramp remains open for retreat.",complete:"One switch is used after victory.",consequence:choice},
};

const pip={name:"Pip Snow",role:"Postmaster",areaId:"square",motive:"Help the last sleigh land safely.",
  portrayal:"Quick rhymes and a twitching red cap. Knows the deliveries, not the controls.",
  conversation:{knows:"The lights went up the tube after the sneeze.",suspects:"The shop has a clue.",mistaken:"Pip thinks the wind blew out the lights.",
    conceals:"He saved a cookie for the driver.",trade:"Offers directions freely.",initiates:"Asks who can check the list.",voice:"Short and bouncy.",
    reaction:"Straightens his cap when surprised.",changesMind:"A feather trail points to the goose.",routine:"Collects parcels and lights candles."},
  agenda:{fear:"No sleigh tonight.",belief:"No home should be forgotten.",offstage:"Puts out candles.",leverage:"Helping with parcels earns a smile."}};
const nell={name:"Nell Bell",role:"Toy maker",areaId:"shop",motive:"Put right the goose accident.",
  portrayal:"Soft voice. Imitate the goose when nervous. Knows the tube, not the puzzle answer.",
  conversation:{knows:"A feather flew to the star and a sneeze drew the lights inside.",suspects:"Only one flash is left.",mistaken:"She thought the feathers were too heavy to fly.",
    conceals:"She is embarrassed about the torn sack.",trade:"Freely explains the goose and tube.",initiates:"Asks whether anyone saw a feather.",
    voice:"Whispers and honks.",reaction:"Laughs at gentle jokes.",changesMind:"A feather in the tube confirms the cause.",routine:"Mends the sack."},
  agenda:{fear:"Spoiling Christmas.",belief:"Toys are for sharing.",offstage:"Stops loose feathers.",leverage:"An offer to help gets her talking."}};

const scenario={
  title,premise:"On Christmas Eve the town star sneezes and swallows every lamp light. The last sleigh circles in the dark.",
  setting:"Sugarpine, a snowy village where toys wake up on Christmas Eve.",
  tone:"Warm, funny and brave. Tin toys come apart into springs and buttons. Avoid frightening injury descriptions. Respect losses and real costs.",
  worldIntroduction:"Every Christmas Eve the people of Sugarpine set a lamp in each window. Up on Star Tower, a little star gathers a spark from every lamp. It shines a path through the snow for the last sleigh of the night.",
  openingScene:"You stand in Cookie Square. The whole village counts down. Three. Two. One.\n\n“Aaah… CHOO!”\n\nThe star sneezes so hard that every light in town flies up its nose. In the dark, a small voice says, “Oh, crumbs.”",
  openingHook:"A match flares. Pip Snow, the postmaster, has a cake on his head. “The sleigh can’t land in the dark! Will you help us get our light back?”",
  openingDecision,quest:"Find out why the star sneezed and free the Christmas light.",
  hooks:["The lights flew uphill.","A toy goose has lost a feather.","Tin boots stamp inside Star Tower."],
  npcs:[pip,nell].map(({name,role,portrayal})=>({name,role,description:portrayal})),
  blueprint:{
    environment:"Snowy Sugarpine. Allow ten minutes for the square, fifteen each for the shop, clock and battle, then five for the final choice.",
    openingAreaId:"square",areas:[square,shop,tower],
    routes:[{from:"square",to:"shop",partyTravelMinutes:1,description:"The open shop door leads both ways between Cookie Square and the Toy Shop."},
      {from:"shop",to:"tower",partyTravelMinutes:2,description:"A short ramp follows the tube between the Toy Shop and Star Tower in both directions."}],
    npcs:[pip,nell],
    mainStory:{conflict:"A feather made the star sneeze. Its magic drew the lights in and wound up the guards.",stakes:choice,
      milestones:[{areaId:"shop",objective:"Trace the feathers, open the stair, defeat the tin guards and release the light.",
        clue:{revelation:"The star draws light in when it sneezes.",discovery:"Ask Nell or watch the feather in the tube.",fallback:"A stray feather shoots up the tube. A sneeze pulls in the last spark from the stove."},
        skillChallenges:[
          {areaId:"square",commands:["Catch the parcels","Save the parcels"],trigger:"The stack slides toward the icing.",check:openingCheck,
            parallelObservations:["Read the delivery list","Inspect the list","Ask Pip about the star","Ask Pip about the lights","Ask Pip what needs attention"],
            success:"The parcels land safely in Pip’s sack. The wrapping stays dry.",setback:"The parcels land in the icing. Pip starts wrapping them again."},
          {areaId:"tower",commands:["Secure the snow sack","Tie the snow sack"],trigger:"The sack above the platform swings loose.",
            check:{skill:"athletics",dc:10,reason:"Secure the heavy snow sack above the platform."},
            success:"The sack swings safely against the wall.",setback:"Snow spills down the stair. All the steps are still clear."},
        ]}],
      climax:{routes:routeChoices,encounterIndex:1,decision:choice,
        payoff:"Remember Pip and the Christmas supper. Show the chosen price. If the clock broke, the villagers must sing the hours themselves. Mention the parcels only as witnessed.",
        requiredBattle:{identities:["the tin guards"],afterPuzzle:0,solveCover:true,
          warning:{text:"Clank! {count} tin guards march across the top step. One tries to blow a whistle, but it has no mouth. The toys have no ears to hear a plea. You must beat them to reach the switches. The ramp behind you is clear.",
            question:"Do you face the tin guards, read the switch labels from here, or go back down the ramp?",
            confront:"Face the tin guards",inspect:"Read the switch labels"},
          opposition:"The wind-up guards defend both switches. They have no ears. They cannot bargain. Defeat all guards before touching a switch.",
          leverage:"Solving the singing clock raises a guard rail for cover. Bypassing the clock leaves no cover.",
          escalation:"Once the stair opens, the guards block the switches. A hero approaching either switch starts combat. The ramp allows retreat."}},
      endings:[...routeChoices.map(r=>r.objective.aftermath),
        "Defeat: The guards keep the light. Pip lights candles and the sleigh turns back. The star still needs help.",
        "Retreat: Pip marks the landing closed. The gifts wait and the village eats by candlelight.",
        "Partial: If the goose was fixed, the sneezes stop but the trapped light stays inside. The sleigh waits for morning."],
    },
    encounters:[
      {kind:"exploration",areaId:"shop",setup:shop.description,objective:"Trace the feather to the tower.",monsterKeys:[],
        alternatives:"Look at the tube or talk to Nell. Neither needs a check.",prep:{act:1,trigger:"Enter the Toy Shop.",aftermath:"The tube leads up to Star Tower.",partyVariants:[]}},
      {kind:"combat",areaId:"tower",setup:"Tin guards wake with a clatter. Their painted eyes fix on the switches; the guard rail provides cover only if the clock is solved.",
        objective:"Defeat every tin guard to reach the two switches.",monsterKeys:["animated_armor","flying_sword"],
        alternatives:"Take cover if earned, draw the toys away from a friend or focus on a single toy. Retreat leaves the switches guarded.",
        prep:{layout:"close-quarters",act:1,partyVariants:[],trigger:"After puzzle 0 is solved or bypassed, the guards attack anyone approaching the switches.",
          aftermath:"The last spring pops out. The switches are clear. "+choice,
          challenge:{kind:"protect",rounds:1,goal:"Keep the whole party on their feet.",success:"Everyone stays on their feet.",failure:"A hero falls during the fight."}}},
    ],
    sideStories:[{title:"Pink Parcels",areaId:"square",hook:"The parcels are sliding into the cake icing.",outcome:"Saved parcels keep their bright paper. Otherwise Pip has some sticky work to do."}],
    detourGuidance:"Let players invent a new Christmas tradition or name the goose. The list and Pip both point to Nell. Follow the tube without a roll. The tower labels give the prices. Never assume the parcels were saved.",
    preparation:{
      invitations:[{areaId:"square",aptitudes:["sleightOfHand"],opportunity:"Catch the parcels.",dilemma:"Help Pip or chase the light.",payoff:"Pip has less wrapping to do."},
        {areaId:"tower",aptitudes:["investigation","perception"],opportunity:"Read different sources aloud.",dilemma:"Save the clock or break it.",payoff:"A raised rail offers cover."}],
      branches:[{areaId:"square",affects:"square",npc:0,subject:"parcels",commands:["Catch the parcels","Ask Pip to catch the parcels"],minutes:10,
        success:"Pip puts away the dry parcels.",failure:"Pip starts wrapping sticky parcels again.",delay:"The icing sets on the paper.",
        negotiation:"Pip dives for the parcels.",detour:"Pip works alone at the stall.",
        followUps:["The parcels sit in a neat dry row.","Pink paper hangs up to dry.","Pip scrapes hard icing off a box.","Pip brushes sugar off his coat.","Pip is still sorting the last boxes."].map((change,i)=>
          ({areaId:"square",outcome:["success","failure","delay","negotiation","detour"][i],subject:`wrapping-${i}`,change}))}],
      mysteries:[{truth:"A goose feather caused the sneeze.",timeline:"Nell filled the goose. A feather flew up the tube. The star sneezed.",
        motive:"Nell wanted a toy that tickled.",contradiction:"Wind cannot explain sparks flying uphill through a tube.",
        leads:[{areaId:"square",source:"delivery list",clue:"Nell received feathers."},{areaId:"shop",source:"blue tube",clue:"Feathers fly up to the star."},
          {areaId:"tower",source:"star",clue:"The star has a feather on its nose."}]}],
      history:[{event:"The toy makers built a clock to guard the stair.",presentDayImpact:"Only the sound of bells opens it safely."}],
      puzzles:[puzzle],developments:[{areaId:"square",trigger:"departure",npc:0,subject:"candles",change:"Pip sets candles along the stall."}],
      traps:[{areaId:"tower",title:"Snow Shower",warning:"A sack of snow swings above the platform.",trigger:"Bump the sack.",bypass:"Walk around the sack or tie it up.",
        consequence:"A shower of snow covers the nearest hat. The sack is empty."}],
      rewards:[{areaId:"square",title:"Christmas Thanks",condition:"Free the light.",loot:"Pip offers each hero a ginger star and five gold pieces."}],
      partyGuidance:"Invite different heroes to speak for the goose, read each clue, test the peg, explain the choice and operate the handle. Ask a quiet hero to suggest a tactic. Let the party debate the final choice. Never choose for them.",
    },
    oneOffRoute:[{kind:"investigation",index:0},{kind:"puzzle",index:0},{kind:"combat",index:1}],
  },
};

// Standard difficulty, reviewed at each table size in close quarters.
const guard="animated_armor",blade="flying_sword",wing="homunculus";
export default {
  scenario,
  rosters:{1:{
    2:{2:[wing,wing,wing],3:[blade,wing,wing],4:[blade,blade],5:[blade,blade],6:[guard,blade],7:[blade,blade,blade],8:[guard,guard]},
    3:{2:[wing,wing,wing],3:[blade,blade],4:[guard,blade],5:[blade,blade,blade,blade],6:[guard,guard],7:[guard,guard],8:[guard,guard]},
    4:{2:[blade,wing,wing],3:[guard,blade],4:[guard,guard],5:[guard,blade,blade,blade],6:[guard,blade,blade,blade],7:[guard,guard,guard],8:[guard,guard,guard,blade]},
    5:{2:[guard,blade],3:[guard,guard],4:[guard,guard,guard],5:[guard,guard,guard,guard],6:[guard,guard,guard,blade,blade,blade],7:[guard,guard,guard,guard,blade,wing],8:[guard,guard,guard,guard,guard]},
  }},
  settings:[{label:"Snowy mountains",detail:"The echoes of sleigh bells bounce from peak to peak."},{label:"Northern forest",detail:"Fir trees bow under caps of fresh snow."}],
  moods:[{label:"Playful",line:"A gingerbread man takes his chance and runs for it."},{label:"Cozy",line:"Someone puts a warm mitten in your hand."}],
};
