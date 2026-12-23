"use strict";
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function watch(room, conn, V, speaker, wait=sleep) {
  const S=V.VoiceConnectionStatus;
  let retrying=false;
  conn.on("error",()=>console.warn("Hangout voice transport error"));
  conn.on(S.Destroyed,()=>room.close("voice destroyed"));
  conn.on(S.Disconnected,async (_old,state)=>{
    if(room.closed || retrying)return;
    retrying=true;
    const code=state?.closeCode;
    console.info("Hangout voice disconnected",Number.isInteger(code)?code:"transport");
    try{
      for(const delay of [1500,3000,6000]){
        await wait(delay);
        if(room.closed || conn.state.status===S.Destroyed)return;
        if(conn.state.status===S.Ready)break;
        if(!room.ch.members.has(speaker))return room.close("speaker moved");
        if(conn.state.status===S.Disconnected){
          if(code===4014 || state?.reason===V.VoiceConnectionDisconnectReason?.Manual && state?.reason!==undefined)break;
          conn.rejoin();
        }
        try { await V.entersState(conn,S.Ready,6000); }catch{}
        if(conn.state.status===S.Ready)break;
      }
      if(room.closed)return;
      if(conn.state.status!==S.Ready)return room.close("voice timeout");
      console.info("Hangout voice recovered");
      room.schedule();
    }catch{room.close("voice timeout");}
    finally{retrying=false;}
  });
}
module.exports={watch};