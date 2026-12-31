'use strict';
// Pure JS, non-privileged offline matching engine. All internal times are seconds.
const SS=(()=>{
const names={error:'跟随误差',pos:'实际位置',cmd:'指令位置',vel:'实际速度',torque:'实际转矩',torqueCmd:'转矩指令',age:'反馈龄期 · s',errorMM:'跟随误差 · mm',command_mm:'指令 · mm',feedback_mm:'反馈 · mm',speed_rpm:'转速 · rpm',current_a:'电流 · A',vibration_g:'振动 · g'}
const ok=(test,msg)=>{if(!test)throw Error(msg)}
const N=64, mean=a=>a.reduce((x,y)=>x+y,0)/a.length
function normalize(rec,axis='J1'){
 const c=rec.cols, key=k=>c[axis+'_'+k], g=!!c.J1_fb_pos,m=!!c.J1_pos
 let data=Object.create(null),type='CSV'
 const time=c.t||c.time_s||c.time_ms.map(x=>x/1000),t=time.map(v=>v-time[0])
 if(g||m){
  type=g?'Gazebo':'MuJoCo'
  data.cmd=key('pos_cmd');data.pos=key(g?'fb_pos':'pos')
  ok(data.cmd&&data.pos,'缺少该轴的指令或反馈')
  data.error=data.cmd.map((x,i)=>x-data.pos[i]);data.vel=key(g?'fb_vel':'vel')
  if(g){data.age=key('fb_age_s');data.torqueCmd=key('torque_cmd')}else data.torque=key('torque')
 }else{
  for(let k of Object.keys(c))if(!['t','time_ms','time_s','alarm_code','frame'].includes(k))data[k]=c[k]
  if(c.command_mm&&c.feedback_mm){type='Bench';data.errorMM=c.command_mm.map((x,i)=>x-c.feedback_mm[i])}
 }
 for(let k in data)if(!data[k])delete data[k]
 ok(Object.keys(data).length,'没有可检索的信号列')
 const dt=t.slice(1).map((v,i)=>v-t[i])
 ok(dt.every(v=>v>0),'时间戳须严格递增，不能重复或倒序')
 const sorted=dt.slice().sort((a,b)=>a-b),period=sorted[Math.floor(dt.length/2)]
 ok(dt.every(x=>x<=period*4.00001),'存在超过中位采样间隔 4 倍的缺口，请分段导入')
 return {id:rec.id,sha:rec.sha,type,t,d:t.at(-1),offset:time[0],period,data,label:rec.label,axis:g||m?axis:'',origin:rec.origin||'sim',clock:rec.clock}
}
function parseCSV(text){
 const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/)
 ok(lines.length>=17&&lines.length<=200001,'每份 CSV 需要 16–200000 行数据')
 const split=s=>s.split(',').map(v=>v.trim().replace(/^"([^"]*)"$/,'$1'))
 const h=split(lines.shift())
 ok(h.length<=48&&new Set(h).size===h.length&&h.every(k=>/^[a-zA-Z][a-zA-Z0-9_]{0,48}$/.test(k)),'列名用英文字母、数字或下划线，不能重复，最多 48 列')
 ok(h.filter(k=>['t','time_s','time_ms'].includes(k)).length===1,'需要一个时间列 t、time_s 或 time_ms')
 let c=Object.fromEntries(h.map(k=>[k,[]]))
 for(let i=0;i<lines.length;i++){
  const row=split(lines[i])
  ok(row.length===h.length,'第 '+(i+2)+' 行列数不符')
  for(let j=0;j<h.length;j++){
   const x=row[j]
   ok(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x)&&Number.isFinite(+x)&&Math.abs(+x)<=1e15,'第 '+(i+2)+' 行 '+h[j]+' 需要有效数值')
   c[h[j]].push(+x)
  }
 }
 return c
}
async function digest(s){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('')}
async function read(id,txt){
 let clock='',csv=txt
 if(/\.json$/i.test(id)){
  const box=JSON.parse(txt)
  ok(typeof box.payload==='string'&&await digest(box.payload)===box.sha256,'EdgeRecorder 封包校验失败')
  const p=JSON.parse(box.payload)
  ok(p.schema==='er.review/1.2'&&typeof p.csv==='string','仅支持 er.review/1.2')
  csv=p.csv;clock=p.alignment?.clock_sync==='verified'?'源声明已对时':'时钟未核实'
 }
 const cols=parseCSV(csv),r={id,cols,sha:await digest(csv),origin:'file',clock}
 normalize(r);return r
}
function lower(a,x){let l=0,r=a.length;while(l<r){let m=(l+r)>>1;if(a[m]<x)l=m+1;else r=m}return l}
function sample(r,start,end,keys){
 const t=r.t,p=lower(t,start-1e-9),q=lower(t,end+1e-9)
 if(q-p<16)return null
 let j=Math.max(1,p),v=keys.map(()=>new Float64Array(N))
 for(let i=0;i<N;i++){
  const x=start+(end-start)*i/(N-1)
  while(j<t.length-1&&t[j]<x)j++
  const w=(x-t[j-1])/(t[j]-t[j-1])
  for(let k=0;k<keys.length;k++){
   const a=r.data[keys[k]];v[k][i]=a[j-1]*(1-w)+a[j]*w
  }
 }
 return {v,p,q,start,end}
}
function scaled(s,ref,mode){
 s.z=s.v.map((a,k)=>{
  let avg=mean(a),sd=Math.sqrt(mean(a.map(x=>(x-avg)**2)))
  const floor=Math.max(1e-10,Math.abs(avg)*1e-9)
  if(mode==='shape')return a.map(x=>sd<=floor?0:(x-avg)/sd)
  const base=ref?ref.scale[k]:Math.max(sd,Math.abs(avg)*0.2,floor)
  if(!ref){s.scale??=[];s.scale.push(base)}
  return a.map(x=>x/base)
 });return s
}
function dist(a,b,i,j){let sum=0;for(let k=0;k<a.length;k++)sum+=(a[k][i]-b[k][j])**2;return sum/a.length}
function warp(a,b,trace=false){
 const dp=new Float64Array((N+1)**2).fill(Infinity),stride=N+1
 dp[0]=0
 for(let i=1;i<=N;i++)for(let j=Math.max(1,i-6);j<=Math.min(N,i+6);j++){
  const u=i*stride+j
  dp[u]=dist(a,b,i-1,j-1)+Math.min(dp[u-stride-1],dp[u-stride],dp[u-1])
 }
 const distance=Math.sqrt(dp.at(-1)/N)
 if(!trace)return distance
 let path=[],i=N,j=N
 while(i&&j){
  path.push([i-1,j-1]);let u=i*stride+j,v=Math.min(dp[u-stride-1],dp[u-stride],dp[u-1])
  if(v===dp[u-stride-1]){i--;j--}else if(v===dp[u-stride])i--;else j--
 }
 return path.reverse()
}
function identical(a,b,keys){
 return a.t.length===b.t.length&&a.t.every((v,i)=>Math.abs(v-b.t[i])<1e-8)&&keys.every(k=>a.data[k].every((v,i)=>v===b.data[k][i]))
}
function search(r,lib,opt){
 const {start,end,keys,mode='level',self=false,flex=true}=opt
 ok(keys.length&&keys.length<=4&&keys.every(k=>Object.hasOwn(r.data,k)),'请选择 1–4 个通道')
 ok(start>=0&&end<=r.d+1e-8&&end>start,'请检查起止时间')
 const query=sample(r,start,end,keys);ok(query,'所选区间不足 16 个采样点')
 scaled(query,null,mode)
 const width=end-start,results=[],skip={schema:0,duplicate:0,short:0}
 let count=0,coarse=0
 for(const c of lib){
  if(r.type!==c.type||r.axis!==c.axis||!keys.every(k=>Object.hasOwn(c.data,k))){skip.schema++;continue}
  if((c===r&&!self)||(c!==r&&(c.sha&&c.sha===r.sha||identical(r,c,keys)))){skip.duplicate++;continue}
  let pool=[]
  for(let f of flex?[1,.85,1.15]:[1]){
   let w=width*f,last=c.d-w
   if(last< -1e-8)continue
   let n=Math.ceil(Math.max(0,last)/Math.max(w/22,c.period))
   if(n>1200){n=1200;coarse++}
   for(let h=0;h<=n;h++){
    let x=n?last*h/n:0
    if(c===r&&x<end-1e-8&&x+w>start+1e-8)continue
    if(++count>120000)throw Error('超过 12 万个候选窗口，请加长选区或减少文件')
    let s=sample(c,x,x+w,keys);if(!s)continue
    scaled(s,query,mode)
    let cost=0
    for(let j=0;j<N;j+=2)cost+=dist(query.z,s.z,j,j)
    if(pool.length<6||cost<pool.at(-1).cost){
     s.cost=cost;pool.push(s);pool.sort((a,b)=>a.cost-b.cost);pool.length=Math.min(6,pool.length)
    }
   }
  }
  let best
  for(let s of pool){
   let d=warp(query.z,s.z)
   if(!best||d<best.distance)best={r:c,s,distance:d,score:100/(1+d)}
  }
  if(best)results.push(best);else skip.short++
 }
 results.sort((a,b)=>a.distance-b.distance)
 return {query,results,skip,count,coarse}
}
return {normalize,read,parseCSV,search,warp,names,lower,N}
})()
if(typeof module!=='undefined')module.exports=SS
