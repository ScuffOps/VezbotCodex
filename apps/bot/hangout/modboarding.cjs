"use strict";
const {short}=require("./conversation.cjs");
function intent(words){
 const q=words.toLowerCase().replace(/’/g,"'");
 const named=/\b(?:mod ?board(?:ing)?|mod ?hq|modboard\.ing)\b/.test(q);
 if(!named && !/\b(?:who(?:'s| is| are)? (?:currently )?on duty|on.duty mods?|stream prep checklist|miu commands?|mix it up commands?|our stream schedule|my stream schedule)\b/.test(q))return;
 if(/\b(?:duty|on call|working|checked in|on shift|sitting)\b/.test(q))return "duty";
 if(/\b(?:commands?|trigger|miu|mix it up)\b/.test(q))return "commands";
 if(/\b(?:schedule|calendar|upcoming|next stream|collabs?|events?|shifts?)\b/.test(q))return "schedule";
 if(/\b(?:prep|ready|checklist|left|remaining|pre.stream)\b/.test(q))return "prep";
 return "help";
}
function canRead(room,caller){
 const trusted=(m,id)=>id===process.env.HANGOUT_VERI_ID || id===room.hqSpeaker || id===room.ch.client.user.id ||
   m.permissions?.has("ModerateMembers") || m.permissions?.has("ManageGuild");
 return room.modes.prep && !room.notes.session && !room.textOnly && room.ch.members.has(caller) &&
   [...room.ch.members].every(([id,m])=>trusted(m,id));
}
const clean=s=>short(String(s??"").replace(/https?:\S+|\S+@\S+|[^\p{L}\p{N} !:.'_-]/gu," ").trim().slice(0,72));
async function read(section,signal){
 const key=process.env.EREN_HQ_READ_KEY;
 if(!key || !["prep","commands","schedule","duty"].includes(section))throw Error();
 const r=await fetch("https://modboard.ing/api/voice-brief?section="+section,{
  headers:{"x-eren-hq":key},redirect:"error",signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])
 });
 if(!r.ok)throw Error();
 const data=await r.json();
 if(!Array.isArray(data.items))throw Error();
 return data;
}
function describe(section,{items,date},words){
 if(section==="prep"){
  const left=items.filter(x=>!x.done);
  return items.length ? "Today's prep: "+(items.length-left.length)+" of "+items.length+" checked off."+(left.length?" Up next: "+left.slice(0,4).map(x=>clean(x.label)).join(", ")+".":"") : "No checklist found.";
 }
 if(section==="duty"){
  const on=items.filter(x=>["on-duty","veri-sitting"].includes(x.status));
  return on.length?"Checked in: "+on.slice(0,12).map(x=>clean(x.name)).join(", ")+".":"Nobody is marked on duty.";
 }
 if(section==="schedule"){
  const day=/\btomorrow\b/i.test(words)? new Date(Date.parse(date)+86400000).toISOString().slice(0,10):/\btoday|tonight\b/i.test(words)?date:null;
  const list=items.filter(x=>!day||x.day===day).slice(0,3);
  return list.length?"On the team calendar: "+list.map(x=>[clean(x.title),x.day,x.start,clean(x.status)].join(" ")).join(". ")+".":"No matching upcoming team events found.";
 }
 const terms=words.toLowerCase().match(/[\p{L}\p{N}_]+/gu)||[];
 const wanted=terms.filter(x=>x.length>2 && !"eren aaron erin modboarding modboard command commands mix miu what which for the are any look find list show check trigger have our with that".split(" ").includes(x));
 const matches=items.filter(x=>wanted.some(t=>x.toLowerCase().includes(t)));
 return !items.length?"No synced chat triggers found.":matches.length?"Matching triggers: "+matches.slice(0,6).map(clean).join(", ")+".":wanted.length?"No matching command found. Try the trigger name.":items.length+" enabled triggers, including "+items.slice(0,4).map(clean).join(", ")+".";
}
async function probe(){
 for(const section of ["prep","commands","schedule","duty"]){
  try{await read(section,new AbortController().signal);console.info("HQ read check",section,"ok");}
  catch{console.warn("HQ read check",section,"unavailable");}
 }
}
module.exports={read,intent,canRead,describe,probe};
