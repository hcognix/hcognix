'use strict';
const Acoustic=(()=>{
 const Signal=typeof module!=='undefined' ? require('./signal-engine.js') : SS
 const SR=16000,N=1024,H=256,B=48,Hz=SR/N
 const db=x=>10*Math.log10(Math.max(x,1e-14)),round=(x,d=2)=>+x.toFixed(d)
 const sum=a=>a.reduce((a,b)=>a+b,0),avg=a=>sum(a)/a.length
 const prob=(a,f)=>[...a].sort((x,y)=>x-y)[Math.floor(f*(a.length-1))]
 const clamp=(x,l,h)=>Math.min(Math.max(x,l),h)
 const fftTable=Float64Array.from({length:N},(_,i)=>Math.cos(2*Math.PI*i/N))
 const hann=fftTable.map(x=>.5-.5*x),rev=Int32Array.from({length:N},(_,i)=>{let x=0;for(let j=0;j<10;j++)x=x*2+((i>>j)&1);return x})
 function power(x,k){
   const r=new Float64Array(N),im=new Float64Array(N)
   for(let i=0;i<N;i++)r[rev[i]]=x[i+k]*hann[i]
   for(let n=2;n<=N;n*=2){
     for(let j=0;j<N;j+=n)for(let a=j;a<j+n/2;a++){
       const b=a+n/2,h=(a-j)*N/n,c=fftTable[h],s=fftTable[h+N/4]
       let re=c*r[b]-s*im[b],ii=s*r[b]+c*im[b]
       r[b]=r[a]-re;im[b]=im[a]-ii;r[a]+=re;im[a]+=ii
     }
   }
   let out=new Float64Array(N/2)
   for(let i=0;i<N/2;i++)out[i]=(r[i]**2+im[i]**2)*2/(N*N*.375)
   return out
 }
 // Windowed sinc, 256 sub-sample phases. Only resample the selected clip.
 function resample(x,rate){
   if(!Number.isFinite(rate)||rate<8000||rate>96000||x.length>rate*11.01)throw Error('采样率应为 8–96 kHz，片段最多 11 秒')
   if(rate===SR)return x.slice(0,11*SR)
   let ratio=rate/SR,cut=.93/Math.max(1,ratio),m=Math.ceil(17*Math.max(1,ratio))
   let bank=Array.from({length:257},(_,i)=>{
     const a=Float64Array.from({length:2*m},(_,j)=>{
       let u=j-m+1-i/256,t=Math.PI*cut*u
       return (t===0?1:Math.sin(t)/t)*(.5+.5*Math.cos(Math.PI*u/m))
     }),n=sum(a);return a.map(v=>v/n)
   })
   const y=new Float32Array(Math.min(11*SR,Math.round(x.length/ratio)))
   for(let i=0;i<y.length;i++){
    let p=i*ratio,c=Math.floor(p),a=bank[Math.round((p-c)*256)],v=0,j=c-m+1
    for(let h=0;h<a.length;h++,j++)v+=a[h]*x[clamp(j,0,x.length-1)]
    y[i]=v
   }
   return y
 }
 function pulses(x){
   // Evaluate two different bands. A short moving-average second difference
   // gives less weight to high-frequency hiss and steady low-frequency hum.
   const fast=[],mid=[]
   for(let i=0;i+160<=x.length;i+=160){
    let s=0
    for(let j=i+1;j<i+160;j++)s+=(x[j]-x[j-1])**2
    fast.push(db(s/159))
    let e=0
    for(let j=i+8;j<i+160;j++){
     const u=(x[j]+x[j-1]+x[j-2]-2*(x[j-3]+x[j-4]+x[j-5])+x[j-6]+x[j-7]+x[j-8])/6
     e+=u*u
    }
    mid.push(db(e/152))
   }
   const a=pick(fast),b=pick(mid)
   if(b.rate&&(!a.rate||b.picks.length>a.picks.length))return b
   return a
 }
 function pick(env){
   let picks=[]
   for(let i=2;i<env.length-2;i++){
    if(env[i]<env[i-1]||env[i]<=env[i+1])continue
    const local=env.slice(Math.max(0,i-9),i+10)
    const rise=env[i]-prob(local,.45)
    if(rise<8||env[i]<-65)continue
    if(picks.length&&i-picks.at(-1).i<7){if(env[picks.at(-1).i]>=env[i])continue;picks.pop()}
    picks.push({i,at:round((i+.5)/100,3),rise:round(rise,1)})
   }
   const intervals=picks.slice(1).map((a,i)=>a.i-picks[i].i)
   let interval=prob(intervals,.5),regular=picks.length>=5&&intervals.filter(v=>Math.abs(v-interval)<=Math.max(1,.12*interval)).length>=.72*intervals.length
   return {picks,rate:regular?round(100/interval):null}
 }
 const band=i=>Math.min(B-1,Math.floor(B*Math.log(1+i/6)/Math.log(1+512/6)))
 const projection=Array.from({length:512},(_,i)=>band(i))
 function extract(input){
  if(!input||input.length<3*SR||input.length>11*SR)throw Error('请提供 3–11 秒的有效片段')
  let clip=0,dc=0
  for(const v of input){
   if(!Number.isFinite(v)||Math.abs(v)>32)throw Error('采样点非法')
   dc+=v;if(Math.abs(v)>=.997)clip++
  }
  const x=Float32Array.from(input,v=>v-dc/input.length)
  let energy=0,peak=0
  for(const v of x){peak=Math.max(peak,Math.abs(v));energy+=v*v}
  const rms=db(energy/x.length),duration=x.length/SR
  const issues=[]
  if(rms< -58)issues.push('录音电平太低')
  if(clip/input.length>.005)issues.push('削波过多')
  const frames=[],total=new Float64Array(N/2)
  for(let j=0;j+N<=x.length;j+=H){
   let p=power(x,j),e=0,high=0,max=0,wide=new Float64Array(B),bin=0
   for(let i=3;i<512;i++){
    const v=p[i];total[i]+=v;e+=v;wide[projection[i]]+=v
    if(i>=42){high+=v;if(v>max){max=v;bin=i}}
   }
   let tone=bin?max+(p[bin+1]||0)+(bin>42?p[bin-1]:0):0
   frames.push({sec:(j+N/2)/SR,p,wide,e,hf:high/(e+1e-16),tone:tone/(e+1e-16),hz:bin*Hz})
  }
  if(frames.filter(f=>db(f.e)>-65).length/frames.length<.25)issues.push('有效声段不足四分之一')
  const peaks=[]
  for(let i=3;i<511;i++){
   if(total[i]>total[i-1]&&total[i]>total[i+1]&&total[i]>1e-10){
    let a=db(total[i-1]),b=db(total[i]),c=db(total[i+1])
    peaks.push({hz:round((i+.5*(a-c)/(a-2*b+c||1))*Hz,1),db:round(db(total[i]/frames.length),1)})
   }
  }
  peaks.sort((a,b)=>b.db-a.db)
  const spectrum=new Array(B).fill(0)
  for(let k=3;k<512;k++)spectrum[projection[k]]+=total[k]
  const mass=sum(spectrum)||1,profile=spectrum.map(v=>Math.sqrt(v/mass))
  const {picks,rate}=pulses(x)
  const info={duration:round(duration,3),rmsDbfs:round(rms,1),crestDb:round(db(peak*peak)-rms,1),clipPercent:round(100*clip/x.length,3),issues,
   peaks:peaks.slice(0,5),highShare:round(100*avg(frames.map(f=>f.hf)),1),impacts:picks.length,pulseHz:rate}
  const levels=frames.map(f=>db(f.e)),center=prob(levels,.5)
  const vector=[frames.map((f,i)=>clamp((levels[i]-center)/20,-1,1)),frames.map(f=>Math.sqrt(f.hf)),frames.map(f=>Math.sqrt(f.tone))].map(a=>Array.from({length:64},(_,i)=>avg(a.slice(Math.floor(i*a.length/64),Math.floor((i+1)*a.length/64)))))
  return {frames,profile,picks,info,fp:{profile,vector,rate,count:picks.length/duration}}
 }
 function distance(p,q){return Math.sqrt(sum(p.map((x,i)=>(x-q[i])**2))/2)}
 function similarity(a,b){
  let spec=distance(a.profile,b.profile),timing=Signal.warp(a.vector,b.vector)
  let impacts=Math.min(1,Math.abs(a.count-b.count)/4)+(a.rate&&b.rate?Math.min(1,Math.abs(a.rate-b.rate)/4):Number(!!a.rate!==!!b.rate))
  return round(100*Math.exp(-2.2*spec-1.5*timing-.45*impacts),1)
 }
 function validFP(fp){
  const vec=(a,n,min,max)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isFinite(x)&&x>=min&&x<=max)
  return !!fp&&vec(fp.profile,B,0,1.00001)&&Math.abs(sum(fp.profile.map(x=>x*x))-1)<.0001&&Array.isArray(fp.vector)&&fp.vector.length===3&&fp.vector.every(a=>vec(a,64,-1.0001,1.0001))&&
   Number.isFinite(fp.count)&&fp.count>=0&&fp.count<=20&&(fp.rate===null||Number.isFinite(fp.rate)&&fp.rate>0&&fp.rate<=16)
 }
 function longest(frames,pass){
   let result=null,n=0
   for(let i=0;i<frames.length;i++){
    if(pass(frames[i]))n++;else n=0
    if(n>0&&(!result||n>result.n))result={n,start:round(frames[i-n+1].sec-H/SR/2,3),end:round(frames[i].sec+H/SR/2,3)}
   }
   return result
 }
 function analyze(input,baseline=null){
  let x=extract(input),b=baseline?extract(baseline):null
  if(b&&b.info.issues.length)throw Error('基线不可用 · '+b.info.issues.join('，'))
  let events=[],{frames,picks,info}=x
  const report={schema:'hcausenet.audio/0.1',sampleRate:SR,query:info,baseline:b?.info||null,events,delta:null,condition:'unknown',referenceRequired:!b}
  if(!info.issues.length){
   if(b)report.delta={spectralDistance:round(distance(x.profile,b.profile),4),highSharePP:round(info.highShare-b.info.highShare,1),rmsDb:round(info.rmsDbfs-b.info.rmsDbfs,1)}
   const tonal=longest(frames,f=>f.tone>.28&&f.hz>=700&&db(f.e)>-60)
   const hiss=longest(frames,f=>f.hf>.27&&f.tone<.16&&db(f.e)>-60)
   if(picks.length>=2){
    events.push({kind:info.pulseHz?'周期冲击':'离散冲击',start:picks[0].at,end:picks.at(-1).at,count:picks.length,hz:info.pulseHz,times:picks.map(p=>p.at),contrast:!b?null:picks.length/info.duration>b.picks.length/b.info.duration+0.5})
   }
   if(tonal&&tonal.n>=22){
    const seg=frames.filter(f=>f.sec>=tonal.start&&f.sec<=tonal.end)
    events.push({kind:'窄带尖音',start:tonal.start,end:tonal.end,hz:round(prob(seg.map(f=>f.hz),.5),1),contrast:!b?null:tonal.n/frames.length>b.frames.filter(f=>f.tone>.28&&f.hz>=700).length/b.frames.length+.07})
   }
   if(hiss&&hiss.n>=18)events.push({kind:'宽带高频声',start:hiss.start,end:hiss.end,hz:null,contrast:!b?null:hiss.n/frames.length>b.frames.filter(f=>f.hf>.27&&f.tone<.16).length/b.frames.length+.07})
   if(b)report.condition=events.some(e=>e.contrast)||report.delta.spectralDistance>.28?'different':'similar'
  }else report.condition='reject'
  return {report,frames,fp:x.fp}
 }
 return {analyze,extract,resample,similarity,validFP,SR,N,H}
})()
if(typeof module!=='undefined')module.exports=Acoustic
