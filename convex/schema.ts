import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
export const category = v.union(v.literal("Power tools"),v.literal("Garden"),v.literal("Kitchen"),v.literal("Camping"),v.literal("Other"));
export const condition = v.union(v.literal("Like new"),v.literal("Good"),v.literal("Fair"));
export const status = v.union(v.literal("pending"),v.literal("approved"),v.literal("declined"),v.literal("returned"),v.literal("cancelled"));
export default defineSchema({
  users: defineTable({ identity: v.string(), displayName:v.string(), role:v.union(v.literal("user"),v.literal("admin")), trusted:v.boolean() }).index("by_identity",["identity"]),
  tools: defineTable({ ownerId:v.id("users"), name:v.string(), category, condition, description:v.string(), removed:v.boolean() }).index("by_owner",["ownerId"]).index("by_removed",["removed"]),
  loans: defineTable({ toolId:v.id("tools"), toolName:v.string(), lenderId:v.id("users"), borrowerId:v.id("users"), start:v.string(), end:v.string(), status, version:v.number() }).index("by_tool",["toolId"]).index("by_lender",["lenderId"]).index("by_borrower",["borrowerId"]).index("by_status_end",["status","end"]),
  outbox: defineTable({ loanId:v.id("loans"), recipientId:v.id("users"), eventKey:v.string(), status, state:v.union(v.literal("pending"),v.literal("sending"),v.literal("sent"),v.literal("failed")), attempts:v.number(), nextAt:v.number(), lastError:v.optional(v.string()) }).index("by_state_next",["state","nextAt"]).index("by_key",["eventKey"]),
  activity: defineTable({ loanId:v.id("loans"), key:v.string(), recipientId:v.id("users"), kind:v.union(v.literal("request"),v.literal("reminder")), at:v.number(), status:v.string() }).index("by_key",["key"]).index("by_loan",["loanId"]),
});
