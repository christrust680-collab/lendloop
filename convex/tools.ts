import { ConvexError } from "convex/values";
import { query,mutation } from "./_generated/server";
import { category,condition } from "./schema";
import { v } from "convex/values";
import { user } from "./lib/auth";
import { clean,today,overlaps } from "./lib/rules";
import type { QueryCtx,MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
async function available(ctx:QueryCtx, id:Id<"tools">) {
  const day=today();
  const loans=await ctx.db.query("loans").withIndex("by_tool",q=>q.eq("toolId",id)).collect();
  return !loans.some(l=>l.status==="approved" && overlaps(l.start,l.end,day,day) || l.status==="approved"&&l.end<day);
}
const fields={name:v.string(),category,condition,description:v.string()};
const normalized=(a:{name:string;description:string})=>({name:clean(a.name,80),description:clean(a.description,500)});
export const publicList=query({args:{},handler:async ctx=>{
  const rows=await ctx.db.query("tools").withIndex("by_removed",q=>q.eq("removed",false)).collect();
  const checked=await Promise.all(rows.map(async t=>await available(ctx,t._id)?{name:t.name,category:t.category}:null));
  return checked.filter(x=>x!==null);
}});
export const list=query({args:{},handler:async ctx=>{
  const me=await user(ctx);
  const rows=await ctx.db.query("tools").withIndex("by_removed",q=>q.eq("removed",false)).collect();
  return Promise.all(rows.map(async t=>{
    const owner=await ctx.db.get(t.ownerId);
    return {id:t._id,name:t.name,category:t.category,condition:t.condition,description:t.description,mine:t.ownerId===me._id,owner:owner?.displayName||"Neighbor",trusted:owner?.trusted||false,available:await available(ctx,t._id)};
  }));
}});
export const create=mutation({args:fields,handler:async(ctx,a)=>{
  const me=await user(ctx); return ctx.db.insert("tools",{...a,...normalized(a),ownerId:me._id,removed:false});
}});
export const edit=mutation({args:{id:v.id("tools"),...fields},handler:async(ctx,{id,...a})=>{
  const me=await user(ctx); const t=await ctx.db.get(id);
  if(!t||t.removed||t.ownerId!==me._id) throw new ConvexError("Listing access denied");
  await ctx.db.patch(id,{...a,...normalized(a)});
}});
export const remove=mutation({args:{id:v.id("tools")},handler:async(ctx,{id})=>{
  const me=await user(ctx); const t=await ctx.db.get(id);
  if(!t||t.removed||(t.ownerId!==me._id&&me.role!=="admin")) throw new ConvexError("Listing access denied");
  const loans=await ctx.db.query("loans").withIndex("by_tool",q=>q.eq("toolId",id)).collect();
  if(me.role!=="admin"&&loans.some(l=>l.status==="approved"||l.status==="pending")) throw new ConvexError("Resolve open requests and loans before removing the listing.");
  await ctx.db.patch(id,{removed:true});
}});
