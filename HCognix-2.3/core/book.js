'use strict'
const Book=(()=>{
 const D=typeof module==='undefined'?Desk:require('./desk.js')
 const maxCases=36, maxBytes=16*1024*1024
 const requireThat=(ok,msg)=>{if(!ok)throw Error(msg)}
 const keyPattern=/^HC-\d{4,6}$/
 function make(id,input,history=[],demo=false,wave=null){
  requireThat(typeof id==='string'&&keyPattern.test(id)&&Array.isArray(history)&&history.length<=60,'工单编号无效或复核记录超过 60 条')
  const src={}
  for(let k of ['title','asset','notes','log','motion','runIndex','audio','sync','audioMs','logMs']){
   if(Object.hasOwn(input,k))src[k]=input[k]
  }
  requireThat((src.log==null||typeof src.log==='string')&&(src.sync==null||typeof src.sync==='boolean')&&(src.runIndex==null||Number.isInteger(src.runIndex)),'工单输入格式异常')
  const c=D.build(src), prior=[]
  for(let r of history){
   requireThat(prior.at(-1)?.decision!==D.answers[3],'已升级的工单不能继续追加复核')
   prior.push(D.note(r,c))
  }
  return {id,input:src,c,history:prior,demo,wave}
 }
 function pack(items){
  requireThat(items.length>0&&items.length<=maxCases,'仅支持 1–36 张工单')
  const raw=JSON.stringify({schema:'hcognix.workspace/2.3',cases:items.map(({id,input,history,demo})=>({id,input,history,example:demo}))})
  requireThat(new TextEncoder().encode(raw).length<=maxBytes,'备份超过 16 MiB，请分单保存')
  return raw
 }
 function restore(raw){
  requireThat(new TextEncoder().encode(raw).length<=maxBytes,'备份超过 16 MiB')
  const d=JSON.parse(raw),ids=new Set()
  requireThat(d?.schema==='hcognix.workspace/2.3'&&Array.isArray(d.cases)&&d.cases.length>0&&d.cases.length<=maxCases,'请选用 HCognix 2.3 工作区备份或工单 JSON')
  return d.cases.map(r=>{
   requireThat(!ids.has(r.id),'重复工单编号')
   ids.add(r.id)
   return make(r.id,r.input,r.history)
  })
 }
 function compare(query,reference){
  const A=typeof module==='undefined'?Acoustic:require('./acoustic.js')
  requireThat(query.report.quality==='pass'&&reference.report.quality==='pass','录音或基线未通过质量检查，请单独分析。')
  requireThat(Math.abs(query.samples.length-reference.samples.length)<=A.SR*.1,'基线和待查录音的片段时长差应不超过 0.1 秒')
  const {baseline,condition,delta}=A.analyze(query.samples,reference.samples).report
  return {...query.report,baseline,condition,delta,referenceSha256:reference.report.sha256||null,referenceOffsetSec:reference.report.offsetSec||0,referenceRequired:false}
 }
 function gateway(item){
  requireThat(item.demo&&!item.c.isHazard&&item.history.at(-1)?.decision!==D.answers[3],'仅限内置非风险样例')
  return {source_type:'synthetic',project:'HCX-DEMO',task:'仅对本次仿真记录给出候选解释、反证与缺失材料，引用证据编号。不得授权现场操作。',evidence:item.c.evidence.map(e=>({id:e.id,text:[e.heading,...e.details].join('。').replace(/。+/g,'。')}))}
 }
 return {make,pack,restore,compare,gateway,maxCases,maxBytes}
})()
if(typeof module!=='undefined')module.exports=Book
