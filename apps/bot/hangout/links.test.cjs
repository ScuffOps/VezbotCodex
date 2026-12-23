const test=require("node:test"),assert=require("node:assert/strict");
const {linkRequest}=require("./links.cjs");
test("voice link requests reuse only fresh sources",()=>{
 const last={links:["https://example.org/"],at:1};
 for(const q of ["Eren, can you send me the link?","drop it in the call's side chat","please post that link in chat","Can I get a link to that?"])
   assert.deepEqual(linkRequest(q,last,500).links,last.links,q);
 assert(linkRequest("send the link",last,700000).clarify);
 assert.equal(linkRequest("post it",last),undefined);
 assert.equal(linkRequest("I linked the game"),undefined);
 assert.equal(linkRequest("Eren, give me the Modboarding link").links[0],"https://modboard.ing/");
 assert(linkRequest("send me a link to OBS Studio").query.includes("OBS Studio"));
 assert(linkRequest("send the link to my private dashboard").clarify);
});