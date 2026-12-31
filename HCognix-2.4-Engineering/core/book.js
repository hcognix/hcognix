'use strict'
const Book=(()=>{
 const D=typeof module==='undefined'?Desk:require('./desk.js')
 const G=typeof module==='undefined'?Guard:require('./guard.js')
 const M=typeof module==='undefined'?Motion:require('./motion.js')
 const maxCases=36, maxBytes=16*1024*1024
 const requireThat=(ok,msg)=>{if(!ok)throw Error(msg)}
 const keyPattern=/^HC-\d{4,6}$/
 const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
 const primitive=v=>v==null||['string','number','boolean'].includes(typeof v)
 const fields=(obj,names)=>{
  requireThat(object(obj),'报告中的记录格式无效')
  const result={}
  for(const k of names.split(' ')){
   if(!Object.hasOwn(obj,k))continue
   requireThat(primitive(obj[k]),'报告字段类型不正确')
   result[k]=obj[k]
  }
  return result
 }
 const numbers=xs=>{
  requireThat(Array.isArray(xs)&&xs.every(Number.isFinite),'报告数值列表格式错误')
  return xs.slice()
 }
 const entries=(v,fn)=>Object.fromEntries(Object.entries(v).map(([k,x])=>[k,fn(x)]))
 const series=(arr,keys)=>arr.map(q=>fields(q,keys))
 const bounds='first last start_s end_s'
 // Validate first, then project only the fields consumed by the motion reader.
 // This is a replay record, not a copy of a potentially multi-station export.
 function motionInput(d,i){
  const runs=M.read(d)
  requireThat(Number.isInteger(i)&&i>=0&&i<runs.length,'请选择一个有效运动批次')
  if(d.schema==='axisflow.run/1'){
   const out=fields(d,'schema source station scenario dtMs status faultCode endMs plannedMs peakMmSec finished planned step')
   out.maxErrorMm=numbers(d.maxErrorMm)
   out.events=d.events.map(e=>{
    const row=fields(e,'t step code ok')
    if(['来料确认','直线移位','圆弧插补','定扭拧紧','延时等待','建立真空','释放工件','打开胶阀','关闭胶阀','回位确认'].includes(e.msg))row.msg=e.msg
    return row
   })
   return out
  }
  if(d.schema==='edgemotion.review/3.1'){
   const out=fields(d,'schema format source asset dt n run calRun hardwareValidated')
   out.units=fields(d.units,'position time torque')
   out.summary={...fields(d.summary,'problems outsideFrames flags'),station:series(d.summary.station,'frame sec code step torque')}
   out.axes=d.axes.map(a=>{
    const result=fields(a,'name id threshold hold baseline rmse peak peakIndex atSec beyond excessSpeed nonzeroStatus statusCount')
    result.model={boundary:a.model.boundary===true}
    for(const k of ['intervals','ranges','statusEvents'])result[k]=series(a[k],'first last peakAt peak')
    return result
   })
   return out
  }
  const out=fields(d,'schema source hardware_validated asset input_kind period_ms model_sha256')
  out.calibration=fields(d.calibration,'run')
  out.axes=entries(d.axes,a=>fields(a,'name review_mm'))
  const b=d.runs[i]
  const row=fields(b,'run frames source asset model_sha256 hardware_validated station_fault_frames duration_s')
  row.axes=entries(b.axes,a=>({
   ...fields(a,'model_rmse_mm baseline_rmse_mm max_abs_residual_mm better_than_command beyond_calibration flagged_samples excess_speed_samples axis axis_id peak_s peak_step peak_index peak_residual_mm review_mm review_segments nonzero_status_samples'),
   review_intervals:series(a.review_intervals,bounds+' peak_mm')
  }))
  row.steps=series(b.steps,bounds+' step')
  row.events=series(b.events,bounds+' kind run frame_count start_step end_step axis_id axis fault_code status peak_s peak_mm peak_step')
  out.runs=[row]
  return out
 }
 function audioInput(raw){
  const parsed=D.audio(raw)
  const a=raw.report?.schema==='hcausenet.audio/0.1'?raw.report:raw
  const out=fields(a,'schema quality condition sha256 referenceSha256 observationZh')
  out.offsetSec=parsed.offset
  out.source=[a.source,a.clip?.source,raw.source,raw.clip?.source].some(s=>['synthetic','simulation','synth'].includes(s))?'synthetic':
    ['local_unverified','bench_unverified'].includes(parsed.source)?parsed.source:'unknown'
  if(a.observation==='unknown'||/^[a-z_]{1,48}$/.test(a.observation||''))out.observation=String(a.observation)
  // Retain events even for rejected reports, so repeat screening does not
  // silently promote an ambiguous case. No raw audio, file paths or free-form
  // wrapper metadata are stored.
  out.events=a.events.map(e=>{
   const event=fields(e,'kind start end count hz')
   if(e.times!==undefined&&e.times!==null)event.times=numbers(e.times)
   return event
  })
  if(a.schema==='hcognix.audio/1'){
   out.durationSec=parsed.duration
   out.issues=parsed.issues
  }else{
   out.query={duration:parsed.duration,issues:parsed.issues}
   if(['similar','different'].includes(a.condition)&&!parsed.reject){
    out.baseline={issues:[]}
    const len=a.baseline?.duration
    if(len!=null){
     requireThat(Number.isFinite(len)&&len>0&&len<=120&&Math.abs(len-parsed.duration)<=.1010000001,'声音对照的基线时长不匹配')
     out.baseline.duration=len
    }
    if(a.referenceOffsetSec!=null)requireThat(Number.isFinite(a.referenceOffsetSec)&&a.referenceOffsetSec>=0&&a.referenceOffsetSec+(len??0)<=120.001,'声音基线起点无效')
    requireThat(!a.sha256||a.sha256.toLowerCase()!==a.referenceSha256?.toLowerCase()||parsed.offset!==(a.referenceOffsetSec??0),'基线与待查录音是同一片段，不能作为独立对照')
    out.delta=fields(a.delta,'spectralDistance rmsDb')
    if(Number.isFinite(a.referenceOffsetSec))out.referenceOffsetSec=a.referenceOffsetSec
   }
  }
  return out
 }
 // Exact matches only. An absent or different hash says nothing about
 // authenticity. This list comes from pilot/audio100/manifest.jsonl.
 const syntheticWav=new Set([
  '92ba8beff518508953cf51df668635324613e0d86e4279956a100525f0aa27fa',
  '9b1900e878ab424df2e1cf164d642c904c54d4458d5a15658fd98e12c34a4924',
  '300756571a70428950a54dc84e067144bf7ec5f91f273ee0969574bd61b5ec4a',
  '12d01a686d46374c6e156769ea43eb47db2a3264ed4065aa16716812f2ad3989',
  'f2011135f9bc610678ff34fb37ad34a9fb44ecd78a7bd41cb9e66e8a7a78e8ec',
  '14418a653d170e9d92ecb26176198d5db185222392ab34eb29ba4fb62430aa62',
  '48d598157d394b906effcbaa713d373179b1369e61a390409c2337fffe57b2d4',
  '8d67dbc64a4731d6e9ee56afd6ddcd3eb13eedcf9981e2cc050551737ce6519b',
  'c69f4acdd2171b8eade34d5406e55ec787ad1053c0711d64a4f969fd562625fa',
  '484c14c3855e9513097e5ca203e82232bd600b85b5b4b2e3ba294318be8d2b32',
  'd15656a114cc835f9182daa55cde768c165d9db1f8dfab2cf6a1e64b7bb47193',
  '2e462109a57d68521d745cc2038894d471e147293b81ff22cf7c21f5bbdb2827'
 ])
 function origin(t){
  if(t.demo===true||t.input?.training===true)return '演练'
  const hashes=[t.c?.a?.hash,t.input?.audio?.sha256,t.input?.audio?.referenceSha256]
  if(hashes.some(d=>typeof d==='string'&&syntheticWav.has(d.toLowerCase())))return '含仿真材料'
  if(t.c?.m?.source==='simulation'||['synthetic','simulation','synth'].includes(t.c?.a?.source))return '含仿真材料'
  return '导入 · 未核实'
 }
 function make(id,input,history=[],demo=false,wave=null){
  requireThat(typeof id==='string'&&keyPattern.test(id)&&Array.isArray(history)&&history.length<=60,'工单编号无效或复核记录超过 60 条')
  requireThat(object(input)&&typeof demo==='boolean','工单输入格式异常')
  G.inspect(input)
  G.inspect(history)
  const src=fields(input,'title asset notes log runIndex sync audioMs logMs training authorized riskFlag')
  requireThat((src.log==null||typeof src.log==='string')&&(src.sync==null||typeof src.sync==='boolean')&&(src.runIndex==null||Number.isInteger(src.runIndex)),'工单输入格式异常')
  for(const key of ['training','authorized','riskFlag'])requireThat(!Object.hasOwn(src,key)||typeof src[key]==='boolean','演练、风险标记或授权声明格式错误')
  if(demo)src.training=true
  if(input.motion!=null){
   src.motion=motionInput(input.motion,src.runIndex??0)
   src.runIndex=0
  }
  if(input.audio!=null)src.audio=audioInput(input.audio)
  const c=D.build(src), prior=[]
  for(let r of history){
   requireThat(object(r),'复核记录格式异常')
   requireThat(prior.at(-1)?.decision!==D.answers[3],'已升级的工单不能继续追加复核')
   prior.push(D.note(r,c,true))
  }
  return {id,input:src,c,history:prior,demo,wave}
 }
 function pack(items){
  requireThat(Array.isArray(items)&&items.length>0&&items.length<=maxCases,'仅支持 1–36 张工单')
  const cases=items.map(t=>{
   const {id,input,history}=make(t.id,t.input,t.history,t.demo)
   return {id,input,history,example:input.training===true}
  })
  const raw=JSON.stringify({schema:'hcognix.workspace/2.4',cases})
  requireThat(new TextEncoder().encode(raw).length<=maxBytes,'备份超过 16 MiB，请分单保存')
  return raw
 }
 function restore(raw){
  requireThat(typeof raw==='string'&&new TextEncoder().encode(raw).length<=maxBytes,'备份格式错误或超过 16 MiB')
  const d=G.inspect(JSON.parse(raw)),ids=new Set()
  requireThat(['hcognix.workspace/2.4','hcognix.workspace/2.3'].includes(d?.schema)&&Array.isArray(d.cases)&&d.cases.length>0&&d.cases.length<=maxCases,'请选用 HCognix 2.4 或 2.3 工作区备份或工单 JSON')
  return d.cases.map(r=>{
   requireThat(object(r)&&object(r.input)&&Array.isArray(r.history),'工单或复核记录格式异常')
   requireThat(!ids.has(r.id),'重复工单编号')
   requireThat(!Object.hasOwn(r,'example')||typeof r.example==='boolean','演练标记无效')
   ids.add(r.id)
   const data={...r.input}
   if(d.schema==='hcognix.workspace/2.3')delete data.authorized
   if(r.example===true){
    requireThat(!Object.hasOwn(data,'training')||typeof data.training==='boolean','演练标记无效')
    data.training=true
   }
   // "example" means provenance, never permission. Restored items cannot
   // enter the in-memory built-in demo gateway, regardless of input flags.
   return make(r.id,data,r.history,false)
  })
 }
 function compare(query,reference){
  const A=typeof module==='undefined'?Acoustic:require('./acoustic.js')
  requireThat(query.report.quality==='pass'&&reference.report.quality==='pass','录音或基线未通过质量检查，请单独分析。')
  requireThat(Math.abs(query.samples.length-reference.samples.length)<=A.SR*.1,'基线和待查录音的片段时长差应不超过 0.1 秒')
  requireThat(query.samples.length!==reference.samples.length||!query.samples.every((v,i)=>v===reference.samples[i]),'基线与待查录音是同一片段，不能作为独立对照')
  const {baseline,condition,delta}=A.analyze(query.samples,reference.samples).report
  return {...query.report,baseline,condition,delta,referenceSha256:reference.report.sha256||null,referenceOffsetSec:reference.report.offsetSec||0,referenceRequired:false}
 }
 function gateway(item){
  requireThat(item.demo===true&&!item.c.isHazard&&item.history.at(-1)?.decision!==D.answers[3],'仅限内置非风险样例')
  return {source_type:'synthetic',project:'HCX-DEMO',task:'仅对本次仿真记录给出候选解释、反证与缺失材料，引用证据编号。不得授权现场操作。',evidence:item.c.evidence.map(e=>({id:e.id,text:[e.heading,...e.details].join('。').replace(/。+/g,'。')}))}
 }
 return Object.freeze({make,pack,restore,compare,gateway,origin,maxCases,maxBytes})
})()
if(typeof module!=='undefined')module.exports=Book
