import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { CampaignPlaySchema, type Campaign, type CampaignPlay, type Player, type Character, type ChatMessage } from "@dnd/shared";

export const journalHash=(data:unknown)=>createHash("sha256").update(JSON.stringify(data)).digest("hex");

// Exercise the production store in two short-lived processes. The simulator's
// process must never open the host's database, even on a failed restore.
export function restartStory(campaign:Campaign,play:CampaignPlay,players:Player[],history:ChatMessage[],party:Character[]) {
  const directory=mkdtempSync(join(tmpdir(),"lorekeeper-replay-"));
  const run=(script:string,input:object)=>{
    const result=spawnSync(process.execPath,["--import","tsx","--input-type=module","-e",
      `import * as db from "./src/db.ts"; import {readFileSync} from "node:fs";
       const data=JSON.parse(readFileSync(0,"utf8")); ${script}`],{
      cwd:fileURLToPath(new URL("../",import.meta.url)),input:JSON.stringify(input),encoding:"utf8",
      maxBuffer:16*1024*1024,timeout:30000,
      env:{...process.env,DB_PATH:join(directory,"replay.db"),DM_MODE:"mock",LOG_LEVEL:"silent"},
    });
    if (result.error || result.status!==0) throw result.error ?? new Error(result.stderr);
    return result.stdout;
  };
  try {
    const tokens=players.map(()=>randomUUID());
    const snapshot=CampaignPlaySchema.parse(play);
    run(`db.insertCampaign(data.campaign,null);
      for(const [i,p] of data.players.entries()) db.insertPlayer({...p,characterId:null},data.tokens[i],p.id);
      for(const h of data.party) {db.insertCharacter(h); db.setPlayerCharacter(h.playerId,h.id);}
      db.saveCampaignPlay(data.campaign.id,data.play);
      for(const message of data.history) db.insertMessage(message);`,{campaign,play:snapshot,players,history,party,tokens});
    const saved=JSON.parse(run(`
      const pages=[];
      for(const [i,id] of data.seats.entries()) {
        const seat=db.getPlayerByToken(data.tokens[i]);
        if(seat?.id!==id || seat.campaignId!==data.id) throw Error("Lost seat after restart");
        const hero=db.getCharacterById(seat.characterId);
        if(hero?.playerId!==id || hero.id!==data.heroes[i].id || hero.hp!==data.heroes[i].hp ||
           hero.life?.status!==data.heroes[i].life?.status || hero.life?.successes!==data.heroes[i].life?.successes ||
           hero.life?.failures!==data.heroes[i].life?.failures ||
           JSON.stringify(hero.slotsUsed)!==JSON.stringify(data.heroes[i].slotsUsed)) throw Error("Lost hero after restart");
        const page=db.getStoryPage(data.id,seat,data.count+1);
        if(page.messages.some(m=>m.privateTo && !m.privateTo.includes(id))) throw Error("Wrong audience after reconnect");
        pages.push(page.messages.map(m=>m.id));
      }
      console.log(JSON.stringify({play:db.getCampaignPlay(data.id),history:db.getMessages(data.id),pages}));`,
      {id:campaign.id,seats:players.map(p=>p.id),count:history.length,heroes:party,tokens}));
    if (saved.history.length!==history.length || history.some((m,i)=>m.id!==saved.history[i].id ||
        m.content!==saved.history[i].content || JSON.stringify(m.privateTo)!==JSON.stringify(saved.history[i].privateTo)))
      throw new Error("History or audience drift after restart");
    const restored=CampaignPlaySchema.parse(saved.play);
    if(journalHash(restored)!==journalHash(snapshot)) throw Error("Story state drift after restart");
    const spoken=(m:ChatMessage)=>!m.combatTurn && !m.content.includes(" proposes: ");
    const receipts=players.map(({id},i)=>{
      const visible=history.filter(m=>!m.privateTo || m.privateTo.includes(id));
      if(journalHash(visible.map(m=>m.id))!==journalHash(saved.pages[i])) throw Error("Missing seat history");
      return {seat:id,digest:journalHash(visible.filter(spoken).map(m=>m.content.trim()))};
    });
    return {play:restored,receipts,messages:history.filter(spoken).length};
  } finally {
    rmSync(directory,{recursive:true,force:true});
  }
}
