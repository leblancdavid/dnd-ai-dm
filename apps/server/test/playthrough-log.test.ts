import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {playthroughMetrics} from "../src/playthrough-metrics";

test("diagnostics separate campaigns, unfinished turns and retries without echoing payloads",async()=>{
  const event=(event:string,extra={})=>JSON.stringify({event,id:"a".repeat(16),campaign:"b".repeat(16),secret:"hidden",...extra});
  const report=await playthroughMetrics([event("start"),event("request"),event("rejection"),event("request"),
    event("rejection"),event("validated",{run:3,elapsedMs:12}),event("finish",{elapsedMs:400}),
    event("start",{campaign:"c".repeat(16),version:1}),event("validated",{campaign:"c".repeat(16),elapsedMs:0}),
    event("timeout",{id:"d".repeat(16)}),"{"]);
  assert.equal(report.malformed,1);
  assert.equal(report.total.turns,2);
  assert.equal(report.total.unfinished,1);
  assert.equal(report.total.rejectedTurns,1);
  assert.equal(report.total.requests,2);
  assert.equal(report.total.localValidation.medianMs,0);
  assert.equal(report.total.providerValidation.p95Ms,12);
  assert.equal(report.total.includingPlayback.medianMs,400);
  assert.equal(report.total.playbackTimeouts,0);
  assert.deepEqual(report.groups.map(g=>g.version),[null,1]);
  assert.doesNotMatch(JSON.stringify(report),/hidden/);
});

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
