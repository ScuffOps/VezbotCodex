"use strict";
const result=(code,body={})=>({code,body});
const MAX=9*1024*1024;
async function route(req,current,studio){
  const modes=current();
  const p=modes?.producer;
  const active=()=>p && current()?.producer===p && modes.live && !modes.r.notes.session && !modes.r.textOnly;
  if(!active()) return result(409);
  const now=Date.now();
  if(req.method==="GET"){
    p.lastPoll=now;
    const mark=p.marks.find(x=>!x.thread && !x.busy && now-x.at>=5000 && now-x.at<=14000);
    return result(200,{id:mark?.id||null});
  }
  if(req.method!=="POST")return result(405);
  const mark=p.marks.find(x=>x.id && x.id===req.headers["x-mark-id"]);
  if(!mark || now-mark.at>180000)return result(410);
  if(mark.thread)return result(200,{posted:true});
  if(mark.busy)return result(429);
  if(req.headers["content-type"]!=="video/mp4")return result(415);
  const length=Number(req.headers["content-length"]);
  if(!Number.isSafeInteger(length)||length<100||length>MAX)return result(413);
  mark.busy=true;
  try{
    const parts=[];let n=0;
    for await(const part of req){
      n+=part.length;
      if(n>length)return result(413);
      parts.push(part);
    }
    const data=Buffer.concat(parts);
    if(n!==length || data.toString("ascii",4,8)!=="ftyp")return result(415);
    if(!active())return result(409);
    mark.thread=await studio.postReplay(mark,data,active);
    void studio.enrichReplay(mark,data).catch(()=>console.warn("ScuffCast replay draft unavailable"));
    return result(201,{posted:true});
  }catch{return result(503);}
  finally{mark.busy=false;}
}
module.exports={route};