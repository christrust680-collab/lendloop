"""Generate deterministic, importable n8n workflow exports. No credentials included."""
import json, uuid, pathlib
root=pathlib.Path(__file__).parent
error_id="LendLoopError001"
def node(name,typ,version,position,params,**extra):
    return dict(id=str(uuid.uuid5(uuid.NAMESPACE_URL,"lendloop/"+name)),name=name,type="n8n-nodes-base."+typ,typeVersion=version,position=position,parameters=params,**extra)
def code(name,pos,js):
    return node(name,"code",2,pos,{"jsCode":js})
def http(name,pos,path):
    return node(name,"httpRequest",4.2,pos,{"method":"POST","url":"={{ $env.CONVEX_SITE_URL + '"+path+"' }}","sendBody":True,"specifyBody":"json","jsonBody":"={{ JSON.stringify($json.envelope) }}","options":{"timeout":15000,"redirect":{"redirect":{"followRedirects":False}}}},retryOnFail=True,maxTries=3,waitBetweenTries=1500)
def link(*names):
    return [{"node":n,"type":"main","index":0} for n in names]
def save(filename,name,id,nodes,edges,error=True):
    settings={"executionOrder":"v1","timezone":"UTC","saveDataErrorExecution":"all","saveDataSuccessExecution":"none","saveManualExecutions":True}
    if error: settings["errorWorkflow"]=error_id
    data=dict(name=name,id=id,active=False,nodes=nodes,connections={k:{"main":[link(*v)]} for k,v in edges.items()},settings=settings,pinData={})
    (root/filename).write_text(json.dumps(data,indent=2)+"\n")
sign="""const crypto = require('crypto');
function sign(data) {
  const secret = $env.N8N_TO_CONVEX_SECRET;
  if (!secret || secret.length < 32) throw new Error('Missing signing secret');
  const timestamp = Date.now();
  const payload = JSON.stringify(data);
  const signature = crypto.createHmac('sha256',secret).update(timestamp+'.'+payload).digest('hex');
  return {timestamp,payload,signature};
}
"""
verify="""const e = $input.first().json.body;
const secret = $env.CONVEX_TO_N8N_SECRET;
if(!secret || secret.length < 32) throw new Error('Missing verification secret');
if(!e || !Number.isSafeInteger(e.timestamp) || Math.abs(Date.now()-e.timestamp)>300000 || typeof e.payload!=='string' || e.payload.length>100000 || typeof e.signature!=='string' || !/^[a-f0-9]{64}$/.test(e.signature)) throw new Error('Invalid envelope');
const actual = crypto.createHmac('sha256',secret).update(e.timestamp+'.'+e.payload).digest();
if(!crypto.timingSafeEqual(actual,Buffer.from(e.signature,'hex'))) throw new Error('Invalid signature');
const data=JSON.parse(e.payload);
if(data.op!=='request' || typeof data.eventKey!=='string' || typeof data.loanId!=='string' || typeof data.recipientId!=='string' || !['pending','approved','declined','returned','cancelled'].includes(data.status)) throw new Error('Invalid event');
// No names, contact details or description travel through automation.
return [{json:{envelope:sign({op:'record',kind:'request',eventKey:data.eventKey,loanId:data.loanId,recipientId:data.recipientId})}}];
"""
save("01-request-notification.json","LendLoop · Request notification","LendLoopRequest01",[
 node("Request webhook","webhook",2,[0,0],{"httpMethod":"POST","path":"lendloop-request","responseMode":"responseNode","options":{}},webhookId="lendloop-request"),
 code("Verify event and sign mock notification",[250,0],sign+verify),
 http("Record notification once",[500,0],"/automation/record"),
 node("Respond after durable receipt","respondToWebhook",1.4,[750,0],{"respondWith":"json","responseBody":"={{ $json }}","options":{}})
],{"Request webhook":["Verify event and sign mock notification"],"Verify event and sign mock notification":["Record notification once"],"Record notification once":["Respond after durable receipt"]})
save("02-overdue-reminders.json","LendLoop · Daily overdue reminders","LendLoopOverdue01",[
 node("Daily at 09 UTC","scheduleTrigger",1.2,[0,0],{"rule":{"interval":[{"field":"days","daysInterval":1,"triggerAtHour":9,"triggerAtMinute":0}]}}),
 code("Initialize page",[220,0],"return [{json:{day:new Date().toISOString().slice(0,10),cursor:null}}];"),
 code("Sign overdue fetch",[440,0],sign+"const {day,cursor}=$input.first().json; return [{json:{envelope:sign({op:'overdue',day,cursor})}}];"),
 http("Fetch overdue page",[660,0],"/automation/overdue"),
 code("Build reminder writebacks",[900,-120],sign+"""const page=$input.first().json;
const day=page.day;
if(typeof day!=='string'||!Array.isArray(page.items)) throw new Error('Invalid overdue response');
return page.items.map(item=>({json:{envelope:sign({op:'record',kind:'reminder',day,eventKey:item.eventKey,loanId:item.loanId,recipientId:item.recipientId})}}));"""),
 http("Record each reminder once",[1140,-120],"/automation/record"),
 code("Continue if more pages",[900,140],"const {cursor,day}=$input.first().json; if(cursor===null)return []; if(typeof cursor!=='string')throw new Error('Invalid cursor');return [{json:{day,cursor}}];")
],{"Daily at 09 UTC":["Initialize page"],"Initialize page":["Sign overdue fetch"],"Sign overdue fetch":["Fetch overdue page"],"Fetch overdue page":["Build reminder writebacks","Continue if more pages"],"Build reminder writebacks":["Record each reminder once"],"Continue if more pages":["Sign overdue fetch"]})
save("03-error-handler.json","LendLoop · Automation failure log",error_id,[
 node("Error trigger","errorTrigger",1,[0,0],{}),
 code("Log safe incident",[260,0],"""const e=$input.first().json;
const incident={workflow:e.workflow?.name||'unknown',executionId:e.execution?.id||'trigger',node:e.execution?.lastNodeExecuted||'trigger',at:new Date().toISOString()};
console.error('LendLoop automation failure',JSON.stringify(incident));
return [{json:incident}];""")
],{"Error trigger":["Log safe incident"]},False)
