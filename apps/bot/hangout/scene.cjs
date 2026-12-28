"use strict";
const {execFile}=require("node:child_process");
function sample(url){
 if(!/^data:image\/jpeg;base64,/.test(url))return null;
 return new Promise(resolve=>{
  const p=execFile("ffmpeg",["-hide_banner","-loglevel","error","-f","mjpeg","-i","pipe:0","-frames:v","1","-vf","scale=16:9,format=gray","-f","rawvideo","pipe:1"],{encoding:"buffer",timeout:1800,maxBuffer:65536},(err,out)=>resolve(!err&&out.length===144?out:null));
  p.stdin?.on("error",()=>{});
  p.stdin?.end(Buffer.from(url.split(",")[1],"base64"));
 });
}
function changed(a,b){
 if(!a||!b)return true;
 return a.reduce((n,x,i)=>n+(Math.abs(x-b[i])>=24),0)>=22;
}
module.exports={sample,changed};
