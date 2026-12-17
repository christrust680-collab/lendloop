import { ConvexError } from "convex/values";
export type LoanStatus = "pending"|"approved"|"declined"|"returned"|"cancelled";
export const today = (now = Date.now()) => new Date(now).toISOString().slice(0,10);
export function validDate(s:string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
}
export function validateRange(start:string,end:string,day:string) {
  if (!validDate(start)||!validDate(end)||start<day||end<start) throw new ConvexError("Choose a valid date range starting today or later.");
  if ((Date.parse(end)-Date.parse(start))/86400000>90) throw new ConvexError("A booking may span at most 91 days.");
}
export const overlaps=(a:string,b:string,c:string,d:string)=>a<=d&&c<=b;
export function canTransition(current:LoanStatus,next:LoanStatus,isLender:boolean,isBorrower:boolean) {
  return (current==="pending" && ((isLender&&(next==="approved"||next==="declined"))||(isBorrower&&next==="cancelled"))) ||
    (current==="approved" && next==="returned" && isLender);
}
export function clean(s:string,max:number,min=1) {
  const x=s.trim(); if(x.length<min||x.length>max) throw new ConvexError("Please check the text length."); return x;
}
export const reminderKey=(loanId:string,day:string)=>"reminder:"+loanId+":"+day;
