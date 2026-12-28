const test=require('node:test'),assert=require('node:assert/strict');
process.env.HANGOUT_NICKNAMES=JSON.stringify({TestHandle:"Test"});
const {nameOf,short,lookup,search}=require("./conversation.cjs");
test("guild nickname fallback and handle shortening",()=>{
 assert.equal(nameOf({user:{username:"testhandle"},displayName:"TestHandle"}),"Test");
 assert.equal(nameOf({nickname:"Fox",displayName:"Streamer"}),"Fox");
 assert.equal(short("Hey TESTHANDLE, TestHandleX"),"Hey Test, TestHandleX");
});
test("search routing",()=>{
 const host=words=>lookup({isVeri:true,words});
 assert.equal(host("Eren, can you search the web for Deemo music?").query,"Deemo music?");
 assert(host("What's in the latest Valorant patch notes?"));
 assert(!host("what are you doing today?"));
 assert(!host("can you search the web?"));
 assert(!lookup({words:"look up something"}));
 assert(lookup({words:"Eren, google Deemo"}));
 assert(host("look up my password").blocked);
});
test("spoken answer separated from sources and uncited results rejected",async t=>{
 const annotations=[{type:"url_citation",url:"https://example.org/"}];
 t.mock.method(require("./meter.cjs"),"request",(_,url,options)=>fetch(url,options));
 t.mock.method(global,"fetch",async(url,req)=>{
   assert.equal(JSON.parse(req.body).input,"news");
   return {ok:true,json:async()=>({output:[{type:"web_search_call",status:"completed"},{type:"message",content:[{type:"output_text",text:"Answer. ([Example](https://example.org/))",annotations}]}]})};
 });
 const signal=new AbortController().signal;
 assert.deepEqual(await search("news",signal),{answer:"Answer.",links:["https://example.org/"]});
 annotations.pop();await assert.rejects(search("news",signal));
});
test("one icebreaker per active guest and no repeat after rejoin",async()=>{
 const topics=new Set(),spoken=[];
 const generations=["maps|Which map did you like?", "maps|Which map was fun?", "music|Which song did you pick?", "SKIP"];
 const db={hangoutProfile:{findUnique:async()=>null},$executeRawUnsafe:async()=>{},$executeRaw:async(_,key)=>{if(topics.has(key))return 0;topics.add(key);return 1}};
 const module={exports:{}};
 const src=require("node:fs").readFileSync(require.resolve("./icebreakers.cjs"),"utf8");
 new Function("require","module",src)(id=>id==="@vezbot/database"?{prisma:db}:["node:crypto","./conversation.cjs","./followup.cjs"].includes(id)?require(id):{compose:async()=>generations.shift(),minute:60000,CallContext:class{quietUntil=0;due(){}}},module);
 const guest={id:"123",user:{username:"TestHandle"},voice:{}};
 const room={ch:{guild:{id:"g"},members:new Map([[guest.id,guest]])},player:{state:{status:"idle"}},pending:[],notes:{},feeds:new Map(),answer:async q=>spoken.push(q)};
 for(let i=0;i<4;i++){
   const inst=new module.exports.Icebreakers(room);clearInterval(inst.timer);
   inst.recent.set("123","games and music");inst.lastSpeaker.set("123",Date.now());inst.idleSince=1;
   for(let j=0;j<2;j++){inst.next=0;await inst.ask();}
 }
 const {response}=require("./followup.cjs");
 assert.equal(response(room,[{via:"voice",userId:"other",words:"Huh?"}]),undefined);
 assert.equal(response(room,[{via:"voice",userId:"123",words:"Deemo."}]).question,spoken.at(-1));
 assert.equal(spoken.length,2);assert.equal(new Set(spoken).size,2);
 assert(spoken.every(q=>q.startsWith("Test, ")));
});
test("uncertainty triggers public search without leaking context",()=>{
 const {publicQuestion,needsSearch}=require("./conversation.cjs");
 const host=words=>publicQuestion({isVeri:true,words});
 assert.equal(host("Eren, do you know who composed Deemo?").query,"who composed Deemo?");
 assert(needsSearch("SEARCH"));assert(needsSearch("SAY I'm not sure who composed that."));
 assert(!needsSearch("SAY The capital is Paris."));
 assert(!needsSearch("SKIP"));assert(!needsSearch("SEARCH rewrite this query"));
 for(const q of ["Where does TestHandle live?","What was our meeting about?","What do you think?","Who was that?","What is my password?","What is the latest news? don't search"])assert(!host(q),q);
 assert(!publicQuestion({words:"Who composed Deemo?"}));
 assert(publicQuestion({words:"Eren, who composed Deemo?"}));
});
test("live search capability, conversational requests, and followups",()=>{
 const {searchCue,needsSearch}=require("./conversation.cjs");
 const t=words=>({isVeri:true,words});
 assert.equal(searchCue(t("Eren, do you have a live search tool?")),"capability");
 assert.equal(searchCue(t("can you check that?")),"retry");
 assert.equal(searchCue(t("Can you search the web for twitch news?")),undefined);
 assert.equal(lookup(t("Eren, any idea when Deemo comes out?")).query,"when Deemo comes out?");
 assert(lookup(t("So, do you know the latest patch notes?"))||lookup(t("So, do you know what the latest patch notes are?")));
 assert(lookup(t("Do a live web search for OBS updates")));
 assert(needsSearch("SAY I don't have a live search tool."));
 assert(!lookup(t("any idea what my password is?")));
});