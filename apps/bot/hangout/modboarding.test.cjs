const test=require("node:test"),assert=require("node:assert/strict"),hq=require("./modboarding.cjs");
test("private only for host alone",()=>{
 process.env.HANGOUT_VERI_ID="host";
 const r={ch:{members:new Map([["host",{}],["bot",{}]]),client:{user:{id:"bot"}}},modes:{prep:true},notes:{}};
 assert(hq.privateRoom(r,"host"));
 assert(!hq.privateRoom(r,"guest"));
 r.ch.members.set("guest",{});assert(!hq.privateRoom(r,"host"));
 r.ch.members.delete("guest");r.modes.prep=false;assert(!hq.privateRoom(r,"host"));
});
test("routes scoped HQ requests",()=>{
 for(const [w,k] of [["Who's on duty?","duty"],["Modboarding checklist","prep"],["Modboarding calendar tomorrow","schedule"],["Mix It Up commands","commands"],["what is modboarding","help"]])assert.equal(hq.intent(w),k);
 assert.equal(hq.intent("next stream"),undefined);
 assert(!hq.describe("duty",{items:[{name:"test",status:"break"}]},"").includes("test"));
 assert(hq.describe("commands",{items:["!cats","!dogs"]},"modboarding commands for cats").includes("!cats"));
});
