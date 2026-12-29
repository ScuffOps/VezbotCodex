const test=require("node:test"),assert=require("node:assert/strict");
const {Personality}=require("./personality.cjs");
test("Veri gets situational jabs, spaced out and suppressed during serious moments",()=>{
 const p=new Personality();
 const ask=(isVeri,t,quietUntil=0)=>p.direction([{isVeri,userId:"v",words:"wait I have an idea"}],{quietUntil},t);
 assert(!ask(false,100).includes("exact ADHD detour"));
 assert(!ask(true,200,500).includes("ADHD"));
 assert.match(ask(true,600),/exact ADHD detour/);
 assert(!ask(true,800).includes("exact ADHD detour"));
 assert.match(ask(true,50000),/exact ADHD detour/);
});
