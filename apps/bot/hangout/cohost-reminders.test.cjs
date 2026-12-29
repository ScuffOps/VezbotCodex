const test=require("node:test"), assert=require("node:assert/strict");
const {parse}=require("./reminders.cjs");
const now=Date.parse("2026-12-23T21:00:00Z");
test("Pacific reminders, task first and time first",()=>{
 for(const [phrase,mins] of [["Eren, remind me in ten minutes to stretch",10],["remind me to stretch in half an hour",30],["can you remind me to stretch at 4:30 p.m.?",210],["remind me tomorrow at four thirty pm to stretch",1650],["remind me to stretch at 17:00",240]]){
   const r=parse(phrase,now);
   assert.equal(r.message,"stretch",phrase);
   assert.equal(+r.remindAt,now+mins*60000);
 }
 assert.equal(parse("when is lunch?",now),undefined);
 for(const s of ["at four","at 12 pm today","in 0 minutes","at 17:60","in an hour and a half","at 5pm eastern"])assert(parse("remind me to stretch "+s,now).error,s);
 assert(parse("remind me to stretch at 2:30am today",Date.parse("2026-03-08T08:00Z")).error);
});
const {Modes,LIVE}=require("./modes.cjs"),web=require("./conversation.cjs");
process.env.HANGOUT_VERI_ID="host";
test("cohost checks only public questions and posts after playback",async t=>{
 const sent=[],queries=[];
 const r={ch:{id:LIVE,members:new Set(["host"]),send:async x=>sent.push(x)},notes:{},feeds:new Map(),pending:[],player:{state:{status:"idle"}},social:{idleSince:0,context:{quietUntil:0}},history:[],answer:async(s,i,guard)=>guard()};
 const m=new Modes(r,async(room,task,data)=>data.facts||"SEARCH");
 t.mock.method(web,"search",async q=>{queries.push(q);return {answer:"Verified.",links:["https://example.org"]}});
 m.command("host","Eren, co-host with me");
 t.after(()=>m.stop());
 async function ask(s){m.next=m.nextQuestion=0;m.ingest(s);m.queue[0].at-=5000;await m.tick();}
 await ask("What is the latest Deemo update?");
 assert.equal(queries.length,1);assert.equal(sent.length,1);assert.equal(r.history[0].content,"Verified.");
 await ask("When is Deemo releasing?");assert.equal(queries.length,1);
 m.nextLookup=0;
 await ask("What is Veri's email?");assert.equal(queries.length,1);
 r.answer=async()=>false;
 await ask("Who composed Deemo?");assert.equal(queries.length,2);assert.equal(sent.length,1);
});

test("save creates a DM reminder without speaking the body",async()=>{
 let data,line;
 const mod={exports:{}};
 const src=require("node:fs").readFileSync(require.resolve("./reminders.cjs"),"utf8");
 new Function("module","require",src)(mod,id=>id==="node:crypto"?require(id):({prisma:{reminder:{create:async x=>{data=x.data}}}}));
 await mod.exports.save({ch:{members:new Set(["host"])},notes:{},modes:{quiet:()=>true},answer:async s=>{line=s;return true}},"host",parse("remind me in 10 minutes to stretch",now));
 assert.match(data.id,/^vc1_[\w-]{20}$/);assert.equal(data.message,"stretch");assert.equal(data.userId,"host");assert.equal(data.channelId,undefined);assert.doesNotMatch(line,/stretch/);
});
