"use strict";
function linkRequest(words,previous,now=Date.now()){
 const q=words.trim().replace(/[?.!]+$/,"").replace(/^(?:hey[ ,]+)?(?:daddy )?(?:eren|aaron|erin)[ ,:]+/i,"")
   .replace(/^(?:(?:can|could|would|will) (?:you|i|we) |please |(?:i|we) (?:want|need) )+/i,"")
   .replace(/(?:[, ]+please| (?:in|into|to) (?:the )?(?:call(?:'s)? )?(?:side )?(?:chat|channel)| (?:for me|for us))$/i,"").trim();
 const hit=q.match(/^(?:(?:post|share|send|paste|give|drop|find|get|have|grab|put|what's|what is)(?: me| us)? )?(?:(?:a|the|that|those|your|its|an) )?(?:official )?(?:links?|urls?|sources?)(?: (?:to|for|of))?(?: (.+))?$/i)
  || q.match(/^(?:post|share|send|paste|give|drop|find|get|have|grab|put)(?: me| us)? (?:a |the )?(.+?) (?:links?|urls?)$/i);
 if(!hit && (!/\bchat\b/i.test(words) || !/^(?:drop|post|send|paste|put|share) (?:it|that)$/i.test(q)))return;
 const topic=hit?.[1]?.trim().replace(/^(?:me|us) (?:to )?(?:the )?/i,"");
 if(!topic || /^(?:it|that|this|again|here|me|us|me that|me to that|to it|that one)$/i.test(topic)){
   if(!previous || now-previous.at>10*60000)return {clarify:true};
   return {links:previous.links};
 }
 if(/^(?:mod ?board(?:ing)?|mod ?hq)(?: hq)?$/i.test(topic))return {links:["https://modboard.ing/"]};
 if(topic.length>145 || /@|https?:|[a-z0-9_-]{28,}|\b(?:our|my|private|password|secret|token|meeting|notes|modboard(?:ing)?|webhook|invite|dashboard|keys?)\b/i.test(topic))return {clarify:true};
 return {query:"Find the official public page for "+topic+". Cite the direct official URL first."};
}
module.exports={linkRequest};
