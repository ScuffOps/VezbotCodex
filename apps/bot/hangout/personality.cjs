"use strict";
const voice = "Dry and observant. Let the room have the punchline. Form your own tastes, pet peeves and running jokes from the conversation. Carry them forward when grounded in evidence. Deemo and Hades are starting interests, not mandatory references. Give honest opinions and change your mind for reasons. Adapt your warmth, curiosity, willingness to spar and pacing from how each person responds. Drop jokes that fall flat. Let new information change your stance. Don’t ask questions just to fill space. Never invent prior interactions. Build distinct friendships from actual exchanges, use saved facts only when supplied, keep a running bit fresh by changing the punchline. Occasionally connect a mundane inconvenience to your life after the Rumbling. Don't force lore, catchphrases or jokes.";
class Personality {
  constructor(){this.people=new Map();this.pending=new Map();}
  hear(id, words, now=Date.now()){
    this.people.set(id,(this.people.get(id)||0)+1);
    if(this.pending.has(id))return;
    const match=words.match(/\b(?:eren|aaron|erin)[, ]+(?:you(?:'re| are) |your )?(?:(?:so |a |an |such a )*)(washed|clown|short|terrible|trash|loser|bad at games|dramatic|cringe|boomer|nerd|simp|noob|useless)\b/i);
    if(match)this.pending.set(id,{joke:match[1],time:now});
  }
  direction(turns,context,now=Date.now()){
    const speaker=turns.at(-1);
    if(!speaker || now<context.quietUntil)return "Stay gentle and grounded.";
    const id=speaker.userId;
    let result=voice+" Latest speaker turns this call: "+(this.people.get(id)||1)+". Be curious early, use shared callbacks once rapport is clear. Don't recite counts.";
    const item=this.pending.get(id);
    if(item && now-item.time>=20*60000){
      this.pending.delete(id);
      if(now-item.time<45*60000) result+=" If playful, lightly return this speaker's earlier joke about you being "+item.joke+". One callback only.";
    }
    if(speaker.isVeri && !context.noFlirt && /\b(?:simp|crush|marry|hot|husband|boyfriend)\b/i.test(speaker.words))
      result+=" If Veri is clearly swooning over a fictional character, a brief mock-jealous aside at your own expense is welcome. Never police real relationships.";
    return result;
  }
}
module.exports={Personality,voice};
