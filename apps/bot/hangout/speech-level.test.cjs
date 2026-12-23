const {test}=require("node:test"),assert=require("node:assert/strict");
const {levelSpeech}=require("./speech-level.cjs");
async function run(parts){
 const out=[];
 for await(const frame of levelSpeech(parts))out.push(frame);
 return Buffer.concat(out);
}
const tone=amp=>Buffer.from(Int16Array.from({length:24000},(_,i)=>Math.round(Math.sin(i*Math.PI/60)*amp)).buffer);
test("preserves silence and duration across uneven packets",async()=>{
 const b=Buffer.concat([Buffer.alloc(3000),tone(8000),Buffer.alloc(72)]);
 const out=await run([b.subarray(0,1),b.subarray(1,7211),b.subarray(7211)]);
 assert.deepEqual(out,await run([b]));assert.equal(out.length,b.length);
 assert.deepEqual(out.subarray(0,3000),Buffer.alloc(3000));
});
test("levels quiet and loud lines, limits peaks",async()=>{
 for(const a of [3000,24000]){
 const b=await run([tone(a)]);
 assert(Math.abs(b.readInt16LE(60)-6930)<10);
 }
 const b=await run([tone(3000),tone(32767)]);
 for(let i=0;i<b.length;i+=2)assert(Math.abs(b.readInt16LE(i))<=27000);
});