const test=require("node:test");
const assert=require("node:assert/strict");
const {captions}=require("../scuffcast/media.cjs");
const workflow=require("../../../docs/ScuffCast-Studio.json");
test("Caption separators and timestamps",()=>{
 const segments=[{start:0,end:63.51,text:"Line one"}];
 assert.match(captions(segments),/00:01:03,510/);
 assert.match(captions(segments,true),/^WEBVTT[\s\S]+00:01:03\.510/);
});
test("Workflow uses only credentials for the receiving host",()=>{
 const hosts={"vezbotcodex.railway.internal:8080":"SCbridge00000001","www.googleapis.com":"SCgdrive00000001","api.postiz.com":"SCpostiz00000001"};
 assert.equal(workflow.active,false);
 for(const n of workflow.nodes.filter(n=>n.type.endsWith("httpRequest"))){
  const host=n.parameters.url.split("/")[2];
  assert.ok(hosts[host]);
  assert.equal(Object.values(n.credentials)[0].id,hosts[host]);
 }
});
test("Submission waits for approval, checks media and confirms receipts",()=>{
 const nodes=workflow.nodes;
 const walk=start=>{const names=[];let next=start;while(next&&names.length<nodes.length){names.push(next);next=workflow.connections[next]?.main[0][0].node}return names};
 const a=walk("Check approvals");
 assert.ok(a.includes("Take approved copy")&&a.indexOf("Take approved copy")<a.indexOf("Submit to Postiz"));
 assert.ok(a.includes("Reject modified media")&&a.indexOf("Reject modified media")<a.indexOf("Send video to Postiz"));
 assert.equal(a.at(-1),"Mark submitted");
 assert.ok(!walk("Every five minutes").includes("Submit to Postiz"));
});
