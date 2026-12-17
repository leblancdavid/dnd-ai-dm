import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CampaignPlaySchema, type Campaign, type CampaignPlay, type Player, type ChatMessage } from "@dnd/shared";

// Exercise the production store in two short-lived processes. The simulator's
// process must never open the host's database, even on a failed restore.
export function restartStory(campaign:Campaign,play:CampaignPlay,players:Player[],history:ChatMessage[]) {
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
    run(`db.insertCampaign(data.campaign,null);
      for(const p of data.players) db.insertPlayer({...p,characterId:null},p.id,p.id);
      db.saveCampaignPlay(data.campaign.id,data.play);
      for(const message of data.history) db.insertMessage(message);`,{campaign,play,players,history});
    const saved=JSON.parse(run(`
      for(const id of data.seats) {
        const seat=db.getPlayerByToken(id);
        if(seat?.id!==id || seat.campaignId!==data.id) throw Error("Lost seat after restart");
        const page=db.getStoryPage(data.id,seat,data.count+1);
        if(page.messages.some(m=>m.privateTo && !m.privateTo.includes(id))) throw Error("Wrong audience after reconnect");
      }
      console.log(JSON.stringify({play:db.getCampaignPlay(data.id),history:db.getMessages(data.id)}));`,
      {id:campaign.id,seats:players.map(p=>p.id),count:history.length}));
    if (saved.history.length!==history.length || history.some((m,i)=>m.id!==saved.history[i].id ||
        m.content!==saved.history[i].content || JSON.stringify(m.privateTo)!==JSON.stringify(saved.history[i].privateTo)))
      throw new Error("History or audience drift after restart");
    return CampaignPlaySchema.parse(saved.play);
  } finally {
    rmSync(directory,{recursive:true,force:true});
  }
}
