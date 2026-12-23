const test=require("node:test"),assert=require("node:assert/strict");
const {relevant,flow,repeat}=require("./flow.cjs");
test("older relevant fact wins over recent unrelated facts",()=>{
 const facts=["Hockey season starts in fall","Painting","Bass","Drums"];
 assert.equal(relevant(facts,"How was hockey?")[0],facts[0]);
});
test("recognize repeated jokes and back off after questions",()=>{
 const line="These side quests deserve their own budget committee";
 const history=[{role:"assistant",content:line+"?"}];
 assert(repeat(line,history));assert(!repeat("Sure",history));
 assert.match(flow(history,[{speaker:"A"},{speaker:"B"}]),/Multiple people/);
 assert.match(flow(history,[]),/react to their answer/);
});