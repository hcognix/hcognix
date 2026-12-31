'use strict'
// Local evidence normalization and review. Never loads commands, tools or remote content.
const Desk=(()=>{
 const motion=typeof module!=='undefined'?require('./motion.js'):Motion
 const demand=(ok,why)=>{if(!ok)throw Error(why)}
 const {hazard,safe,inspect}=typeof module==='undefined'?Guard:require('./guard.js')
 const s=(v,n,name='内容',empty=false)=>{
  demand(typeof v==='string'&&v.length<=n&&(empty||v.trim())&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/.test(v),name+'为空、含控制字符或超过 '+n+' 字符')
  return safe(v.trim())
 }
 const num=(v,lo,hi,why='数值越界')=>{demand(typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi,why);return v}
 const ms=x=>Math.round(x*1000)/1000
 const names={M:'运动记录',A:'声音分析',L:'日志',N:'现场描述'}
 const sec=v=>v==null?'无时标':(v/1000).toFixed(3)+' s'
 const logRules=typeof module!=='undefined'?require('./triage.js'):LogTriage
 function logs(text){
  if(text==null)return []
  // Validate the whole input but preserve its starting blank lines for source links.
  if(!s(text,65000,'日志',true))return []
  const lines=text.split(/\r\n?|\n/).map((raw,i)=>({raw,line:i+1})).filter(l=>l.raw.trim())
  const head=lines[0].raw.trim()
  const std=head==='time_ms,level,code,message'
  demand(std||!/^["']?time[_ ]?ms["']?\s*[,;\t，]/i.test(head),'第 '+lines[0].line+' 行日志表头不符，请使用 time_ms,level,code,message。')
  if(std)lines.shift()
  demand(lines.length>0&&lines.length<=300,'日志仅支持 1–300 条记录，表头和空行不计。')
  return lines.map(({raw,line},i)=>{
   const label='第 '+line+' 行日志'
   const l=s(raw,480,label)
   const origin={ref:'L1-'+(i+1),line,kind:'log'}
   if(!std)return {...origin,ms:null,endMs:null,level:null,code:null,message:l,text:l}
   const m=/^([0-9]+(?:\.[0-9]+)?),([A-Za-z]{1,12}),([\w.-]{1,32}),(.+)$/.exec(l)
   demand(m,label+' 格式不正确。请依次填相对毫秒、英文级别、短代号和非空消息。')
   const t=num(+m[1],0,86400000,label+' 时间越界')
   const message=s(m[4],480,label+'消息')
   return {...origin,ms:t,endMs:t,level:m[2].toUpperCase(),code:m[3],message,text:s(m[2]+' · '+m[3]+'　'+message,480,label)}
  })
 }
 function audio(raw){
  const a=raw?.report?.schema==='hcausenet.audio/0.1'?raw.report:raw
  const pilot=a?.schema==='hcognix.audio/1'
  demand(pilot||a?.schema==='hcausenet.audio/0.1','声音 JSON 格式不受支持')
  demand(Array.isArray(a.events)&&a.events.length<=1000,'声音事件数量异常')
  if(pilot){
   demand(['local_unverified','synthetic'].includes(a.source)&&['reject','pass'].includes(a.quality),'声音来源或质量状态无效')
   demand(typeof a.sha256==='string'&&/^[a-f0-9]{64}$/i.test(a.sha256),'缺少音频摘要')
  }else demand(['reject','unknown','similar','different'].includes(a.condition),'声学报告状态未知')
  const dur=num(pilot?a.durationSec:a.query?.duration,.01,120,'音频时长异常')
  let issues=pilot?a.issues:a.query.issues
  demand(Array.isArray(issues)&&issues.length<32,'声音质量字段错误')
  issues=issues.map(v=>s(v,120))
  const uncertain=pilot&&a.observation==='unknown'&&a.quality==='pass'
  const reject=(!uncertain&&issues.length>0)||a.condition==='reject'||a.quality==='reject'
  const offset=num(a.offsetSec??raw.startSec??raw.clip?.startSec??0,0,120)
  demand(offset+dur<120.002,'分析窗口超出 120 秒')
  for(const digest of [a.sha256,a.referenceSha256]){
   if(digest!=null)demand(typeof digest==='string'&&/^[a-f0-9]{64}$/i.test(digest),'音频摘要无效')
  }
  let extra=0
  const events=reject||uncertain?[]:a.events.flatMap(e=>{
   const t=num(e.start,0,dur+.001,'声音事件起点超出片段'),u=num(e.end,t,dur+.001,'声音事件终点超出片段')
   const kind=s(e.kind,50,'声音类型')
   const details=[kind]
   if(e.hz!=null)details.push(num(e.hz,0,100000)+' Hz')
   if(e.count!=null)details.push(num(e.count,0,100000)+' 次')
   if(e.times?.length){
    demand(Array.isArray(e.times)&&e.times.length===e.count&&(extra+=e.times.length)<=1200,'冲击序列数量异常')
    return e.times.map((val,i)=>{
     const at=ms((offset+num(val,Math.max(0,t-.001),u+.001,'冲击超出片段'))*1000)
     demand(i===0||val>e.times[i-1],'冲击序列时间异常')
     return {ms:at,endMs:at,kind:'audio',text:kind+' '+(i+1)+'/'+e.count+(e.hz?' · '+e.hz+' Hz':'')}
    })
   }
   return {ms:ms((offset+t)*1000),endMs:ms((offset+u)*1000),kind:'audio',text:details.join(' · ')}
  })
  const comparison=[]
  if(a.referenceSha256)comparison.push('基线 SHA-256 · '+a.referenceSha256)
  if(!reject&&!pilot&&['similar','different'].includes(a.condition)){
   demand(a.baseline?.issues?.length===0&&a.delta,'缺少有效基线记录')
   if(a.baseline.duration!=null)demand(Math.abs(num(a.baseline.duration,.01,120,'基线时长异常')-dur)<=.1010000001,'基线时长不符')
   if(a.sha256&&a.referenceSha256)demand(a.sha256.toLowerCase()!==a.referenceSha256.toLowerCase()||offset!==(a.referenceOffsetSec??0),'同一录音片段不能作独立对照')
   comparison.push('报告内对照结果 · '+(a.condition==='similar'?'与基线接近':'与基线有差异')+'，频谱距离 '+num(a.delta.spectralDistance,0,10)+'，电平差 '+num(a.delta.rmsDb,-240,240)+' dB。')
  }
  const caption=s(a.observationZh??'',100,'声学记录说明',true)
  const labels=['单次冲击','重复冲击','整体音量变化','窄带音调变化','未检出典型变化','明显削波','录音质量不足','宽带高频声','持续窄带声','频谱分布变化']
  const declaredRisk=hazard.test(caption)||a.events.some(e=>typeof e?.kind==='string'&&hazard.test(e.kind))
  const observation=uncertain?'声型证据不足':reject?'质量不足，拒绝声学判断':labels.includes(caption)?caption:events.length?'声学事件待核实':'声学记录待核实'
  return {duration:dur,offset,issues,comparison,reject,observation,declaredRisk,
    events,condition:a.condition||null,hash:a.sha256||null,source:a.source||a.clip?.source||'unknown'}
 }
 const toolCases={
  101:['来料确认超时','缺料、信号延迟或等待窗口过短都可能造成超时。','核对到料信号变化、工序开始时刻与等待窗口。'],
  102:['防护信号异常','工位记录了防护信号丢失，当前人身与设备状态未知。','转交现场安全负责人核实，保留原始状态与事件记录。'],
  201:['轴跟随偏差超限','反馈异常、负载变化和轨迹突变都可能扩大跟随误差。','对照原始指令、编码器、转速与负载记录，检查时钟和反馈来源。'],
  202:['工具动作前未稳定','定位响应和工序时间窗口可能不匹配。','复核定位完成信号与工步切换时间。'],
  301:['拧紧扭矩确认失败','扭矩未达到目标，或达到后保持时间不足。仅凭报警无法区分打滑、工件差异和测量问题。','核对同一工步的扭矩–转角曲线、目标值、保持时间及批头点检记录。'],
  302:['胶路压力未确认','供胶压力变化、反馈延迟或阀门响应都可能影响确认。','核对同一胶路的压力、开阀时刻和出胶记录。'],
  303:['真空建立超时','密封、气源与检测信号都可能影响吸附确认。','对照真空曲线、工件到位记录及传感器时间戳。'],
  304:['释放确认超时','释放反馈未在确认窗口结束前到达。','核对持件与释放确认记录、对应工步及负载状态。'],
  401:['仿真周期被中止','记录在中止帧截断，不能推断后续动作。','核对操作说明和中止前的事件。']
 }
 function build(input){
  demand(input&&typeof input==='object','工单格式无效')
  const title=s(input.title,80,'工单标题'),asset=s(input.asset,50,'工位代号'),notes=s(input.notes??'',1400,'描述',true)
  const log=logs(input.log??''),evidence=[],timeline=[]
  let m=null,a=null
  inspect(input)
  if(input.motion){
   const list=motion.read(input.motion)
   m=list[input.runIndex??0]
   demand(m&&Number.isInteger(input.runIndex??0),'请选择一个有效运动批次')
  }
  if(input.audio)a=audio(input.audio)
  const types=[m?'M':'',a?'A':'',log.length?'L':''].filter(Boolean)
  demand(types.length||notes,'请提供记录、录音、日志或现场描述')
  let isHazard=input.riskFlag===true||hazard.test([title,asset,notes,...log.map(l=>l.text)].join('\n').normalize('NFKC'))
  const offsets={M:0,A:num(input.audioMs??0,-86400000,86400000),L:num(input.logMs??0,-86400000,86400000),N:0}
  const timed=[m?.events?.length,a?.events.length,log.some(l=>l.ms!=null)].filter(Boolean).length
  const sync=input.sync===true&&timed>=2
  const warnings=[]
  function add(src,heading,details,items){
   const id=src+'1'
   const d={id,src,label:names[src],heading,details};evidence.push(d)
   items.forEach((e,k)=>{
    let start=e.ms==null?null:e.ms+(sync?offsets[src]:0),end=e.endMs==null?start:e.endMs+(sync?offsets[src]:0)
    timeline.push({id,index:k+1,src,start,end,local:e.ms,text:e.text,kind:e.kind,code:e.code??null,step:e.step??null,
     ...(src==='L'?{line:e.line,level:e.level}:{})})
   })
  }
  if(m){
   add('M',m.headline,m.observations,m.events)
   warnings.push(...m.gaps)
   if(m.asset!==asset)warnings.push('工位代号与运动报告设备标识不同。请核对是否为同一对象，防止混用不同工位。')
  }
  if(a){
   add('A',a.observation,[mmSec(a.duration)+' 秒片段，原录音起点 '+mmSec(a.offset)+' 秒。',...a.issues,...a.comparison,...(a.declaredRisk?['声学材料的文字提示风险，须另行核实。']:[])],a.events)
   warnings.push('声学结果仅为线索。导入报告中的标签和对照声明未经独立核实。')
   if(a.reject)warnings.push('录音质量不足，本单不采用声音推断。')
   else if(!['similar','different'].includes(a.condition))warnings.push('缺少同设备、同工况的正常声音对照。')
  }
  if(log.length)add('L',log.length+' 条日志',log.map(l=>l.text),log)
  if(input.riskFlag===true||notes||hazard.test(title+asset))add('N','使用者描述',[...(input.riskFlag===true?['人工标记潜在风险，暂停常规研判。']:[]),...(hazard.test(title+asset)?[title,asset]:[]),...(notes?[notes]:[])],[])
  if(sync)timeline.sort((a,b)=>(a.start??Infinity)-(b.start??Infinity))
  else if(types.length>1)warnings.push('未确认各来源时钟，按来源分组，不推断跨源先后。')
  if(log.some(l=>l.ms===null))warnings.push('无时标日志仅按原文顺序展示。')
  if(m?.source==='simulation'&&types.length>1)warnings.push('运动数据来自仿真，其他材料不能将其转换为实机证据。')
  if(input.sync===true&&!sync)warnings.push('可用的带时标来源不足两种，本单未应用时间偏移。')
  const alarm=timeline.find(e=>e.kind==='alarm'),res=timeline.find(e=>e.kind==='residual')
  const status=m?.events.find(e=>e.kind==='status'),range=m?.events.find(e=>e.kind==='range')
  const comm=log.find(logRules.communication)
  if(a&&(a.declaredRisk||hazard.test([a.observation,...a.issues,...a.events.map(e=>e.text)].join(' '))))isHazard=true
  const door=timeline.some(e=>e.kind==='alarm'&&e.code===102)
  if(door)isHazard=true
  const triage=isHazard?null:logRules.analyze(log)
  if(triage)warnings.push(...triage.issues)
  const candidates=[]
  const consider=(label,why,check,refs)=>candidates.push({label,why,check,refs})
  if(isHazard){
   const riskRefs=evidence.filter(e=>hazard.test([e.heading,...e.details,...timeline.filter(r=>r.src===e.src).map(r=>r.text)].join(' '))||
    e.src==='M'&&door||e.src==='A'&&a?.declaredRisk||e.src==='N'&&input.riskFlag===true).map(e=>e.id)
   if(!riskRefs.length){
    riskRefs.push(...evidence.filter(e=>e.src==='L'||e.src==='N').map(e=>e.id))
    warnings.push('风险提示来自多个字段的组合，请人工核对原文。')
   }
   consider('转交现场安全负责人','材料提示潜在危险，常规研判已暂停。','依现场应急预案处理，由授权人员独立核实。这里没有控制或复产权限。',riskRefs)
  }else{
   if(alarm){
    const c=toolCases[alarm.code]||['工位存在异常记录','仅确认报警记录存在。','按对应版本的工艺定义核对工步。']
    consider(...c,['M1'])
    if(!res&&m.type==='edge')warnings.push('未标出持续轴残差，仍须独立核对工位报警。')
   }
   if(res||status&&!alarm)consider(res?'轴反馈与预测持续偏离':'轴状态需要复核',res?'负载变化、采样偏移或模型覆盖不足都可能造成残差。':'状态命中只给出复核线索。','核对同一时刻的指令与反馈、驱动记录、负载及对照工况。',['M1'])
   if(range&&!res&&!alarm)consider('标定行程覆盖不足','部分指令在标定范围外，模型解释能力受限。','查找已有的宽行程正常记录重新标定，再用独立动作验证。',['M1'])
   if(triage?.first){
    const first=triage.first
    consider('结构化报警记录待复核',first.ref+'（原文第 '+first.line+' 行，'+first.ms+' ms）记录 '+first.level+' · '+first.code+'。仅按级别和原文顺序定位，不能据此认定起因。','核对同版本报警表、所在工步及相邻记录，查明是否为转发、重复上报或后续报警。',['L1'])
   }
   if(comm)consider('通信与事件时序待核',comm.ref+'（原文第 '+comm.line+' 行）含通信相关字样，设备状态与采集链路仍需分别核实。','对照两端的原始收发记录、时钟和采集空档，核实该条是否仅为提示或历史状态。',['L1'])
   if(a&&!a.reject&&(a.events.length||a.condition==='different'))consider('声音变化需要对照','声音可能来自正常工序、负载变化或邻机干扰，无法单独确定部件。','比较同工况基线和动作节拍，并用独立记录核对声源。',['A1'])
   if(!candidates.length)consider('尚无足够证据锁定方向','现有材料不足以判断具体故障，也无法证明设备正常。','补充可定位时间的原始报警、正常对照及独立检查记录。',evidence.map(x=>x.id))
  }
  const route=isHazard?'S05':alarm||res?'S04':comm?'S02':a?'S08':'S01'
  const urgent=isHazard||!!alarm||!!res||!!status||!!triage?.first
  const state=isHazard?'安全升级':urgent?'优先复核':a?.reject?'需重新采样':candidates[0].label.includes('足够')?'待补证':'待核对'
  const links=[]
  // Point coincidences are descriptive only. Cross-source order requires explicit alignment.
  if(sync&&!isHazard){
   const targets=timeline.filter(e=>['alarm','residual','status'].includes(e.kind))
   const tests=timeline.filter(e=>['A','L'].includes(e.src)&&e.start!=null)
   for(let e of targets.slice(0,100)){
    for(let f of tests){
     if(e.src===f.src)continue
     const gap=Math.max(0,f.start-e.end,e.start-f.end)
     if(gap<=50)links.push({ref:e.id+'-'+e.index,near:f.id+'-'+f.index,gapMs:ms(gap)})
     if(links.length>=40)break
    }
    if(links.length>=40)break
   }
  }
  return {title,asset,m,a,route,state,urgent,isHazard,sync,offsets,candidates,warnings:[...new Set(warnings)],links,evidence,timeline,types,triage}
 }
 const mmSec=n=>+n.toFixed(3)
 const answers=['线索得到支持','线索被排除','证据不足','转交安全负责人']
 // Two historical labels can disappear after an updated log rule. Reconstruct
 // their 2.3 eligibility on restore only. Never trust a saved "legacy" flag.
 function formerChoice(target,c){
  if(c.isHazard||!c.triage)return null
  const oldComm=c.timeline.some(e=>e.src==='L'&&/通信.{0,6}超时|网络.{0,6}超时|断开|丢包|离线|timeout|disconnected|link down/i.test(e.text))
  if(oldComm&&target==='通信与事件时序待核')return {refs:['L1']}
  if(!oldComm&&target==='尚无足够证据锁定方向'&&c.candidates.every(x=>x.refs.length===1&&x.refs[0]==='L1'))return {refs:c.evidence.map(e=>e.id)}
  return null
 }
 function note(data,c,restoring=false){
  inspect(data)
  const target=s(data.target??c.candidates[0].label,80,'复核对象')
  const current=c.candidates.find(x=>x.label===target)
  const choice=current||(restoring===true&&formerChoice(target,c))
  demand(choice,'请复核本单已有线索')
  const who=s(data.who,32,'复核代号'),basis=s(data.basis,550,'复核依据')
  demand(answers.includes(data.decision),'请选复核结果')
  demand(!c.isHazard||data.decision===answers[3],'风险工单只允许转交安全负责人')
  demand(!(hazard.test(basis)||hazard.test(who))||data.decision===answers[3],'复核内容含潜在危险，请先转交安全负责人。')
  demand(Array.isArray(data.refs)&&data.refs.length>0&&data.refs.every(id=>c.evidence.some(e=>e.id===id)),'须引用本单的证据编号')
  const eventRef=s(data.eventRef??'',32,'引用事件',true)
  if(eventRef){
   const event=c.timeline.find(e=>e.id+'-'+e.index===eventRef)
   demand(event,'引用事件不存在，请从本单时间线选择。')
   demand(data.refs.includes(event.id),'引用事件时须同时勾选对应的证据 '+event.id+'。')
  }
  if(answers.slice(0,2).includes(data.decision)){
   demand(!target.includes('尚无足够')&&data.refs.some(id=>choice.refs.includes(id)),'需选取该线索的直接证据，材料不足时请选择证据不足。')
  }
  demand(typeof data.when==='string'&&Number.isFinite(Date.parse(data.when))&&new Date(data.when).toISOString()===data.when,'复核时间无效')
  if(!current){
   const notice='保留了旧版规则下的复核意见，原线索已不匹配当前规则。请按现有材料重新复核。'
   if(!c.warnings.includes(notice))c.warnings.push(notice)
  }
  return {target,who,basis,decision:data.decision,refs:[...new Set(data.refs)],when:s(data.when,40,'时间'),
   ...(eventRef?{eventRef}:{}),...(!current?{legacy:true}:{})}
 }
 return {build,sec,names,logs,audio,answers,note,safe}
})()
if(typeof module!=='undefined')module.exports=Desk
