const {test}=require("node:test"),assert=require("node:assert/strict");
const {parse,announce}=require("./reminders.cjs");
process.env.HANGOUT_VERI_ID="host";
const item={id:"vc1_"+"a".repeat(20),userId:"host",message:"stretch",remindAt:new Date()};
function room(){
 return {ch:{members:new Set(["host"])},notes:{},pending:[],feeds:new Map(),social:{context:{quietUntil:0},idleSince:0},modes:{quiet:()=>true},answer:async()=>assert.fail("unexpected playback")};
}
test("private, ordinary, other users and retries stay silent",async()=>{
 assert.equal(parse("Eren, remind me privately in 10 minutes to stretch").privateOnly,true);
 const r=room();
 for(const change of [{id:"normal"},{attempts:1},{userId:"guest"},{remindAt:new Date(0)}])await announce({...item,...change},[r]);
 r.notes.session=true;await announce(item,[r]);
});
test("wait for quiet and recheck host membership before playback",async()=>{
 const r=room();r.pending.push(1);
 let spoken;
 r.answer=async(line,_,guard)=>{assert(guard());spoken=line;r.ch.members.clear();assert(!guard());return true};
 await announce(item,[r],async()=>r.pending.pop());
 assert.match(spoken,/stretch/);
});
test("leaving the call cancels queued speech",async()=>{
 const r=room();r.pending.push(1);
 await announce(item,[r],async()=>r.ch.members.clear());
});
