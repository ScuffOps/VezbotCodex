const {Partner}=require("./partner.cjs");
const assert=require("node:assert/strict");
const p=new Partner(0);
assert.equal(new Partner(0).route([{words:"think this through",isVeri:true}],true,50000).effort,"medium");
assert.equal(new Partner(0).route([{words:"think this through",isVeri:false}],true,50000).effort,"low");
const turn=(words,t=50000,allowed=true)=>p.route([{words}],allowed,t);
assert.equal(turn("hey",500).idea,false);
assert.equal(turn("hey").effort,"low");
for(const phrase of ["hear me out","bounce some ideas off me","be brutally honest","what am I forgetting","who do you agree with","okay what did we decide"]) {
  assert.equal(new Partner(0).route([{words:phrase}],true,50000).effort,"low");
}
assert.equal(turn("let's plan").effort,"low");
assert.equal(turn("the second one").effort,"low");
assert.equal(turn("back to the game").effort,"low");
assert.equal(turn("just let me vent").idea,false);
assert.equal(turn("should we").effort,"low");
assert.equal(turn("I'm overwhelmed").idea,false);
assert.equal(turn("hey",200000,false).idea,false);
assert.equal(turn("hey",200000).idea,true);
p.delivered(200000);
assert.equal(turn("hey",600000).idea,false);
assert.equal(turn("hey",680000).idea,true);
