"use client";
import { SignInButton,UserButton } from "@clerk/nextjs";
import { useConvexAuth,useMutation,useQuery } from "convex/react";
import { useEffect,useState,useCallback } from "react";
import type { FormEvent } from "react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
const categories=["Power tools","Garden","Kitchen","Camping","Other"] as const;
const conditions=["Like new","Good","Fair"] as const;
type Tool=FunctionReturnType<typeof api.tools.list>[number];
type Loan=FunctionReturnType<typeof api.loans.list>[number];
type Profile=NonNullable<FunctionReturnType<typeof api.users.me>>;
type Fields={name:string;category:typeof categories[number];condition:typeof conditions[number];description:string};
const initial:Fields={name:"",category:"Power tools",condition:"Good",description:""};
const dateNow=()=>new Date().toISOString().slice(0,10);
const message=(e:unknown)=>e instanceof ConvexError&&typeof e.data==="string"?e.data:"Something went wrong. Please try again.";
export default function Home(){
  const {isAuthenticated,isLoading}=useConvexAuth();
  return <><header className="top"><a className="brand" href="/"><span className="logo">↻</span>LendLoop</a><div>{isAuthenticated?<UserButton/>:<SignInButton mode="modal"><button className="outline">Sign in</button></SignInButton>}</div></header>
  <main>{isLoading?<p role="status">Connecting to your neighborhood…</p>:isAuthenticated?<Account/>:<Landing/>}</main><footer>LendLoop · A community that shares.</footer></>;
}
function Landing(){
  const tools=useQuery(api.tools.publicList);
  return <><section className="hero"><div className="eyebrow">NEIGHBORHOOD TOOL SHARING</div><h1>Borrow what you need.<br/><em>Lend what you don’t.</em></h1><p>Find a tool for your next project, or lend something sitting unused in your garage.</p><SignInButton mode="modal"><button className="primary">Sign in to lend or borrow <span>→</span></button></SignInButton></section>
  <section><div className="section-head"><div><h2>Available today</h2><p>Tools shared by your neighbors.</p></div><span className="count">{tools?.length??"–"} tools</span></div>{tools===undefined?<p role="status">Loading listings…</p>:tools.length===0?<div className="empty">No available tools yet. Be the first to share one.</div>:<div className="grid">{tools.map((t,i)=><article className="tool" key={i}><span className="category">{t.category}</span><h3>{t.name}</h3></article>)}</div>}</section></>;
}
function Account(){
  const me=useQuery(api.users.me);const ensure=useMutation(api.users.ensure);const [error,setError]=useState("");const [retry,setRetry]=useState(0);
  useEffect(()=>{if(me===null){setError("");ensure({}).catch(e=>setError(message(e)));}},[me,ensure,retry]);
  if(error)return <div role="alert" className="error">{error} <button onClick={()=>setRetry(r=>r+1)}>Retry</button></div>;
  if(!me)return <p role="status">Setting up your account…</p>;
  return <Board me={me}/>;
}
function Board({me}:{me:Profile}){
  const tools=useQuery(api.tools.list);const loans=useQuery(api.loans.list);
  const [tab,setTab]=useState("Browse");const [filter,setFilter]=useState("All categories");const [editing,setEditing]=useState<Tool|null>(null);
  const [form,setForm]=useState<Fields>(initial);const [showForm,setShowForm]=useState(false);const [requestTool,setRequestTool]=useState<Tool|null>(null);
  const [start,setStart]=useState(dateNow);const [end,setEnd]=useState(dateNow);
  const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");const [error,setError]=useState("");
  const create=useMutation(api.tools.create),edit=useMutation(api.tools.edit),remove=useMutation(api.tools.remove),request=useMutation(api.loans.request),change=useMutation(api.loans.change);
  const run=useCallback(async(fn:()=>Promise<unknown>,success:string)=>{setBusy(true);setError("");setNotice("");try{await fn();setNotice(success);return true;}catch(e){setError(message(e));return false;}finally{setBusy(false);}},[]);
  const tabs=["Browse","My listings","My requests","Incoming requests",...(me.role==="admin"?["Admin"]:[])];
  const openForm=(t?:Tool)=>{setEditing(t??null);setForm(t?{name:t.name,category:t.category,condition:t.condition,description:t.description}:initial);setShowForm(true);setRequestTool(null);};
  const save=async(e:FormEvent)=>{e.preventDefault();if(await run(()=>editing?edit({id:editing.id,...form}):create(form),editing?"Listing updated.":"Tool listed.")){setShowForm(false);setTab("My listings");}};
  const borrow=async(e:FormEvent)=>{e.preventDefault();if(requestTool&&await run(()=>request({toolId:requestTool.id,start,end}),"Request sent to the lender.")){setRequestTool(null);setTab("My requests");}};
  const visible=tools?.filter(t=>(tab!=="My listings"||t.mine)&&(filter==="All categories"||t.category===filter));
  return <>
    <section className="board-head"><div><div className="eyebrow">YOUR NEIGHBORHOOD</div><h1>Hello, {me.displayName}.</h1><p>Share a tool. Start a project. Help a neighbor.</p></div><button className="primary" onClick={()=>openForm()}>+ List a tool</button></section>
    <nav aria-label="Workspace views" className="tabs">{tabs.map(t=><button key={t} aria-current={t===tab?"page":undefined} className={t===tab?"active":""} onClick={()=>{setTab(t);setFilter("All categories");}}>{t}</button>)}</nav>
    {error&&<div className="error" role="alert">{error}</div>}{notice&&<div className="notice" role="status">{notice}</div>}
    {showForm&&<form className="panel" onSubmit={save}><div className="section-head"><h2>{editing?"Edit listing":"List a tool"}</h2><button type="button" className="quiet" onClick={()=>setShowForm(false)}>Close</button></div><div className="form-grid"><label>Tool name<input required maxLength={80} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Category<select value={form.category} onChange={e=>setForm({...form,category:e.target.value as Fields["category"]})}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><label>Condition<select value={form.condition} onChange={e=>setForm({...form,condition:e.target.value as Fields["condition"]})}>{conditions.map(c=><option key={c}>{c}</option>)}</select></label><label className="full">Description<textarea required maxLength={500} rows={3} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label></div><button disabled={busy} className="primary">{busy?"Saving…":"Save listing"}</button></form>}
    {requestTool&&<form className="panel" onSubmit={borrow}><div className="section-head"><h2>Borrow {requestTool.name}</h2><button type="button" className="quiet" onClick={()=>setRequestTool(null)}>Close</button></div><p>Choose inclusive dates (UTC). Your lender will review the request.</p><div className="form-grid"><label>From<input type="date" required min={dateNow()} value={start} onChange={e=>{setStart(e.target.value);if(e.target.value>end)setEnd(e.target.value);}}/></label><label>Through<input type="date" required min={start} value={end} onChange={e=>setEnd(e.target.value)}/></label></div><button className="primary" disabled={busy}>Send request</button></form>}
    {(tab==="Browse"||tab==="My listings")&&<section><div className="section-head"><div><h2>{tab==="Browse"?"Explore tools":"Your listings"}</h2><p>Availability reflects today; choose dates to request a future loan.</p></div><label className="filter">Category<select value={filter} onChange={e=>setFilter(e.target.value)}>{["All categories",...categories].map(c=><option key={c}>{c}</option>)}</select></label></div>{!visible?<p role="status">Loading tools…</p>:visible.length===0?<div className="empty">No matching tools.</div>:<div className="grid">{visible.map(t=><article className="tool" key={t.id}><div className="split"><span className="category">{t.category}</span><span className={"pill "+(t.available?"available":"unavailable")}>{t.available?"Available today":"On loan"}</span></div><h3>{t.name}</h3><p>{t.description}</p><small>{t.condition} · {t.mine?"Your listing":t.owner}{t.trusted?" · Trusted lender":""}</small><div className="card-actions">{t.mine?<><button className="outline" disabled={busy} onClick={()=>openForm(t)}>Edit</button><button className="quiet danger" disabled={busy} onClick={()=>{if(confirm("Remove this listing?"))void run(()=>remove({id:t.id}),"Listing removed.");}}>Remove</button></>:<button className="outline" onClick={()=>{setStart(dateNow());setEnd(dateNow());setRequestTool(t);setShowForm(false);}}>Request to borrow</button>}{!t.mine&&me.role==="admin"&&<button className="quiet danger" disabled={busy} onClick={()=>{if(confirm("Remove this listing as admin? Existing loan history is preserved."))void run(()=>remove({id:t.id}),"Listing removed.");}}>Remove</button>}</div></article>)}</div>}</section>}
    {(tab==="My requests"||tab==="Incoming requests"||tab==="Admin")&&<section><h2>{tab==="Admin"?"All loans":tab}</h2>{loans===undefined?<p role="status">Loading loans…</p>:<Loans rows={loans.filter(l=>tab==="Admin"||(tab==="My requests"?l.borrower:l.lender))} busy={busy} change={(id,next)=>void run(()=>change({id,next}),"Request updated.")}/>}</section>}
    {tab==="Admin"&&me.role==="admin"&&<Directory busy={busy} run={run}/>}
  </>;
}
function Loans({rows,busy,change}:{rows:Loan[];busy:boolean;change:(id:Id<"loans">,status:"approved"|"declined"|"cancelled"|"returned")=>void}){
  return rows.length===0?<div className="empty">No requests yet.</div>:<div className="loan-list">{rows.map(l=><article key={l.id} className="loan"><div className="split"><div><h3>{l.toolName}</h3><p>{l.start} → {l.end}</p></div><span className={"pill "+(l.overdue?"unavailable":l.status==="approved"?"available":"")}>{l.overdue?"Overdue":l.status}</span></div><div className="activity">{l.activity.map((a,i)=><small key={i}>{a.kind==="reminder"?"Overdue reminder logged":"Request "+a.status+" notification logged"} · {new Date(a.at).toLocaleString()}</small>)}</div><div className="card-actions">{l.lender&&l.status==="pending"&&<><button disabled={busy} className="primary" onClick={()=>change(l.id,"approved")}>Approve</button><button disabled={busy} className="outline" onClick={()=>change(l.id,"declined")}>Decline</button></>}{l.borrower&&l.status==="pending"&&<button disabled={busy} className="outline" onClick={()=>change(l.id,"cancelled")}>Cancel request</button>}{l.lender&&l.status==="approved"&&<button disabled={busy} className="primary" onClick={()=>change(l.id,"returned")}>Mark returned</button>}</div></article>)}</div>;
}
function Directory({busy,run}:{busy:boolean;run:(fn:()=>Promise<unknown>,s:string)=>Promise<boolean>}){
  const users=useQuery(api.users.directory);const setTrusted=useMutation(api.users.setTrusted);
  return <section><h2>Lender directory</h2><div className="loan-list">{users?.map(u=><article className="loan split" key={u.id}><div><strong>{u.displayName}</strong><p>{u.role} · {u.trusted?"Trusted lender":"Not verified"}</p></div><button className="outline" disabled={busy} onClick={()=>void run(()=>setTrusted({id:u.id,trusted:!u.trusted}),"Trust status updated.")}>{u.trusted?"Remove trust":"Mark trusted"}</button></article>)}</div></section>;
}
