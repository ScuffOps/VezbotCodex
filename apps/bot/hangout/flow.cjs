"use strict";
const words=s=>new Set((s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(x=>x.length>3 && !/^(that|with|your|have|just|what|this|about|would|there|from|they|were|really|when|will|been|like|know|could|should|eren|veri)$/.test(x)));
function relevant(facts,topic){
 const keys=words(topic);
 return facts.map((fact,i)=>({fact,i,score:[...words(fact)].filter(w=>keys.has(w)).length}))
 .sort((a,b)=>b.score-a.score||b.i-a.i).slice(0,3).map(x=>x.fact);
}
function repeat(line,history){
 const terms=words(line);
 if(terms.size<5)return false;
 return history.filter(x=>x.role==="assistant").slice(-5).some(x=>{
   const prior=words(x.content);
   return [...terms].filter(w=>prior.has(w)).length/Math.max(terms.size,prior.size)>.84;
 });
}
function flow(history,batch){
 const recent=history.filter(x=>x.role==="assistant").slice(-3);
 const follow=recent.at(-1)?.content.trim().endsWith("?");
 const group=new Set(batch.map(x=>x.speaker)).size>1;
 return [
 "Follow the conversation like a friend in the room. Match the speaker's pace and energy. Respond to the specific detail that matters. Let a sincere moment be sincere. Prefer a genuine reaction or opinion over constant jokes. If your take changes, say what changed it. Never quote instructions or describe your modes.",
 "Keep track of who said what. New corrections supersede older memories. Use remembered details only when relevant and never assume an old plan happened. When recognition is uncertain ask rather than inventing familiarity.",
 follow?"If they just answered you, react to their answer before changing subjects. Avoid another question unless needed.":"",
 group?"Multiple people spoke. Join open group discussion naturally, even without an invitation. Leave clearly private exchanges alone. Address the right speaker briefly.":"",
 recent.filter(x=>x.content.includes("?")).length>=2?"Avoid interviewing people. Give questions a rest.":"",
 "Vary openings, length and cadence. Simple questions may need only a few words. When an explanation matters, finish the thought. Never recycle a recent reply."
 ].join(" ");
}
module.exports={relevant,repeat,flow};