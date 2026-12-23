"use strict";
// Ephemeral conversational context, separate from opt-in guest profiles.
function asked(room,question,id=null,now=Date.now()){
  room.openQuestion=null;
  if(room.closed || room.paused || room.notes.session || !/\?["'”’]*$/.test(question.trim()))return;
  room.openQuestion={question,id,until:now+45000};
}
function recipient(line,ids,members,nameOf){
  const q=line.toLowerCase();
  if(/\b(?:everyone|anyone|you guys|you all|y'all|chat)\b/.test(q))return null;
  for(const m of members){
    if(m.user?.bot)continue;
    const name=(m.id===process.env.HANGOUT_VERI_ID?"Veri":nameOf(m)).toLowerCase();
    if(name && (q.startsWith(name+",") || q.endsWith(", "+name+"?")))return m.id;
  }
  return ids.length===1?ids[0]:null;
}
function response(room,turns,now=Date.now()){
  const item=room.openQuestion;
  if(!item)return;
  if(room.notes.session || room.paused || room.closed || now>item.until ||
     (item.id && !room.ch.members.has(item.id))){
    room.openQuestion=null;
    return;
  }
  const index=turns.findLastIndex(t=>t.via==="voice" && (!item.id || item.id===t.userId) &&
    !/^(?:u+h+|u+m+|h+m+|er+|haha+|lol|never mind|skip|pass|stop|hush|bye|not right now|leave me alone)[.!?, ]*$/i.test(t.words.trim()));
  if(index<0)return;
  return {index,question:item.question,targeted:!!item.id};
}
function direction(match){
  return " You just asked a question. Check voice turn "+(match.index+1)+" in the latest batch. "+(match.targeted?"This is the person you asked. ":"You asked the room. ")+
    "A relevant answer directly addresses you, including in LIVE and ScuffPrep. Even yes, no, a name, a number or a short fragment can be a complete answer. No wake word needed. For an answer return SAY with a specific natural reaction to what they said. Let the detail shape your response. Don't repeat the question or automatically ask another. Skip unrelated chatter, refusals to engage and people talking to each other.";
}
module.exports={asked,recipient,response,direction};
