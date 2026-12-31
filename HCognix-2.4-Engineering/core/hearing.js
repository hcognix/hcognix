'use strict'
// Local WAV screening. The analysis function has no file paths, answer keys or prior
// diagnosis labels. All event times are relative to the selected clip, in seconds.
const Hearing=(()=>{
 const A=typeof module!=='undefined'?require('./acoustic.js'):Acoustic
 const W=typeof module!=='undefined'?require('./wav.js'):Wave
 const names={
  single_impulse:'单次冲击',repeated_impulse:'重复冲击',gain_change:'整体音量变化',
  tonal_change:'窄带音调变化',steady:'未检出典型变化',clipped:'明显削波',
  unusable:'录音质量不足',broadband:'宽带高频声',narrow_tone:'持续窄带声',
  spectrum_change:'频谱分布变化'
 }
 const round=(x,d=3)=>+x.toFixed(d)
 function median(v){
  const a=v.slice().sort((x,y)=>x-y),m=a.length>>1
  return a.length%2?a[m]:(a[m-1]+a[m])*.5
 }
 function rms(y,begin,end,diff=false){
  let sum=0
  if(diff)begin++
  for(let j=begin;j<end;j++){
   const q=diff?y[j]-y[j-1]:y[j]
   sum+=q*q
  }
  return Math.sqrt(sum/Math.max(end-begin,1))
 }
 // Pilot baseline: resolve 20 ms RMS bursts and merge close hits. Discard
 // sustained high levels rather than splitting a level change into impulses.
 function energy(raw){
  const dc=raw.reduce((sum,value)=>sum+value,0)/raw.length
  const y=Float32Array.from(raw,v=>v-dc)
  const block=A.SR/50,levels=[],groups=[]
  for(let start=0;start+block<=y.length;start+=block)
   levels.push(rms(y,start,start+block))
  const cut=Math.max(2.2*median(levels),.001)
  for(let j=0;j<levels.length;j++){
   if(levels[j]<=cut)continue
   let group=groups.at(-1)
   if(!group||j-group.last>5)groups.push({first:j,last:j,peak:j})
   else{
    group.last=j
    if(levels[j]>levels[group.peak])group.peak=j
   }
  }
  const times=groups.filter(g=>g.last-g.first<=7).map(g=>round((g.peak+.5)/50))
  const n=Math.min(100,Math.floor(levels.length/4))
  const early=median(levels.slice(0,n)),late=median(levels.slice(-n))
  const change=20*Math.log10((late+1e-9)/(early+1e-9))
  const part=n*block
  const hf=(i,j)=>rms(y,i,j,true)/(rms(y,i,j)+1e-9)
  const hfRatio=hf(y.length-part,y.length)/(hf(0,part)+1e-9)
  let gain=null
  if(Math.abs(change)>20*Math.log10(1.8)&&Math.min(early,late)>.0001){
   const baseline=Math.sqrt(early*late)
   let count=0
   for(let i=0;i<levels.length;i++){
    const crossed=change>0?levels[i]>baseline:levels[i]<baseline
    count=crossed?count+1:0
    if(count===15&&i-14>=10){gain={kind:names.gain_change,start:round((i-14)/50),end:round((i+1)/50),
     hz:null,contrast:null,deltaDb:round(change,1)};break}
   }
  }
  return {times,hfRatio,change,gain}
 }
 // Supplement the original high-band detector with local narrow-band concentration
 // for lower tones. A large difference-energy ratio alone is not evidence of a tone.
 function tone(frames){
  let best=null,run=null
  for(let j=0;j<frames.length;j++){
   const f=frames[j]
   let bin=16
   for(let k=17;k<f.p.length-1;k++)if(f.p[k]>f.p[bin])bin=k
   const strong=f.e>1e-6&&(f.p[bin-1]+f.p[bin]+f.p[bin+1])>.20*f.e
   if(!strong){run=null;continue}
   if(!run||Math.abs(run.bin-bin)>2)run={bin,start:j,count:0}
   run.count++
   if(run.count>=22&&(!best||run.count>best.count))best={...run}
  }
  if(!best)return null
  const first=frames[best.start],last=frames[best.start+best.count-1],edge=A.H/(2*A.SR)
  const changed=best.start>=15||best.start+best.count<=frames.length-15
  return {kind:changed?names.tonal_change:names.narrow_tone,
   start:round(first.sec-edge),end:round(last.sec+edge),hz:round(best.bin*A.SR/A.N,1),contrast:null}
 }
 function analyze(arrayBuffer,startSec=0){
  if(!Number.isFinite(startSec)||startSec<0)throw Error('起点应为非负秒数。')
  const {data,rate}=W.decode(arrayBuffer)
  const start=Math.round(startSec*rate)
  if(start>data.length-3*rate)throw Error('从选定起点到文件末尾需至少 3 秒。')
  const original=data.subarray(start,start+rate*11)
  let clipped=0
  for(const q of original)if(Math.abs(q)>=.997)clipped++
  const samples=A.resample(original,rate),{report,frames}=A.analyze(samples)
  const {query}=report
  Object.assign(report,{offsetSec:start/rate,sourceDurationSec:data.length/rate,inputRate:rate,
   sourceClipPercent:round(100*clipped/original.length),quality:'pass',observation:'steady'})
  if(clipped/original.length>.005&&!query.issues.includes('削波过多'))query.issues.push('重采样前削波过多')
  const done=label=>{
   report.observation=label;report.observationZh=names[label]
   return {samples,report}
  }
  if(query.issues.length){
   report.condition='reject';report.quality='reject';report.events=[]
   query.impacts=0;query.pulseHz=null
   return done(query.issues.some(t=>t.includes('削波'))?'clipped':'unusable')
  }
  const d=energy(samples),line=tone(frames),events=report.events
  report.levelChangeDb=round(d.change,2)
  report.diffEnergyRatio=round(d.hfRatio,3)
  let hit=events.find(e=>e.times?.length)
  if(!hit&&d.times.length){
   hit={kind:d.times.length===1?names.single_impulse:'离散冲击',
    start:d.times[0],end:d.times.at(-1),count:d.times.length,hz:null,times:d.times,contrast:null}
   events.push(hit)
   query.impacts=hit.count
  }
  // A lone unconfirmed peak from the derivative detector lacks timing support.
  if(!hit)query.impacts=0
  if(line){
   const same=events.findIndex(e=>e.kind==='窄带尖音'&&line.start<=e.end&&e.start<=line.end&&Math.abs(line.hz-e.hz)<60)
   if(same>=0)events[same]=line
   else events.push(line)
  }
  if(d.gain&&!line&&d.hfRatio>=1/1.3&&d.hfRatio<=1.3)events.push(d.gain)
  events.sort((a,b)=>a.start-b.start)
  if(hit)return done(hit.times.length>1?'repeated_impulse':'single_impulse')
  if(line)return done(line.kind===names.tonal_change?'tonal_change':'narrow_tone')
  if(events.includes(d.gain))return done('gain_change')
  if(events.some(e=>e.kind==='宽带高频声'))return done('broadband')
  if(events.some(e=>e.kind==='窄带尖音'))return done('narrow_tone')
  if(d.hfRatio>1.3||d.hfRatio<1/1.3)return done('spectrum_change')
  return done('steady')
 }
 return Object.freeze({analyze})
})()
if(typeof module!=='undefined'&&module.exports)module.exports=Hearing
