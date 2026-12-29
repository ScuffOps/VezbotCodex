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
 await m.tick();assert(m.next-Date.now()>45000);assert.equal(m.r.history[1].content,"I like Deemo.");
 m.r.ch.members.clear();assert(!m.reading);await m.tick();assert(!m.on);
 }finally{m.stop()}
});
test("prep goals and breaks",()=>{
 const m=create(PREP),p={effort:"low"};
 m.adapt(p,[{words:"keep me focused on OBS",isVeri:true}]);assert.equal(m.goal,"OBS");assert.equal(p.effort,"low");assert(p.focus);
 m.adapt({},[{words:"focus on anything",isVeri:false}]);assert.equal(m.goal,"OBS");
 m.adapt({},[{words:"casual mode",isVeri:true}]);assert(m.casual);
 m.reset();assert(!m.goal);
});
test("callbacks wait twenty minutes for the original speaker",()=>{
 const p=new (require("./personality.cjs").Personality)();
 p.hear("a","Eren you're washed",0);
 const reply=(userId,t)=>p.direction([{userId,words:"hey"}],{quietUntil:0},t);
 assert(!reply("a",100).includes("washed"));
 assert(!reply("b",1200000).includes("washed"));
 assert(reply("a",1200000).includes("washed"));
 assert(!reply("a",1200010).includes("washed"));
});
test("game reactions require LIVE, host, cue and quiet",async()=>{
 const m=create(LIVE),v=m.vision;
 assert(!v.ready());assert(!m.command("someone","Eren eyes on"));
 assert(m.command("host","Eren watch my game"));assert(v.ready());
 m.r.notes.session={};assert(!v.ready());delete m.r.notes.session;
 m.r.pending.push(1);assert(!v.ready());m.r.pending=[];
 await v.frame("mock");assert.equal(v.state,"reaction played");assert(v.next-Date.now()>175000);assert(!v.ready());
 m.command("host","Eren eyes off");assert(!v.enabled);
 assert(!create(PREP).command("host","Eren eyes on"));
});
test("new and legacy Twitch payloads and producer state",()=>{
 const p=create(PREP).producer;
 assert.equal(p.chat("EREN2|1|0|Deemo\nHow are you?").priority,5);
 assert.equal(p.game,"Deemo");
 assert.equal(p.chat("Hello").priority,0);
 assert.equal(p.chat("press X"),undefined);
 for(const x of ["LMAO","lol","clip that"])p.chat(x);
 assert.equal(p.marks.length,1);
 p.observe("real quick",5000);p.observe("I'm back",65000);
 assert.equal(p.duration,60);
 p.observe("OBS ready");p.observe("park this idea: cat cafe");
 assert(!p.data().unchecked.includes("OBS"));assert.deepEqual(p.ideas,["cat cafe"]);
});
test("LIVE questions bypass chatter delay, but wait for speakers and respect cooldown",async t=>{
 const m=create(LIVE);m.command("host","Eren cohost with me");t.after(()=>m.stop());
 m.next=Date.now()+49000;
 m.ingest("Eren, Deemo?");m.queue[0].at-=750;
 m.r.feeds.set("guest",{busy:true});await m.tick();assert.equal(m.r.history.length,0);
 m.r.feeds.clear();m.r.social.idleSince=Date.now()-750;
 await m.tick();assert.equal(m.r.history.length,1);
 m.ingest("Eren, Hades?");m.queue[0].at-=800;
 await m.tick();assert.equal(m.r.history.length,1);
 m.nextQuestion=Date.now()-1;await m.tick();assert.equal(m.r.history.length,2);
 m.ingest("loving the game");m.queue[0].at-=5000;
 m.r.social.idleSince=0;await m.tick();assert.equal(m.r.history.length,2);
});
test("LIVE interrupted question gets one retry, never repeats after playback",async t=>{
 const m=create(LIVE);m.command("host","Eren cohost with me");t.after(()=>m.stop());
 m.ingest("Eren, Deemo?");m.queue[0].at-=800;
 m.compose=async()=>{m.r.social.idleSince=Date.now();return "Nice."};
 await m.tick();assert(m.queue[0].retried);assert.equal(m.r.history.length,0);
 m.nextQuestion=0;m.r.social.idleSince=0;await m.tick();assert.equal(m.queue.length,0);
});
