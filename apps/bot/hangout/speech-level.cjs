"use strict";
// Mono signed 16-bit little-endian, 24 kHz. Measure fixed 60 ms windows,
// independent of fetch packet sizes. Preserve pauses and avoid boosting hiss.
const bytes=1440*2;
class SpeechLevel {
  process(pcm){
    let energy=0;
    const n=pcm.length/2;
    for(let i=0;i<n;i++)energy+=pcm.readInt16LE(i*2)**2;
    const rms=Math.sqrt(energy/n);
    if(rms>460){
      const alpha=this.power===undefined?1:energy/n>this.power?0.17:0.045;
      this.power=(1-alpha)*(this.power||0)+alpha*energy/n;
    }
    const target=this.power ? Math.min(2.5,4900/Math.sqrt(this.power)) : 1;
    const start=this.gain??target;
    this.gain=target;
    const out=Buffer.allocUnsafe(pcm.length);
    for(let i=0;i<n;i++){
      const gain=start+(target-start)*Math.min(1,(i+1)/Math.min(n,1440));
      let x=pcm.readInt16LE(2*i)*gain;
      // Smooth knee above -4.3 dBFS, absolute ceiling below -1.6 dBFS.
      if(Math.abs(x)>20000)x=Math.sign(x)*(20000+7000*Math.tanh((Math.abs(x)-20000)/7000));
      out.writeInt16LE(Math.round(x),2*i);
    }
    return out;
  }
}
async function* levelSpeech(stream){
  const level=new SpeechLevel();
  let tail=Buffer.alloc(0);
  for await(const part of stream){
    const data=Buffer.concat([tail,part]);
    let i=0;
    for(;i+bytes<=data.length;i+=bytes)yield level.process(data.subarray(i,i+bytes));
    tail=data.subarray(i);
  }
  const end=tail.length&~1;
  if(end)yield level.process(tail.subarray(0,end));
}
module.exports={levelSpeech};
