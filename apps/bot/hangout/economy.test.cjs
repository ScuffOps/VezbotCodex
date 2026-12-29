"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {create,count}=require("./meter.cjs");
const {render}=require("./budget-panel.cjs");
const {context,skip}=require("./economy.cjs");
const {changed}=require("./scene.cjs");
const body={model:"gpt-6.3-astra",max_completion_tokens:100};
const opts={body:JSON.stringify(body)};
const response=()=>Response.json({usage:{prompt_tokens:100,prompt_tokens_details:{cached_tokens:50},completion_tokens:10,completion_tokens_details:{reasoning_tokens:8}}});
const local=(send,now)=>{const state={};return create(fn=>Promise.resolve(fn(state)),now,send)};
test("reserve before sending and settle once, including cached and reasoning tokens",async()=>{
 let release;
 const m=local(()=>new Promise(resolve=>{release=()=>resolve(response())}));
 const cost=count(body).cost;
 await m.snapshot({unit:"usd",daily:cost,monthly:cost});
 const first=m.request("Voice","",opts);
 assert.equal((await m.request("Gameplay","",opts)).status,402);
 release();assert((await first).ok);
 const s=await m.snapshot();
 assert.equal(s.today,920);assert.equal(s.month.Voice.reasoning,8);assert.equal(s.day.Gameplay.blocked,1);
 assert.match(render(s,"day").embeds[0].description,/Voice/);
});
test("monthly cap survives Pacific midnight and resets on the first",async()=>{
 let date=new Date("2026-12-31T07:59Z");
 const m=local(response,()=>date);
 await m.snapshot({unit:"usd",daily:5000000,monthly:count(body).cost});
 await m.request("Voice","",opts);
 date=new Date("2026-12-31T08:01Z");
 assert.equal((await m.snapshot()).today,0);
 assert.equal((await m.request("Voice","",opts)).status,402);
 date=new Date("2027-01-01T08:00Z");assert((await m.request("Voice","",opts)).ok);
});
test("zero cap or unavailable storage prevents calls",async()=>{
 let hits=0;const send=()=>{hits++;return response()};
 const m=local(send);await m.snapshot({unit:"usd",daily:0,monthly:5000000});
 assert.equal((await m.request("Voice","",opts)).status,402);
 assert.equal((await create(async()=>{throw Error()},undefined,send).request("Voice","",opts)).status,402);
 assert.equal(hits,0);
});
test("errors release holds, missing usage stays reserved",async()=>{
 const m=local(()=>new Response(null,{status:403}));
 await m.request("Voice","",opts);assert.equal((await m.snapshot()).today,0);
 const n=local(()=>Response.json({}));
 await n.request("Voice","",opts);assert.equal((await n.snapshot()).day.Voice.uncertain,1);
});
test("recent conversation plus related older entry only",()=>{
 const older=[{content:"hockey season opener"},{content:"unrelated topic"}];
 const history=older.concat(Array(8).fill({content:"recent"}));
 const result=context(history,[{words:"hockey season"}]);
 assert.equal(result.length,9);assert.match(result[0].content,/hockey/);
 assert.equal(context(history,[{words:"hockey"}]).length,8);
});
test("keep guests, answers, direct questions and host turns out of filter",async()=>{
 const room={social:{},history:[]};
 for(const words of ["blue","Eren tell us something about that","how did that happen last night","really?"])assert.equal(await skip(room,[{words}]),false);
 assert.equal(await skip(room,[{words:"long story that i really like",isVeri:true}]),false);
 assert(await skip(room,[{words:"uh..."}]));
 room.openQuestion={};assert.equal(await skip(room,[{words:"the first time I met Veri"}]),false);
});
test("group classifier accepts conversation and filters only explicit SKIP",async t=>{
 const room={social:{},history:[],ch:{members:new Set()},selection:{model:"gpt-6.3-astra"}};
 room.ch.members.filter=()=>({size:3});
 let content="JOIN";
 t.mock.method(require("./meter.cjs"),"request",async()=>Response.json({choices:[{message:{content}}]}));
 const check=()=>skip(room,[{words:"Legal put that in my DMs"}],new AbortController().signal);
 assert.equal(await check(),false);content="SKIP";assert(await check());
});
test("ignore small HUD changes",()=>{
 const a=Buffer.alloc(144),b=Buffer.alloc(144);
 b.fill(200,0,10);assert(!changed(a,b));b.fill(200);assert(changed(a,b));
});
test("token caps include cached input and count reasoning once, blank monthly cap stays off",async()=>{
 const m=local(response);
 await m.snapshot({unit:"tokens",daily:count(body).tokens,monthly:null});
 assert((await m.request("Voice","",opts)).ok);
 const s=await m.snapshot();
 assert.equal(s.today,110);assert.equal(s.monthly,null);
 assert.equal((await m.request("Voice","",opts)).status,402);
 assert(!render(s,"day").embeds[0].description.includes("$"));
});
test("tight token budget sends exactly one compact VC reply and preserves latest guest",async()=>{
 const sent=[];
 const m=local(async(_,opts)=>{sent.push(JSON.parse(opts.body));return response()});
 await m.snapshot({unit:"tokens",daily:2500,monthly:null});
 const messages=[{role:"system",content:"roster".repeat(5000)},{role:"user",content:"guest answer"}];
 const opts={body:JSON.stringify({...body,messages,reasoning_effort:"low"})};
 assert((await m.request("Voice","",opts)).ok);
 assert.equal(sent.length,1);assert.equal(sent[0].messages.at(-1).content,"guest answer");
 assert.equal(sent[0].reasoning_effort,"low");
 assert.equal((await m.snapshot()).today,110);
 await m.snapshot({daily:110,monthly:null});
 assert.equal((await m.request("Voice","",opts)).budgetReason,"cap exhausted");
 assert.equal(sent.length,1);
});
test("storage failure is distinct from cap and no call can bypass it",async()=>{
 const m=create(async()=>{throw Error()});
 assert.equal((await m.request("Voice","",opts)).budgetReason,"meter unavailable");
});
test("migrate existing usage once to USD 25 per day, retaining holds and future edits",async()=>{
 const state={daily:20000,monthly:null,unit:"tokens",days:{"2026-12-28":{Voice:{cost:95000,tokens:11569,input:2713,output:16,uncertain:1}}}};
 const m=create(fn=>Promise.resolve(fn(state)),()=>new Date("2026-12-28T16:00Z"));
 const s=await m.snapshot();
 assert.equal(s.unit,"usd");assert.equal(s.daily,25000000);assert.equal(s.monthly,null);
 assert.equal(s.today,95000);assert.equal(s.day.Voice.heldTokens,8840);
 const panel=render(s,"day").embeds[0].description;
 assert.match(panel,/2,729 reported tokens · 8,840 reserved/);
 await m.snapshot({daily:1000000,monthly:null});
 assert.equal((await m.snapshot()).daily,1000000);
});
