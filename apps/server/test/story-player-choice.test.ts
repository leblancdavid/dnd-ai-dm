import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { decisionOrder, partyTravelCommand, playerMenu, requestPlayerChoice, requestSimulationDraft } from "../src/story-player-choice";

test("simultaneous choices reach every seat before repeating the first pair",()=>{
  const seats=Array.from({length:8},(_,i)=>i),counts=seats.map(()=>0);
  for(let i=0;i<4;i++) {
    const [first,second]=decisionOrder(seats,counts);
    counts[first]++;
    counts[second]++;
  }
  assert.deepEqual(counts,seats.map(()=>1));
  assert.deepEqual(decisionOrder([3],[0,0,0,7]),[3]);
});

test("custom players never inherit hidden menu checks, and suggestion trials reject invented options",()=>{
  const offer="Study the wall";
  const custom=playerMenu("custom",[offer]);
  assert.deepEqual(custom.choices,[]);
  assert.equal(custom.source(offer),"custom");
  assert.equal(playerMenu("mixed",[offer]).source(offer),"suggestion");
  const restricted=playerMenu("suggestions",[offer]);
  assert.equal(restricted.valid({kind:"act",action:"Tear down the wall"}),false);
  assert.equal(restricted.valid({kind:"act",action:offer}),true);
  assert.equal(restricted.valid({kind:"travel",action:"Travel to the port"}),true);
  assert.equal(playerMenu("suggestions",[]).source(offer),"no-options");
});

test("an oversized warning receives one correction before any narration is published",async()=>{
  const calls:string[]=[];
  const result=await requestSimulationDraft(async system=>{
    calls.push(system);
    return z.string().max(800).parse(calls.length===1 ? "x".repeat(801) : "Two guards bar the way.");
  },"Introduce the patrol.",AbortSignal.timeout(1000),"confrontation","Shorten the warning.");
  assert.equal(result,"Two guards bar the way.");
  assert.deepEqual(calls,["Introduce the patrol.","Introduce the patrol.\nShorten the warning."]);
});

test("party travel requires an explicit exit choice without unadjudicated companions or conditions",()=>{
  assert.ok(partyTravelCommand("Travel to East Gate.","East Gate"));
  for (const action of ["Travel to East Gate with the freed prisoner.","Guide the horse to East Gate.",
    "Travel to East Gate if the bridge holds.","Travel to West Gate.","Travel to East Gate and open it."])
    assert.equal(partyTravelCommand(action,"East Gate"),false);
  assert.equal(partyTravelCommand("Travel to East Gate","East Gate","Carry Ben to "),false);
  assert.ok(partyTravelCommand("Carry Ben to East Gate","East Gate","Carry Ben to "));
});

test("an interrupted simulated choice retries once with the original instructions and deadline",async()=>{
  const error=new Error("OpenAI could not complete the ChatGPT request.");
  const signal=new AbortController().signal;
  const calls:string[]=[];
  const choice=await requestPlayerChoice(async system=>{
    calls.push(system);
    if (calls.length===1) throw error;
    return "wait";
  },"Ada",signal);
  assert.equal(choice,"wait");
  assert.deepEqual(calls,["Ada","Ada"]);
  for (const [failure,deadline,expected] of [
    [error,signal,2],[new SyntaxError(),signal,2],[error,AbortSignal.abort(),1],
    [new Error(`${error.message} (HTTP 429)`),signal,1],[new Error("Sign in again"),signal,1],
  ] as const) {
    let count=0;
    await assert.rejects(requestPlayerChoice(async()=>{count++;throw failure;},"Ada",deadline),failure);
    assert.equal(count,expected);
  }
});
