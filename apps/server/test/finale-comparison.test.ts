import assert from "node:assert/strict";
import test from "node:test";
import {NewCampaignSchema} from "@dnd/shared";
import {benchmarkParty} from "../src/combat-benchmark-party";
import {routeCombat} from "../src/route-combat";
import {generateScenario} from "../src/scenario";

// Rotate the original 24 guided seeds across the two stories. Hold party,
// cover and policy fixed within each pair so story and seed aren't confounded.
test("matched finales separate story effects from seed and rescue policy",async t=>{
  const trials=Number(process.env.FINALE_TRIALS??2);
  assert.ok(Number.isInteger(trials) && trials>0 && trials<=1000);
  const report=[];
  for(const players of [2,4,8]) {
    const party=benchmarkParty(players,3,["fighter"]);
    const plans=await Promise.all(["ready-nutcracker-night-watch","ready-missing-christmas-star"].map(async preparedAdventure=>
      (await generateScenario(NewCampaignSchema.parse({preparedAdventure,oneOffHours:1,storyLanguage:"children",
        partyRange:{min:2,max:8},levelRange:{min:3,max:3}}))).plan));
    for(const cover of [true,false]) for(const medicine of [false,true]) {
      const score={players,cover,medicine,trials,victories:0,deaths:0,casualties:0,down:0,missedTurn:0,rounds:0};
      for(let i=0;i<trials;i++) {
        const seed=48283+i;
        const results=plans.map(plan=>routeCombat(plan,party,"standard",seed,false,cover,false,medicine).finale!);
        const [a,b]=results;
        assert.ok(a && b);
        const mechanics=({roster,outcome,rounds,endingHp,deaths,allActed,knockdowns}:typeof a)=>
          ({roster,outcome,rounds,endingHp,deaths,allActed,knockdowns});
        assert.deepEqual(mechanics(a),mechanics(b),`seed ${seed}, ${players} seats, cover ${cover}, medicine ${medicine}`);
        score.victories+=Number(a.outcome==="victory");
        score.deaths+=a.deaths;
        score.casualties+=Number(a.deaths>0);
        score.down+=a.knockdowns;
        score.missedTurn+=Number(!a.allActed);
        score.rounds+=a.rounds;
      }
      report.push(score);
    }
  }
  t.diagnostic(JSON.stringify(report));
});
