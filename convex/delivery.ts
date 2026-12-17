"use node";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { sign } from "./lib/signing";
export const dispatch=internalAction({args:{},handler:async ctx=>{
  const items=await ctx.runMutation(internal.automation.claim,{});
  await Promise.all(items.map(async e=>{
    let ok=false;
    try {
      const url=process.env.N8N_REQUEST_WEBHOOK_URL;
      const secret=process.env.CONVEX_TO_N8N_SECRET;
      if(!url||!secret||!url.startsWith("https://"))throw new Error("Configure HTTPS automation endpoint");
      const envelope=await sign(secret,{op:"request",eventKey:e.eventKey,loanId:e.loanId,recipientId:e.recipientId,status:e.status});
      const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(envelope),redirect:"error",signal:AbortSignal.timeout(20000)});
      ok=res.ok; if(!ok)console.error("Request workflow returned HTTP",res.status);
    } catch { console.error("Request automation delivery failed"); }
    await ctx.runMutation(internal.automation.finish,{id:e._id,attempt:e.attempts,ok});
  }));
}});
