import {expect,test} from "vitest";
import {createCharacterDraft,explorationTrap,passiveTrapNotice,trapProfile} from "../src";
import type {Character} from "@dnd/shared";

const fighter={...createCharacterDraft({name:"Ash",ancestry:"Human",className:"fighter",level:3}),
  id:"hero",playerId:"seat",campaignId:"camp",createdAt:new Date(0).toISOString()} as Character;

test("more heroes or levels never reduce the number of traps or their severity",()=>{
  for(let hours=1;hours<=4;hours++){
    const profile=(n:number,level:number)=>trapProfile(Array.from({length:n},()=>({level})),hours);
    for(let n=2;n<=8;n++) for(let level=2;level<=5;level++){
      const value=profile(n,level);
      for(const other of [profile(n+1,level),profile(n,level+1)]){
        expect(other.count).toBeGreaterThanOrEqual(value.count);
        expect(other.pressure).toBeGreaterThanOrEqual(value.pressure);
      }
    }
    expect(profile(8,5).count).toBe(hours+1);
    expect(profile(2,2).count).toBe(Math.ceil(hours/2));
  }
});

test("trap saves, passive notice and nonlethal damage use the hero and difficulty",()=>{
  const fail=()=>0;
  const weak=explorationTrap(fighter,"standard","impact",0,fail);
  const strong=explorationTrap(fighter,"standard","impact",4,fail);
  expect(strong.save.dc).toBeGreaterThan(weak.save.dc);
  expect(strong.damage!.sides).toBeGreaterThan(weak.damage!.sides);
  expect(explorationTrap(fighter,"story","impact",4,fail).amount).toBe(0);
  expect(explorationTrap({...fighter,hp:1},"challenging","impact",4,fail).amount).toBe(0);
  expect(explorationTrap(fighter,"challenging","alarm",4,fail).minutes).toBeGreaterThan(0);
  expect(explorationTrap(fighter,"standard","powder",2,()=>.99).minutes).toBe(0);
  expect(explorationTrap({...fighter,className:"barbarian"},"standard","tangle",2,fail).save.mode).toBe("advantage");
  expect(passiveTrapNotice({...fighter,abilities:{...fighter.abilities,wis:20},skills:["perception"]},"standard",3)).toBe(true);
});
