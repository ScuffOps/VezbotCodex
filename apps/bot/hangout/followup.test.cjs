const test=require("node:test"),assert=require("node:assert/strict");
const {asked,response,recipient,direction}=require("./followup.cjs");
const room=()=>({notes:{},ch:{members:new Set(["a","b"])}});
const turn=(words,userId="a",via="voice")=>({words,userId,via});
test("short answers work without a profile or wake word across call modes",()=>{
 for(const modes of [{live:true},{prep:true},{}]){
  const r={...room(),modes};
  asked(r,"Legal, what position?", "a",0);
  assert.equal(response(r,[turn("wow","b")],50),undefined);
  for(const s of ["Goalie.","No.","Two","Yes!"]){
   const result=response(r,[turn(s),turn("wait","b")],500);
   assert.equal(result.index,0);assert.match(direction(result),/turn 1/);
  }
  asked(r,"Goalie makes sense.",null,510);
  assert.equal(response(r,[turn("yes")],520),undefined);
 }
});
test("ignore opt outs, filler, side chat, expired, departed and notes",()=>{
 const r=room();asked(r,"Ready?","a",0);
 for(const t of [turn("um"),turn("pass"),turn("yes","a","chat")])assert.equal(response(r,[t],20),undefined);
 assert.equal(response(r,[turn("yes")],45001),undefined);
 for(const change of [()=>r.notes.session=true,()=>{r.notes.session=false;r.ch.members.clear()}]){
   asked(r,"Ready?","a",0);change();assert.equal(response(r,[turn("yes")],20),undefined);
 }
});
test("honor named addressee over previous speaker and allow group answers",()=>{
 const members=[{id:"b",name:"Rex"}];
 assert.equal(recipient("Rex, how did it go?",["a"],members,m=>m.name),"b");
 const r=room();asked(r,"Anyone play hockey?",null,0);
 assert.equal(response(r,[turn("I do","b")],50).targeted,false);
});