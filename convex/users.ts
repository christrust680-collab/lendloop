import { ConvexError } from "convex/values";
import { mutation,query,internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { identity,findUser,admin } from "./lib/auth";
export const ensure=mutation({args:{},handler:async ctx=>{
  const i=await identity(ctx); const existing=await findUser(ctx);
  if(existing) return existing._id;
  return ctx.db.insert("users",{identity:i.tokenIdentifier,displayName:(i.name||"Neighbor").slice(0,80),role:"user",trusted:false});
}});
export const me=query({args:{},handler:async ctx=>{
  const u=await findUser(ctx);
  return u?{id:u._id,displayName:u.displayName,role:u.role,trusted:u.trusted}:null;
}});
export const directory=query({args:{},handler:async ctx=>{
  await admin(ctx);
  return (await ctx.db.query("users").collect()).map(u=>({id:u._id,displayName:u.displayName,trusted:u.trusted,role:u.role}));
}});
export const setTrusted=mutation({args:{id:v.id("users"),trusted:v.boolean()},handler:async(ctx,a)=>{
  await admin(ctx); await ctx.db.patch(a.id,{trusted:a.trusted});
}});
/** Deployment operator only: run via Convex dashboard/CLI, never public. */
export const promote=internalMutation({args:{identity:v.string()},handler:async(ctx,a)=>{
  const u=await ctx.db.query("users").withIndex("by_identity",q=>q.eq("identity",a.identity)).unique();
  if(!u) throw new ConvexError("User not found");
  await ctx.db.patch(u._id,{role:"admin"});
}});
