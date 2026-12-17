import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { verify } from "./lib/signing";
import type { Id } from "./_generated/dataModel";
const http=httpRouter();
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
async function signed(req:Request):Promise<Record<string,unknown>>{
  const secret=process.env.N8N_TO_CONVEX_SECRET;
  if(!secret)throw new Error("Missing secret");
  const raw=await req.text(); if(raw.length>120000)throw new Error("Oversize request");
  const body=await verify(secret,JSON.parse(raw));
  if(!body||typeof body!=="object"||Array.isArray(body))throw new Error("Invalid payload");
  return body as Record<string,unknown>;
}
http.route({path:"/automation/overdue",method:"POST",handler:httpAction(async(ctx,req)=>{
  let b; try{b=await signed(req);}catch{return json({error:"Unauthorized"},401);}
  if(b.op!=="overdue"||typeof b.day!=="string"||(b.cursor!==null&&typeof b.cursor!=="string"))return json({error:"Invalid payload"},400);
  try{return json(await ctx.runQuery(internal.automation.overdue,{day:b.day,cursor:b.cursor}));}
  catch{console.error("Overdue fetch failed");return json({error:"Overdue fetch failed"},500);}
})});
http.route({path:"/automation/record",method:"POST",handler:httpAction(async(ctx,req)=>{
  let b; try{b=await signed(req);}catch{return json({error:"Unauthorized"},401);}
  if(b.op!=="record"||(b.kind!=="request"&&b.kind!=="reminder")||typeof b.eventKey!=="string"||typeof b.loanId!=="string"||typeof b.recipientId!=="string"||(b.day!==undefined&&typeof b.day!=="string"))return json({error:"Invalid payload"},400);
  try{return json(await ctx.runMutation(internal.automation.record,{kind:b.kind,eventKey:b.eventKey,loanId:b.loanId as Id<"loans">,recipientId:b.recipientId as Id<"users">,day:b.day as string|undefined}));}
  catch{console.error("Automation record failed");return json({error:"Record failed"},500);}
})});
export default http;
