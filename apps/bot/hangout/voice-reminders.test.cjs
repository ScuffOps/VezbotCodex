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

const {control,change}=require("./reminders.cjs");
test("only recently heard reminders snooze, with new nonce and reset delivery",async()=>{
 const r=room();
 assert.equal(control("give me 5 more minutes",r),undefined);
 r.answer=async(line,i,guard)=>guard();
 await announce(item,[r]);
 const now=Date.now();
 const cmd=control("Eren, give me five more minutes please.",r,now);
 assert.equal(cmd.minutes,5);
 assert.equal(control("snooze that for twenty five minutes",r).minutes,25);
 assert.equal(control("give me five more minutes",r,now+121000),undefined);
 let write;
 const db={updateMany:async args=>{write=args;return {count:1}}};
 await change(r,"guest",cmd,db,now);assert.equal(write,undefined);
 await change(r,"host",cmd,db,now);
 assert.equal(write.where.id,item.id);assert.notEqual(write.data.id,item.id);
 assert.equal(+write.data.remindAt,now+300000);assert.equal(write.data.sent,false);
 assert.equal(write.data.attempts,0);assert.equal(write.data.claimedAt,null);
 assert.equal(control("give me five more minutes",r),undefined);
});
test("cancel by task, disambiguate, and suppress queued speech",async()=>{
 const r=room(),a={...item,id:"vc1_"+"b".repeat(20)},b={...item,id:"dm1_"+"c".repeat(20),message:"check OBS"};
 let deleted;
 const db={findMany:async()=>[a,b],deleteMany:async args=>{deleted=args;return {count:1}}};
 await change(r,"host",control("cancel my reminder",r),db);
 assert.equal(deleted,undefined);
 assert.equal(control("don't cancel my reminder",r),undefined);
 assert.equal(control("cancel my OBS reminder",r).topic,"obs");
 r.pending.push(1);
 await announce(a,[r],async()=>{
   await change(r,"host",control("Eren, cancel my reminder to stretch.",r),db);
   r.pending.pop();
 });
 assert.equal(deleted.where.id,a.id);assert.equal(deleted.where.userId,"host");
});

test("natural snoozes use the last spoken reminder only",()=>{
 const r=room(),now=Date.now();
 r.heardReminder={id:item.id,at:now};
 for(const [phrase,minutes] of [
   ["Eren, give me another hour.",60],["Remind me again in a bit",10],
   ["could you remind me about that in a little bit please?",10],
   ["give me another half hour",30],["Can I have another fifteen minutes?",15],
   ["snooze it for a couple of minutes",2],["ping me again in a few minutes",5],
   ["remind me in 10 minutes",10],["give me 5 more minutes",5]
 ])assert.deepEqual(control(phrase,r,now),{action:"snooze",target:item.id,minutes},phrase);
 for(const phrase of ["give me another hour of footage","I need an hour","remind me in ten minutes to call Rex","don't give me another hour"])
   assert.equal(control(phrase,r,now),undefined);
 assert.equal(control("give me another hour",r,now+120000),undefined);
 assert.ok(control("remind me again in a bit",r,now+120000).error);
});
