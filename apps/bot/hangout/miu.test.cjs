const test=require("node:test"),assert=require("node:assert/strict"),m=require("./miu.cjs");
test("MIU snapshots expire, personal stats stay in prep",()=>{
 const r={modes:{prep:true},notes:{}};
 const d={users:[{name:"Kit",minutes:75,points:[["coins",25]],messages:350,notes:"secret"}],active:4,live:true,seconds:180,commands:[{name:"Tea",tags:["!tea"],timer:false,enabled:true,seconds:10},{name:"Break",tags:[],timer:true,enabled:true}]};
 assert(m.accept(r,JSON.stringify(d),100));assert(!m.accept(r,"chat|Kit|350"));
 const ask=w=>m.reply(r,m.intent(w),w,120);
 assert.match(ask("Mix It Up stats"),/4 active/);
 assert.match(ask("Mix It Up tea command cooldown"),/10 seconds/);
 assert.match(ask("MIU timers"),/Break/);
 assert.match(ask("MIU points for Kit"),/25 coins/);
 assert.equal(m.reply(r,"stats","",70000),null);
 assert.match(ask("MIU watch time for Kit"),/1 hour and 15/);
 assert.match(ask("MIU chat activity for Kit"),/350/);
 assert(!JSON.stringify(r.miu.snapshot).includes("secret"));
 assert.match(ask("MIU points for Kitten"),/exact/);
 r.modes={live:true};assert(!m.accept(r,JSON.stringify(d)));assert(!ask("MIU points for Kit").includes("25"));
 for(const [data,w,re] of [["raid|event|33","Who just raided?",/33/],["sub|event","Who just subbed?",/subscription/],["redeem|event|Water","Latest redemption",/Water/]]){
  assert(m.accept(r,data));assert.match(ask(w),re);
 }
 r.modes={};assert(!m.accept(r,"sub|Other"));
});