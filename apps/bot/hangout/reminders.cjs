"use strict";
const timezone="America/Los_Angeles";
const clock=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"numeric",hourCycle:"h23"});
const hint="Give me a task and a time, like in ten minutes or tomorrow at four PM Pacific.";
function wall(ms){
  const p=Object.fromEntries(clock.formatToParts(ms).map(x=>[x.type,+x.value]));
  return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute);
}
function absolute(hour,minute,day,now){
  const today=Math.floor(wall(now)/86400000)*86400000;
  for(const offset of day==="tomorrow"?[1]:day==="today"?[0]:[0,1]){
    const target=today+offset*86400000+(hour*60+minute)*60000;
    const matches=[7,8].map(n=>target+n*3600000).filter(t=>wall(t)===target);
    if(matches.length!==1)return;
    if(matches[0]>now)return matches[0];
  }
}
const units="zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
function number(s){
  if(/^\d+$/.test(s))return Number(s);
  if(["a","an"].includes(s))return 1;
  if(units.includes(s))return units.indexOf(s);
  const [t,u]=s.split(/[ -]/);
  const tens=["twenty","thirty","forty","fifty"].indexOf(t);
  if(tens<0 || (u && !(units.indexOf(u)>0 && units.indexOf(u)<10)))return NaN;
  return 20+tens*10+(u?units.indexOf(u):0);
}
function parse(words,now=Date.now()){
  const start=words.trim().match(/^(?:hey[ ,]+)?(?:(?:daddy )?(?:eren|erin|aaron)[ ,.!]+)?(?:(?:can|could|would) you )?(?:please )?(?:remind me|set (?:me )?a reminder)\b[ ,]*(.*)$/i);
  if(!start)return;
  const privateOnly=/^(?:privately|in private)\b/i.test(start[1]);
  let body=start[1].replace(/^(?:privately|in private|out loud|aloud)[ ,]+/i,"").replace(/[.!?]+$/,"").replace(/\b([ap])\.?m\.?/ig,"$1m").trim();
  if(/\b(?:every|daily|weekly|next|EST|EDT|CST|CDT|MST|MDT|UTC|GMT|eastern|central|mountain|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(body))return {error:hint};
  const relative=/\bin (half an hour|a quarter of an hour|(?:\d+|(?:twenty|thirty|forty|fifty)[ -]\w+|[a-z]+) (?:minutes?|mins?|hours?|hrs?|days?))\b/ig;
  const fixed=/\b(?:(today|tomorrow) )?(?:at|for) (noon|midnight|\d{1,2}|[a-z]+)(?::(\d\d)| (fifteen|thirty|forty-five|\d\d))?(?:\s*([ap])\s*m)?(?: (?:pacific(?: time)?|p[ds]?t))?(?: (today|tomorrow))?\b/ig;
  const rel=[...body.matchAll(relative)], abs=[...body.matchAll(fixed)].filter(m=>/^(noon|midnight)$/i.test(m[2])||Number.isFinite(number(m[2].toLowerCase())));
  if(rel.length+abs.length!==1)return {error:hint};
  const m=rel[0]||abs[0];
  let at;
  if(rel.length){
    const s=m[1].toLowerCase();
    const minutes=s==="half an hour"?30:s==="a quarter of an hour"?15:number(s.slice(0,s.lastIndexOf(" ")))*(/\b(?:hour|hr)/.test(s)?60:/\bday/.test(s)?1440:1);
    if(!(minutes>=1 && minutes<=525600))return {error:hint};
    at=now+minutes*60000;
  }else{
    const [,before,h,mm,spoken,ap,after]=m.map(s=>s?.toLowerCase());
    const hour=h==="noon"?12:h==="midnight"?0:number(h), minute=number(mm||spoken||"0");
    if(before && after || minute>59 || hour>23 || (ap && (!hour||hour>12)) || (!ap && hour>=1 && hour<=12 && h!=="noon" && !(mm && h.length===2)))return {error:hint};
    at=absolute(ap?hour%12+(ap==="p"?12:0):hour,minute,before||after,now);
    if(!at)return {error:"That Pacific time has passed or is unclear. Try a different time."};
  }
  if(/\band (?:a half|(?:\w+ ){1,2}(?:hours?|minutes?))\b/i.test(body))return {error:hint};
  const message=body.replace(m[0]," ").replace(/^[ ,]*(?:to |about |that )?/i,"").replace(/[ ,]+$/,"").trim();
  if(/\b(?:in|at) \d|\d:\d|\d(?:am|pm)\b/i.test(message) || !message || message.length>500 || /\b(?:today|tomorrow|and \d+ (?:hours?|minutes?)|and a half|pm)\b/i.test(message))return {error:hint};
  return {message,remindAt:new Date(at),timezone,privateOnly};
}
const stopped=new Set();
const freshId=privateOnly=>(privateOnly?"dm1_":"vc1_")+require("node:crypto").randomBytes(15).toString("base64url");
function control(words,room,now=Date.now()){
  const q=words.trim().toLowerCase().replace(/^(?:hey[ ,]+)?(?:(?:daddy )?(?:eren|erin|aaron)[ ,.!]+)?(?:(?:can|could|would) you )?(?:please )?/,"").replace(/(?:[, ]+please)?[.!?]*$/,"");
  const heard=room.heardReminder;
  const recent=heard && now-heard.at<120000 ? heard.id : null;
  const give=q.match(/^(?:just )?(?:give me|i need|can i (?:get|have)) (.+)$/);
  const again=q.match(/^(?:remind me(?: (?:again|about (?:it|that)(?: again)?))?|(?:ping|nudge) me(?: again)?) in (.+)$/);
  const snooze=q.match(/^snooze(?: (?:it|that|this|(?:my |the |that |this )?reminder))?(?: for)? (.+)$/);
  if(give || again || snooze){
    const raw=(give||again||snooze)[1];
    const delay=raw.replace(/^another (?=hour$|minute$)/,"one ").replace(/^another /,"")
      .replace(/ more (minutes?|mins?|hours?|hrs?)$/," $1");
    const amount=delay.match(/^(\d+|[a-z]+|(?:twenty|thirty|forty|fifty)[ -][a-z]+) (minutes?|mins?|hours?|hrs?)$/);
    let minutes;
    if(/^(?:a (?:little )?bit|a little while)$/.test(delay))minutes=10;
    else if(/^a few (?:minutes|mins)$/.test(delay))minutes=5;
    else if(/^a couple (?:of )?(?:minutes|mins)$/.test(delay))minutes=2;
    else if(/^(?:half an hour|a half hour|half hour)$/.test(delay))minutes=30;
    else if(/^(?:a )?quarter (?:of )?an hour$/.test(delay))minutes=15;
    else if(amount)minutes=number(amount[1])*(amount[2].startsWith("h")?60:1);
    // Leave ordinary conversation and new reminders with a task to the normal path.
    if(give && (!recent || (raw===delay && !/^a (?:few|couple) /.test(raw))))return;
    if(minutes===undefined && !snooze)return;
    if(!(minutes>=1 && minutes<=1440))
      return {error:"How long? Say snooze for five minutes, for example."};
    if(!recent)return {error:"I haven't read a reminder in the last two minutes."};
    return {action:"snooze",target:recent,minutes};
  }
  const cancel=q.match(/^(?:cancel|delete|dismiss) (?:(?:my|the|that|this) )?(?:(.+?) )?reminder(?: (?:to|for|about) (.+))?$/);
  if(cancel){
    const topic=cancel[1]||cancel[2];
    if(topic && /^(?:all|every|any)$/.test(topic))return {error:"Name one reminder to cancel."};
    return {action:"cancel",topic,target:topic?null:recent};
  }
}
async function change(room,id,cmd,db,now=Date.now()){
  if(id!==process.env.HANGOUT_VERI_ID)return;
  const scope={userId:id,channelId:null,guildId:null};
  let target=cmd.target;
  if(!target){
    if(cmd.action!=="cancel")return "No recent reminder.";
    const candidates=await db.findMany({where:{...scope,sent:false,OR:[{id:{startsWith:"vc1_"}},{id:{startsWith:"dm1_"}}]},select:{id:true,message:true}});
    const clean=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
    const topic=clean(cmd.topic||"");
    const matches=candidates.filter(x=>!cmd.topic || (topic && (" "+clean(x.message)+" ").includes(" "+topic+" ")));
    if(!matches.length)return "I couldn't find a matching pending voice reminder.";
    if(matches.length!==1)return "More than one matches. Say cancel my reminder to, then the task.";
    target=matches[0].id;
  }
  if(!/^(?:vc1|dm1)_[\w-]{20}$/.test(target))return "No matching voice reminder.";
  const where={...scope,id:target,...(cmd.target?{}:{sent:false})};
  const snooze=cmd.action==="snooze";
  // Rotate the ID for a new Discord nonce and to invalidate stale scheduler claims.
  const result=snooze?await db.updateMany({where,data:{id:freshId(target.startsWith("dm1_")),remindAt:new Date(now+cmd.minutes*60000),sent:false,attempts:0,claimedAt:null,lastError:null}}):
    await db.deleteMany({where});
  if(!result.count)return "That reminder is no longer pending.";
  stopped.add(target);
  setTimeout(()=>stopped.delete(target),180000).unref();
  if(room.heardReminder?.id===target)room.heardReminder=null;
  return snooze?"Snoozed for "+cmd.minutes+(cmd.minutes===1?" minute.":" minutes."):"Reminder cancelled.";
}
async function save(room,id,request){
  let reply=request.error;
  if(request.action){
    try{reply=await change(room,id,request,require("@vezbot/database").prisma.reminder);}
    catch{reply="I couldn’t change that reminder. Try again.";}
  }else if(!reply){
    try{
      const {privateOnly,...data}=request;
      // Distinguish voice requests from existing DM reminders without changing the schema.
      const voiceId={id:freshId(privateOnly)};
      await require("@vezbot/database").prisma.reminder.create({data:{userId:id,...data,...voiceId}});
      const display=request.remindAt.toLocaleString("en-US",{timeZone:timezone,weekday:"long",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
      reply=(privateOnly?"DM only, ":"I’ll DM you and say it if we’re in voice, ")+display+" Pacific.";
    }catch{reply="I couldn't save that reminder. Try again.";}
  }
  const guard=()=>!room.closed && !room.paused && room.ch.members.has(id) && !room.notes.session && !room.textOnly;
  for(let i=0;i<30 && guard();i++){
    if(room.modes.quiet()){
      if(await room.answer(reply,false,()=>guard() && !room.pending.length && ![...room.feeds.values()].some(f=>f.busy)))return;
      break;
    }
    await new Promise(resolve=>setTimeout(resolve,400));
  }
  const user=await room.ch.client.users.fetch(id);
  await user.send({content:reply,allowedMentions:{parse:[]}});
}
async function announce(item,rooms,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  if(item.userId!==process.env.HANGOUT_VERI_ID || item.channelId || item.attempts ||
     !/^vc1_[\w-]{20}$/.test(item.id) || Date.now()-item.remindAt>120000)return;
  const active=r=>!stopped.has(item.id) && !r.closed && !r.paused && !r.textOnly && !r.notes.session && r.ch.members.has(item.userId);
  const room=[...rooms.values()].find(active);
  if(!room)return;
  const eligible=()=>active(room) && Date.now()>=room.social.context.quietUntil &&
    !room.pending.length && ![...room.feeds.values()].some(f=>f.busy);
  for(let i=0;i<60 && active(room);i++){
    if(eligible() && room.modes.quiet()){
      const idle=room.social.idleSince;
      const played=await room.answer("Veri, quick reminder. "+item.message,false,
        ()=>eligible() && idle===room.social.idleSince);
      if(played && active(room))room.heardReminder={id:item.id,at:Date.now()};
      if(played || !active(room) || idle===room.social.idleSince)return;
    }
    await wait(1000);
  }
}
module.exports={parse,save,announce,control,change};
