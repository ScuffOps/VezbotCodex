"use strict";
const meter=require("./meter.cjs");
const usd=n=>"$"+(n/1e6).toFixed(3);
const fmt=n=>(n||0).toLocaleString("en-US");
function render(s,period){
 const rows=Object.entries(s[period]).sort((a,b)=>(b[1].cost||0)-(a[1].cost||0));
 const total=k=>rows.reduce((n,[,r])=>n+(r[k]||0),0);
 const paused=s.today>=s.daily||s.mtd>=s.monthly;
 const lines=rows.map(([name,r])=>"**"+name+"**  "+usd(r.cost||0)+" · "+fmt(r.calls)+" calls · "+fmt(r.input)+" in / "+fmt(r.output)+" out");
 const button=(custom_id,label,style=2)=>({type:2,style,custom_id,label});
 return {embeds:[{title:"Daddy Eren   /   OpenAI usage",color:paused?0x9F003E:0x536fc9,
 description:(paused?"**Paused**\n":"")+"Today   "+usd(s.today)+" / "+usd(s.daily)+"\nMonth   "+usd(s.mtd)+" / "+usd(s.monthly)+
 "\n\n**"+(period==="day"?"Today":"This month")+" · estimated USD**\n"+(lines.join("\n")||"No requests yet.")+
 "\n\n"+fmt(total("cached"))+" cached input · "+fmt(total("reasoning"))+" reasoning (included)\n"+fmt(total("blocked"))+" blocked · "+fmt(total("uncertain"))+" pending or unconfirmed · "+fmt(total("errors"))+" HTTP errors",
 footer:{text:"Since "+s.start+" · Pacific resets · Reservations can block calls before the cap. Includes cache-write allowance. Excludes ElevenLabs."}}],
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
    await b.showModal({title:"Eren · USD caps (0 pauses)",custom_id:id,components:["daily","monthly"].map(k=>({type:1,components:[{type:4,label:k+" USD",style:1,custom_id:k,required:true,max_length:9}]}))});
    const sub=await b.awaitModalSubmit({time:90000,filter:x=>x.customId===id&&x.user.id===i.user.id}).catch(()=>null);
    if(!sub)return;
    const values=["daily","monthly"].map(k=>sub.fields.getTextInputValue(k).trim());
    if(values.some(v=>!/^\d{1,6}(?:\.\d{1,2})?$/.test(v)))return await sub.reply({ephemeral:true,content:"Enter both amounts in dollars, e.g. 5.00."});
    await sub.deferUpdate();
    await update({daily:Math.round(+values[0]*1e6),monthly:Math.round(+values[1]*1e6)});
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
