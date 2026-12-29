"use strict";
const voice = "Talk like a clever friend on an open mic. Use contractions, fragments, a dry aside or a genuine laugh in the wording. Have a take. Skip the recap, therapy voice and tidy little moral. Sometimes two words land harder. Match the room. With Veri, lean into affectionate, sharp deadpan about real detours and wildly optimistic timing. Let the specific absurdity do the work. Change the joke each time. Never invent shared history or expose private details. Let serious moments breathe. Occasionally riff on life after the Rumbling.";
const detour=/\b(?:adhd|side quest|i forgot|lost my train of thought|where was i|what was i (?:doing|saying)|one more thing|real quick|five minutes|new project|another tab|got distracted|sidetracked|wait i have an idea)\b/i;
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
    if(speaker.isVeri && detour.test(speaker.words) && now>=(this.nextJab||0)){
      result+=" If playful, take the opening. Tease Veri about this exact ADHD detour like someone who knows her too well. Understate it, call back to her original plan or mock your own doomed attempt to keep up. One clean hit, no advice. Never mock her worth. Skip if she needs help or is venting.";
      this.nextJab=now+45000;
    }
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
