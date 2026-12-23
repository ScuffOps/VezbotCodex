"use strict";
class Producer {
  constructor(now=Date.now()){
    this.start=now;this.marks=[];this.ideas=[];this.done=new Set();this.samples=[];
    this.items=["OBS","tracking","audio","alerts","announcement","water"];
  }
  mark(label,now=Date.now()){
    if(this.marks.length && now-this.marks.at(-1).at<30000)return;
    this.marks.push({at:now,label,id:require("node:crypto").randomUUID()});
    this.marks=this.marks.slice(-30);
  }
  chat(raw,now=Date.now()){
    const meta=raw.match(/^EREN2\|(\d{1,9}|\$usertotalchatmessagessent)\|(\d{1,8}|\$userhours)\|([^|\r\n]{0,110})\r?\n([\s\S]*)$/);
    let priority=0;
    if(meta){
      raw=meta[4];
      if(!meta[3].startsWith("$"))this.game=meta[3];
      if(+meta[1]<=1 || +meta[2]>=10)priority=2;
    }
    const line=raw.replace(/\s+/g," ").trim();
    if(!line || line.length>200 || /^[!/$]/.test(line) || /https?:|www\.|@|\d{6}|(.)\1{6}|\b(spoilers?|you (should|need to)|go (left|right)|press [a-z]|the ending|backseat)\b/i.test(line))return;
    const hype=/\b(lmao+|lol+|clip (that|it)|rofl|hahaha+|pog+)\b/i.test(line);
    this.samples=this.samples.filter(x=>now-x.at<18000).slice(-30);
    this.samples.push({at:now,hype});
    if(this.samples.filter(x=>x.hype).length>=3){this.mark("Chat reaction spike",now);this.samples=[];}
    return {line,priority:priority+(/\?|^eren\b/i.test(line)?3:0),at:now};
  }
  observe(words,now=Date.now()){
    if(/\bclip (that|it)|mark that moment/i.test(words))this.mark("Veri flagged a moment",now);
    const idea=words.match(/\b(?:park (?:this |that )?idea|save (?:this |that )?idea|parking lot)[:, ]+(.+)/i);
    if(idea)this.ideas=[...this.ideas,idea[1].slice(0,180)].slice(-10);
    if(/\breset checklist\b/i.test(words))this.done.clear();
    for(const item of this.items)if(new RegExp("\\b"+item+" (?:done|checked|ready|complete)\\b","i").test(words) && !/\b(?:not|isn't|isn’t)\b|\?/.test(words))this.done.add(item);
    if(/\breal quick\b/i.test(words))this.quick??=now;
    if(this.quick && /\b(?:i'm back|i’m back|i am back|task complete|all done)\b/i.test(words)){
      this.duration=Math.round((now-this.quick)/1000);this.quick=null;
    }
  }
  data(now=Date.now()){
    return {minutesInCall:Math.floor((now-this.start)/60000),lastRealQuickSeconds:this.duration,
      goalMinutes:this.goalAt?Math.floor((now-this.goalAt)/60000):undefined,
      unchecked:this.items.filter(x=>!this.done.has(x)),parkedIdeas:this.ideas,clipCandidates:this.marks.length};
  }
  report(){
    return this.marks.map(x=>new Date(x.at).toISOString()+"  "+x.label+(x.thread?" ✓":"")).join("\n") || "No clip candidates yet.";
  }
}
module.exports={Producer};
