import { ConvexError } from "convex/values";
import { query,mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { user } from "./lib/auth";
import { today,validateRange,overlaps,canTransition } from "./lib/rules";
import { status } from "./schema";
async function enqueue(ctx:MutationCtx,l:Doc<"loans">,recipientId:Doc<"users">["_id"]) {
  await ctx.db.insert("outbox",{loanId:l._id,recipientId,eventKey:"request:"+l._id+":"+l.version,status:l.status,state:"pending",attempts:0,nextAt:Date.now()});
}
export const request=mutation({args:{toolId:v.id("tools"),start:v.string(),end:v.string()},handler:async(ctx,a)=>{
  const me=await user(ctx); validateRange(a.start,a.end,today());
  const t=await ctx.db.get(a.toolId);
  if(!t||t.removed||t.ownerId===me._id) throw new ConvexError("Choose another neighbor's active tool");
  const others=await ctx.db.query("loans").withIndex("by_tool",q=>q.eq("toolId",t._id)).collect();
  if(others.some(l=>l.status==="approved"&&(l.end<today()||overlaps(l.start,l.end,a.start,a.end)))) throw new ConvexError("Tool unavailable for these dates");
  if(others.some(l=>l.borrowerId===me._id&&l.status==="pending"&&overlaps(l.start,l.end,a.start,a.end))) throw new ConvexError("You already have an overlapping request");
  const id=await ctx.db.insert("loans",{...a,toolName:t.name,lenderId:t.ownerId,borrowerId:me._id,status:"pending",version:1});
  await enqueue(ctx,(await ctx.db.get(id))!,t.ownerId); return id;
}});
export const change=mutation({args:{id:v.id("loans"),next:status},handler:async(ctx,a)=>{
  const me=await user(ctx); const l=await ctx.db.get(a.id);
  if(!l||!canTransition(l.status,a.next,l.lenderId===me._id,l.borrowerId===me._id)) throw new ConvexError("Request action denied");
  if(a.next==="approved"){
    const t=await ctx.db.get(l.toolId); if(!t||t.removed||l.start<today()) throw new ConvexError("Request is no longer available");
    const others=await ctx.db.query("loans").withIndex("by_tool",q=>q.eq("toolId",l.toolId)).collect();
    if(others.some(o=>o._id!==l._id&&o.status==="approved"&&(o.end<today()||overlaps(o.start,o.end,l.start,l.end)))) throw new ConvexError("Another loan conflicts with these dates");
  }
  const updated={...l,status:a.next,version:l.version+1};
  await ctx.db.patch(a.id,{status:a.next,version:updated.version});
  await enqueue(ctx,updated,me._id===l.lenderId?l.borrowerId:l.lenderId);
}});
export const list=query({args:{},handler:async ctx=>{
  const me=await user(ctx);
  const records=me.role==="admin"?await ctx.db.query("loans").order("desc").collect():[
    ...await ctx.db.query("loans").withIndex("by_lender",q=>q.eq("lenderId",me._id)).order("desc").collect(),
    ...await ctx.db.query("loans").withIndex("by_borrower",q=>q.eq("borrowerId",me._id)).order("desc").collect()
  ];
  return Promise.all(records.map(async l=>({
    id:l._id,toolName:l.toolName,start:l.start,end:l.end,status:l.status,lender:l.lenderId===me._id,borrower:l.borrowerId===me._id,
    overdue:l.status==="approved"&&l.end<today(),
    activity:(await ctx.db.query("activity").withIndex("by_loan",q=>q.eq("loanId",l._id)).order("desc").take(3)).map(a=>({kind:a.kind,status:a.status,at:a.at}))
  })));
}});
