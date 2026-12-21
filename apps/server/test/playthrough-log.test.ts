import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

test("playthrough timings append across reopening without raw provider or player data",async t=>{
  const dir=mkdtempSync(path.join(tmpdir(),"play-log-"));
  process.env.PLAYTHROUGH_LOG_DIR=dir;
  const {logPlay,measureGeneration,closePlayLog}=await import("../src/playthrough-log");
  t.after(async()=>{await closePlayLog();rmSync(dir,{recursive:true,force:true});});
  const args={onEvent:()=>{},history:[],tools:{},context:{} as Parameters<typeof measureGeneration>[4]["context"]};
  await measureGeneration("private-campaign","private-message","repair",async hooks=>{
    hooks.onRequest?.();
    hooks.onEvent({type:"text",value:"private dialogue"});
    hooks.onToolRejection?.("ask_player","Missing witness for private outcome");
    hooks.onUsage?.(15,8);
    return {text:"private result",toolEvents:[]};
  },args);
  await closePlayLog();
  logPlay("private-campaign","private-message","playback",{gapMs:43.1,waitMs:25});
  await closePlayLog();
  const lines=readdirSync(dir).sort().flatMap(f=>readFileSync(path.join(dir,f),"utf8").trim().split("\n"));
  assert.doesNotMatch(lines.join("\n"),/private|dialogue|Missing witness/);
  const entries=lines.map(line=>JSON.parse(line));
  assert.equal(new Set(entries.map(e=>e.id)).size,1);
  assert.deepEqual(entries.map(e=>e.event),["request","first-text","rejection","usage","generation","playback"]);
  assert.ok(entries[2].knowledge && entries[2].evidence);
  assert.ok(entries[3].requestMs>=0);
  assert.equal(entries[4].requests,1);
  assert.equal(entries[4].rejections,1);
  assert.equal(entries[5].gapMs,43);
});
