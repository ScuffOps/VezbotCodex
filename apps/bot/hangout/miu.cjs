"use strict";
function ready(r){return !!(r && (r.modes.prep||r.modes.live) && !r.notes.session && !r.textOnly)}
const label=x=>String(x??"").replace(/[^\p{L}\p{N} !._-]/gu," ").trim().slice(0,58);
function accept(r,raw,now=Date.now()){
 if(!ready(r))return false;
 const state=r.miu??={events:[]};
 if(raw.startsWith("{")){
  const data=JSON.parse(raw);
  if(!Array.isArray(data.commands))return false;
  if(data.users!==undefined && (!r.modes.prep || !Array.isArray(data.users) || data.users.length>500))return false;
  const users=data.users?.filter(u=>typeof u?.name==="string" && /^\w{1,25}$/.test(u.name)).map(u=>({
   name:u.name,minutes:Number.isSafeInteger(u.minutes)?u.minutes:null,
   messages:Number.isSafeInteger(u.messages)?u.messages:null,
   points:Array.isArray(u.points)?u.points.filter(p=>Array.isArray(p)&&Number.isSafeInteger(p[1])).slice(0,5).map(([k,v])=>[label(k),v]):[]
  }));
  clearTimeout(state.expire);
  if(users)state.expire=setTimeout(()=>{if(state.snapshot?.users===users)delete state.snapshot.users},65000).unref();
  state.snapshot={users,commands:data.commands,active:data.active,live:data.live,seconds:data.seconds};state.at=now;return true;
 }
 const [kind,user,value]=raw.trim().split("|");
 if(user!=="event")return false;
 if(!["raid","sub","redeem"].includes(kind))return false;
 if(kind==="raid"&&!/^\d{1,8}$/.test(value))return false;
 state.events=[...state.events.slice(-49),{kind,user,value:label(value)}];
 return true;
}
function intent(words){
 const w=words.toLowerCase().replace(/\bmix\s*it\s*up\b|\bm i u\b/g,"miu");
 if(/\b(?:last|latest|who|recent|just|most recent)\b.*\b(raid(?:ed|er)?|sub(?:bed|scriber|scribed)?|redeem(?:ed)?|redemption)\b/.test(w))return "events";
 if(!/\bmiu\b/.test(w))return;
 if(/\b(points?|watch ?time|hours?|chat activity|messages?|currency|balance)\b/.test(w))return "viewer";
 if(/\b(timer|timers|cooldown|cool down|commands?|triggers?)\b/.test(w))return "commands";
 if(/\b(stats?|status|uptime|stream|active|connected)\b/.test(w))return "stats";
}
function reply(r,section,words,now=Date.now()){
 const s=r.miu,w=words.toLowerCase();
 if(section==="events"){
  const kind=w.includes("raid")?"raid":w.includes("sub")?"sub":"redeem";
  const e=s?.events.findLast(x=>x.kind===kind);
  if(!e)return "I haven't received that event from Mix It Up in this call.";
  return kind==="raid"? "Latest raid brought "+e.value+" viewers.":kind==="sub"?"A subscription came in.": "Most recent redemption was "+e.value+".";
 }
 if(section==="commands"&&!r.modes.prep)return "Ask me about the command list in ScuffPrep.";
 if(section==="viewer" && (!r.modes.prep || !ready(r)))return "Viewer lookups are only available in ScuffPrep.";
 if(!s?.snapshot||now-s.at>65000)return null;
 const d=s.snapshot;
 if(section==="stats")return (d.live?"OBS has been live for "+Math.floor(d.seconds/60)+" minutes.":"OBS is offline.")+
   (Number.isInteger(d.active)?" Mix It Up lists "+d.active+" active users.":"");
 const tokens=w.match(/[\p{L}\p{N}_]+/gu)||[];
 if(section==="viewer"){
  if(!d.users)return "The ScuffPrep viewer sync isn't active. Check the updated launcher.";
  const matches=d.users.filter(u=>tokens.includes(u.name.toLowerCase()));
  if(matches.length!==1)return "I need one active viewer's exact Twitch username.";
  const u=matches[0],facts=[];
  if(/\b(points?|currency|balance)\b/.test(w))facts.push(...u.points.map(([k,v])=>v+" "+k));
  if(/\b(watch ?time|hours?)\b/.test(w)&&u.minutes!==null)facts.push(Math.floor(u.minutes/60)+(Math.floor(u.minutes/60)===1?" hour and ":" hours and ")+u.minutes%60+" minutes watched");
  if(/\b(chat activity|messages?)\b/.test(w)&&u.messages!==null)facts.push(u.messages+" lifetime chat messages");
  return facts.length?u.name+", "+facts.join(", ")+".":"That viewer stat hasn't synced yet.";
 }
 const timer=/\btimers?\b/.test(w);
 const list=d.commands.filter(c=>c.timer===timer);
 const match=list.filter(c=>[c.name,...c.tags].some(a=>{
  const key=a.toLowerCase().replace(/^!/,"").trim();
  return key && (" "+tokens.join(" ")+" ").includes(" "+key+" ");
 }));
 if(match.length!==1){
  const items=match.length?match:list;
  return items.length+" "+(timer?"timers":"commands")+" found. "+items.slice(0,4).map(c=>label(c.tags[0]||c.name)).join(", ")+".";
 }
 const c=match[0];
 return label(c.name)+(c.enabled?" is enabled.":" is disabled.")+" "+c.tags.map(label).join(", ")+
   (Number.isInteger(c.seconds)?(timer?" Interval ":" Configured cooldown ")+c.seconds+" seconds.":/\bcool ?down|interval\b/.test(w)?" No timing data synced.":"");
}
module.exports={ready,accept,intent,reply};
