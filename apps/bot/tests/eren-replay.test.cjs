const test=require("node:test");
const assert=require("node:assert/strict");
const {route}=require("../scuffcast/replay.cjs");
const {Vision}=require("../hangout/vision.cjs");
const {Producer}=require("../hangout/producer.cjs");
const {Readable}=require("node:stream");
test("live only and deduplicated per marker",async()=>{
 const p=new Producer();
 const m={producer:p,live:true,r:{notes:{}}};
 p.mark("Chat reaction spike",Date.now()-7000);
 const poll=()=>route({method:"GET"},()=>m);
 const {id}=(await poll()).body;assert(id);
 let posts=0;
 const studio={postReplay:async()=>{posts++;return "thread"},enrichReplay:async()=>{}};
 const upload=()=>route(Object.assign(Readable.from([Buffer.concat([Buffer.from("0000ftyp"),Buffer.alloc(100)])]),{method:"POST",headers:{"x-mark-id":id,"content-type":"video/mp4","content-length":"108"}}),()=>m,studio);
 m.live=false;assert.equal((await upload()).code,409);
 m.live=true;m.r.notes.session={};assert.equal((await poll()).code,409);
 delete m.r.notes.session;
 assert.equal((await upload()).code,201);assert.equal((await upload()).code,200);
 assert.equal(posts,1);assert.equal((await poll()).body.id,null);
});
test("auto eyes respects stop and stream rollover",()=>{
 const m={live:false,r:{notes:{}}},v=new Vision(m);
 v.auto("one");assert(!v.enabled);
 m.live=true;v.auto("one");assert(v.enabled);
 v.command("eren eyes off");assert(v.auto("one"));assert(!v.enabled);
 v.auto("two");assert(v.enabled);v.stop();
});
test("retry transient voice loss but never force rejoin on removal",async()=>{
 const {EventEmitter}=require("node:events");
 const c=new EventEmitter(),S={Ready:"ready",Disconnected:"lost",Destroyed:"gone"};
 const room={ch:{members:new Set(["s"])},schedule(){},close(){this.closed=true}};
 let count=0;c.rejoin=()=>{count++;c.state.status="ready"};
 require("../hangout/recover.cjs").watch(room,c,{VoiceConnectionStatus:S,entersState:async()=>{}}, "s",async()=>{});
 const run=async code=>{c.state={status:"lost",closeCode:code};await c.listeners("lost")[0](null,c.state)};
 await run(1006);assert.equal(count,1);assert(!room.closed);
 await run(4014);assert.equal(count,1);assert(room.closed);
});