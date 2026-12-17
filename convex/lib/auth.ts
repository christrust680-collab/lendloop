import { ConvexError } from "convex/values";
import type { QueryCtx,MutationCtx } from "../_generated/server";
export async function identity(ctx:QueryCtx|MutationCtx) {
  const i=await ctx.auth.getUserIdentity(); if(!i) throw new ConvexError("Sign in required"); return i;
}
export async function findUser(ctx:QueryCtx|MutationCtx) {
  const i=await identity(ctx);
  return ctx.db.query("users").withIndex("by_identity",q=>q.eq("identity",i.tokenIdentifier)).unique();
}
export async function user(ctx:QueryCtx|MutationCtx) {
  const u=await findUser(ctx); if(!u) throw new ConvexError("Complete your account setup first"); return u;
}
export async function admin(ctx:QueryCtx|MutationCtx) {
  const u=await user(ctx); if(u.role!=="admin") throw new ConvexError("Admin access required"); return u;
}
