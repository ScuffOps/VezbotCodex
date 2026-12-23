const assert=require("node:assert/strict");
const test=require("node:test");
const {Modes,LIVE,PREP}=require("./modes.cjs");
process.env.HANGOUT_VERI_ID="host";
function create(id){
 const r={ch:{id,members:new Set(["host"])},partner:{mode:"casual"},social:{idleSince:0,context:{quietUntil:0}},notes:{},feeds:new Map(),pending:[],player:{state:{status:"idle"}},history:[],answer:async (s,i,guard)=>guard()};
 return new Modes(r,async (room,task)=>task.includes("on-air")?"I like Deemo.":"Chat asks about Deemo.");
}
test("reader restricted to LIVE and host",async()=>{
 for(const id of [PREP,"other"])assert.equal(create(id).command("host","Eren read chat"),false);
 const m=create(LIVE);
 assert.equal(m.command("someone","Eren read chat"),false);
 try{
 assert(m.command("host","Eren, can you read chat to me?"));
 m.ingest("!command");m.ingest("https://example.org");assert.equal(m.queue.length,0);
 m.ingest("Any Deemo tips?");m.queue[0].at-=5000;
 m.r.pending.push(1);await m.tick();assert.equal(m.r.history.length,0);
 m.r.pending=[];await m.tick();assert.equal(m.r.history[0].content,"Chat asks about Deemo.");
 assert(m.command("host","Eren, co-host with me"));m.ingest("Deemo?");m.queue[0].at-=5000;
 await m.tick();assert.equal(m.r.history[1].content,"I like Deemo.");
 m.r.ch.members.clear();assert(!m.reading);await m.tick();assert(!m.on);
 }finally{m.stop()}
});
test("prep goals and breaks",()=>{
 const m=create(PREP),p={effort:"low"};
 m.adapt(p,[{words:"keep me focused on OBS",isVeri:true}]);assert.equal(m.goal,"OBS");assert.equal(p.effort,"medium");assert(p.focus);
 m.adapt({},[{words:"focus on anything",isVeri:false}]);assert.equal(m.goal,"OBS");
 m.adapt({},[{words:"casual mode",isVeri:true}]);assert(m.casual);
 m.reset();assert(!m.goal);
});