import { internalMutation,internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { today,reminderKey,validDate } from "./lib/rules";
const MAX_ATTEMPTS=6;
export const claim=internalMutation({args:{},handler:async ctx=>{
  const now=Date.now();
  const pending=await ctx.db.query("outbox").withIndex("by_state_next",q=>q.eq("state","pending").lte("nextAt",now)).take(10);
  const expired=await ctx.db.query("outbox").withIndex("by_state_next",q=>q.eq("state","sending").lte("nextAt",now)).take(10);
  const items=[];
  for(const e of [...pending,...expired]){
    if(e.attempts>=MAX_ATTEMPTS){await ctx.db.patch(e._id,{state:"failed",lastError:"Delivery attempts exhausted"});continue;}
    const attempts=e.attempts+1;
    await ctx.db.patch(e._id,{state:"sending",attempts,nextAt:now+180000});
    items.push({...e,attempts});
  }
  return items;
}});
export const finish=internalMutation({args:{id:v.id("outbox"),attempt:v.number(),ok:v.boolean()},handler:async(ctx,a)=>{
  const e=await ctx.db.get(a.id);
  if(!e||e.state!=="sending"||e.attempts!==a.attempt)return;
  // A successful HTTP response is not enough; the durable receipt must exist.
  const receipt=await ctx.db.query("activity").withIndex("by_key",q=>q.eq("key",e.eventKey)).unique();
  if(a.ok&&receipt) await ctx.db.patch(e._id,{state:"sent",lastError:undefined});
  else await ctx.db.patch(e._id,{state:e.attempts>=MAX_ATTEMPTS?"failed":"pending",nextAt:Date.now()+Math.min(3600000,30000*2**e.attempts),lastError:"Delivery or receipt failed"});
}});
export const requeue=internalMutation({args:{id:v.id("outbox")},handler:async(ctx,{id})=>{
  const e=await ctx.db.get(id); if(!e||e.state!=="failed")throw new Error("Only failed events can be requeued");
  await ctx.db.patch(id,{state:"pending",attempts:0,nextAt:Date.now(),lastError:undefined});
}});
export const overdue=internalQuery({args:{cursor:v.union(v.string(),v.null()),day:v.string()},handler:async(ctx,{cursor,day})=>{
  if(day!==today()) throw new Error("Only today's overdue loans may be requested");
  const p=await ctx.db.query("loans").withIndex("by_status_end",q=>q.eq("status","approved").lt("end",day)).paginate({cursor,numItems:100});
  return {day,items:p.page.map(l=>({loanId:l._id,recipientId:l.borrowerId,eventKey:reminderKey(l._id,day)})),cursor:p.isDone?null:p.continueCursor};
}});
export const record=internalMutation({args:{kind:v.union(v.literal("request"),v.literal("reminder")),eventKey:v.string(),loanId:v.id("loans"),recipientId:v.id("users"),day:v.optional(v.string())},handler:async(ctx,a)=>{
  const previous=await ctx.db.query("activity").withIndex("by_key",q=>q.eq("key",a.eventKey)).unique();
  if(previous){
    if(previous.loanId!==a.loanId||previous.recipientId!==a.recipientId||previous.kind!==a.kind)throw new Error("Event key mismatch");
    return {result:"duplicate"};
  }
  const l=await ctx.db.get(a.loanId);
  if(!l)throw new Error("Loan not found");
  let status:string;
  if(a.kind==="request"){
    const e=await ctx.db.query("outbox").withIndex("by_key",q=>q.eq("eventKey",a.eventKey)).unique();
    if(!e||e.loanId!==a.loanId||e.recipientId!==a.recipientId)throw new Error("Unknown request event");
    status=e.status;
  }else{
    if(!a.day||!validDate(a.day)||a.day!==today()||a.eventKey!==reminderKey(a.loanId,a.day)||l.borrowerId!==a.recipientId)throw new Error("Invalid reminder");
    if(l.status!=="approved"||l.end>=a.day)return {result:"skipped"};
    status="overdue";
  }
  // The notification IS this durable mock record (no external provider side-effect).
  await ctx.db.insert("activity",{loanId:a.loanId,recipientId:a.recipientId,kind:a.kind,key:a.eventKey,at:Date.now(),status});
  return {result:"recorded"};
}});
