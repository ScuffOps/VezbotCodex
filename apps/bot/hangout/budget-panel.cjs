"use strict";
const meter=require("./meter.cjs");
const usd=n=>"$"+(n/1e6).toFixed(3);
const fmt=n=>(n||0).toLocaleString("en-US");
function render(s,period){
 const tokens=s.unit==="tokens",format=tokens?fmt:usd;
 const amount=r=>tokens?(r.tokens??((r.input||0)+(r.output||0))):r.cost||0;
 const rows=Object.entries(s[period]).sort((a,b)=>amount(b[1])-amount(a[1]));
 const total=k=>rows.reduce((n,[,r])=>n+(r[k]||0),0);
 const paused=s.today>=s.daily||(s.monthly!==null&&s.mtd>=s.monthly);
 const lines=rows.map(([name,r])=>"**"+name+"**  "+format(amount(r))+" · "+fmt(r.calls)+" calls · "+fmt(r.input)+" in / "+fmt(r.output)+" out");
 const button=(custom_id,label,style=2)=>({type:2,style,custom_id,label});
 return {embeds:[{title:"Daddy Eren   /   OpenAI usage",color:paused?0x9F003E:0x536fc9,
 description:(paused?"**Paused**\n":"")+"Today   "+format(s.today)+" / "+format(s.daily)+"\nMonth   "+format(s.mtd)+" / "+(s.monthly===null?"uncapped":format(s.monthly))+
 "\n\n**"+(period==="day"?"Today":"This month")+(tokens?" · tokens":" · estimated USD")+"**\n"+(lines.join("\n")||"No requests yet.")+
 "\n\n"+fmt(total("input")+total("output"))+" reported tokens · "+fmt(total("heldTokens"))+" reserved or unconfirmed\n"+fmt(total("cached"))+" cached input · "+fmt(total("reasoning"))+" reasoning (included)\n"+fmt(total("blocked"))+" blocked · "+fmt(total("uncertain"))+" pending or unconfirmed · "+fmt(total("errors"))+" HTTP errors",
 footer:{text:"Since "+s.start+" · Pacific resets · Reservations can block calls before the cap. Excludes ElevenLabs."}}],
 components:[{type:1,components:[button("day","Today",period==="day"?1:2),button("month","Month",period==="month"?1:2),button("refresh","Refresh"),button("limits","Edit caps")]}]};
}
async function panel(i,content){
 await i.deferReply({ephemeral:true});
 let period="day";
 const update=async limits=>i.editReply({content,...render(await meter.snapshot(limits),period)});
 const msg=await update().catch(()=>null);
 if(!msg)return i.editReply({content:"Usage database unavailable. Paid calls are paused until it recovers."});
 const collector=msg.createMessageComponentCollector({time:300000,filter:b=>b.user.id===i.user.id});
 collector.on("collect",async b=>{
  try{
   if(b.customId==="limits"){
    const id="budget-"+b.id;
    const current=await meter.snapshot();
    const tokens=current.unit==="tokens",unit=tokens?"tokens":"USD";
    await b.showModal({title:"Eren · "+unit+" caps (0 pauses)",custom_id:id,components:["daily","monthly"].map(k=>({type:1,components:[{type:4,label:k+" "+unit+(k==="monthly"?" (blank = off)":""),style:1,custom_id:k,required:k==="daily",value:current[k]===null?"":String(current[k]/(tokens?1:1e6)),max_length:10}]}))});
    const sub=await b.awaitModalSubmit({time:90000,filter:x=>x.customId===id&&x.user.id===i.user.id}).catch(()=>null);
    if(!sub)return;
    const values=["daily","monthly"].map(k=>sub.fields.getTextInputValue(k).trim());
    if(values.some((v,j)=>!(j===1&&!v)&&!(tokens?/^\d{1,10}$/:/^\d{1,6}(?:\.\d{1,2})?$/).test(v)))return await sub.reply({ephemeral:true,content:"Enter a daily cap and an optional monthly cap in "+unit+"."});
    await sub.deferUpdate();
    const scale=tokens?1:1e6;
    await update({unit:current.unit,daily:Math.round(+values[0]*scale),monthly:values[1]?Math.round(+values[1]*scale):null});
   }else{
    await b.deferUpdate();
    if(["day","month"].includes(b.customId))period=b.customId;
    await update();
   }
  }catch{await i.followUp({ephemeral:true,content:"Couldn’t confirm that change. Refresh to check."}).catch(()=>{})}
 });
 collector.on("end",()=>i.editReply({components:[]}).catch(()=>{}));
}
module.exports={panel,render};
