import {test} from "node:test";
import assert from "node:assert/strict";
import {validateRange,validDate,overlaps,canTransition,clean,reminderKey} from "../convex/lib/rules.ts";
import {sign,verify} from "../convex/lib/signing.ts";
import {readFileSync} from "node:fs";
import {createHmac} from "node:crypto";
const secret="test-secret-longer-than-thirty-two-characters";
test("calendar validity and inclusive date ranges",()=>{
  assert.equal(validDate("2028-02-29"),true);assert.equal(validDate("2026-02-29"),false);
  assert.throws(()=>validateRange("2026-12-01","2026-12-03","2026-12-02"));
  assert.throws(()=>validateRange("2026-12-02","2026-12-01","2026-12-02"));
  assert.throws(()=>validateRange("2026-12-02","2027-12-01","2026-12-02"));
  validateRange("2026-12-02","2026-12-02","2026-12-02");
  assert.equal(overlaps("2026-12-01","2026-12-03","2026-12-03","2026-12-05"),true);
  assert.equal(overlaps("2026-12-01","2026-12-02","2026-12-03","2026-12-05"),false);
});
test("only involved parties may transition valid states",()=>{
  assert.equal(canTransition("pending","approved",true,false),true);
  assert.equal(canTransition("pending","approved",false,true),false);
  assert.equal(canTransition("pending","declined",false,false),false);
  assert.equal(canTransition("pending","cancelled",false,true),true);
  assert.equal(canTransition("approved","returned",true,false),true);
  assert.equal(canTransition("approved","returned",false,true),false);
  assert.equal(canTransition("returned","approved",true,false),false);
});
test("input lengths and stable reminder identifiers",()=>{
  assert.equal(clean(" drill ",80),"drill");assert.throws(()=>clean("   ",80));
  assert.throws(()=>clean("x".repeat(81),80));assert.equal(reminderKey("L1","2026-12-16"),"reminder:L1:2026-12-16");
});
test("HMAC compatible with Node crypto and detects tampering",async()=>{
  const now=Date.now(), body={op:"record",eventKey:"unique"};
  const e=await sign(secret,body,now);
  assert.equal(e.signature,createHmac("sha256",secret).update(now+"."+e.payload).digest("hex"));
  assert.deepEqual(await verify(secret,e,now),body);
  await assert.rejects(()=>verify(secret,{...e,payload:'{"op":"other"}'},now));
  await assert.rejects(()=>verify(secret,e,now+300001));
  await assert.rejects(()=>verify(secret,e,now-300001));
  await assert.rejects(()=>verify(secret+"wrong",e,now));
  await assert.rejects(()=>verify(secret,{...e,signature:"12"},now));
});
test("workflow exports have valid connections and contain no literal secrets",()=>{
  for(const file of ["01-request-notification","02-overdue-reminders","03-error-handler"]){
    const w=JSON.parse(readFileSync(new URL("../n8n/"+file+".json",import.meta.url),"utf8"));
    const names=new Set(w.nodes.map((n:{name:string})=>n.name));
    for(const [source,edges] of Object.entries(w.connections as Record<string,{main:{node:string}[][]}>)){
      assert.ok(names.has(source));for(const group of edges.main)for(const target of group)assert.ok(names.has(target.node));
    }
    assert.equal(w.active,false);assert.equal(w.nodes.some((n:{credentials?:unknown})=>n.credentials),false);
  }
});
test("exported n8n code nodes verify and sign interoperable payloads",async()=>{
  const {createRequire}=await import("node:module");
  const require=createRequire(import.meta.url);
  const requestFlow=JSON.parse(readFileSync(new URL("../n8n/01-request-notification.json",import.meta.url),"utf8"));
  const overdueFlow=JSON.parse(readFileSync(new URL("../n8n/02-overdue-reminders.json",import.meta.url),"utf8"));
  const env={CONVEX_TO_N8N_SECRET:secret,N8N_TO_CONVEX_SECRET:secret+"-out"};
  const evaluate=(flow:any,name:string,input:unknown)=>{
    const js=flow.nodes.find((n:any)=>n.name===name).parameters.jsCode;
    return new Function("require","$env","$input","Buffer",js)(require,env,{first:()=>({json:input})},Buffer);
  };
  const event={op:"request",eventKey:"request:loan1:1",loanId:"loan1",recipientId:"person1",status:"pending"};
  const body=await sign(secret,event);
  const [res]=evaluate(requestFlow,"Verify event and sign mock notification",{body});
  assert.deepEqual(await verify(env.N8N_TO_CONVEX_SECRET,res.json.envelope),{op:"record",kind:"request",eventKey:event.eventKey,loanId:"loan1",recipientId:"person1"});
  assert.throws(()=>evaluate(requestFlow,"Verify event and sign mock notification",{body:{...body,payload:"{}"}}));
  const day="2026-12-16";
  const page={day,cursor:"opaque",items:[{loanId:"loan1",recipientId:"person1",eventKey:"reminder:loan1:"+day}]};
  const [reminder]=evaluate(overdueFlow,"Build reminder writebacks",page);
  assert.deepEqual(await verify(env.N8N_TO_CONVEX_SECRET,reminder.json.envelope),{op:"record",kind:"reminder",day,...page.items[0]});
  assert.deepEqual(evaluate(overdueFlow,"Continue if more pages",page),[{json:{cursor:"opaque",day}}]);
  assert.deepEqual(evaluate(overdueFlow,"Continue if more pages",{day,cursor:null}),[]);
});
