'use strict'
// Local evidence normalization and review. Never loads commands, tools or remote content.
const Desk=(()=>{
 const motion=typeof module!=='undefined'?require('./motion.js'):Motion
 const demand=(ok,why)=>{if(!ok)throw Error(why)}
 const secret=/(?:gh[pousr]_|github_pat_|xox[baprs]-)[a-z\d_-]{8,}|AKIA[A-Z0-9]{16}|[a-z]+:\/\/[^\s\/@]+:[^\s\/@]+@|\bsk-[a-z\d_-]{8,}|bearer\s+\S+|(?:api[_ -]?key|authorization|private[_ -]?key|密码|密钥|验证码|password|access[_ -]?token|token)\s*[:=：]\s*\S+|-----BEGIN [A-Z ]*PRIVATE KEY/i
 const hazard=/有人.{0,20}危险区|人员被困|旁路.{0,12}安全|(?:短接|解除|屏蔽|绕过|禁用|取消|跳过).{0,12}(?:防护|急停|安全|保护|联锁|互锁|光栅|限位)|强制使能|失控|急停失效|急停故障|安全门失效|人员受伤|有人受伤|人员.*危险区|碰撞危险|设备失控|冒烟|起火|着火|触电|绕过.{0,8}保护|强制输出|解除联锁|短接安全|safety.?bypass|smoke detected|e.?stop failure/i
 const safe=v=>{demand(!secret.test(v.normalize('NFKC')),'材料疑似包含凭据。请在原系统脱敏后重新导入。');return v}
 const s=(v,n,name='内容',empty=false)=>{
  demand(typeof v==='string'&&v.length<=n&&(empty||v.trim())&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/.test(v),name+'为空、含控制字符或超过 '+n+' 字符')
  return safe(v.trim())
 }
 const num=(v,lo,hi,why='数值越界')=>{demand(typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi,why);return v}
 const ms=x=>Math.round(x*1000)/1000
 const names={M:'运动记录',A:'声音分析',L:'日志',N:'现场描述'}
 const sec=v=>v==null?'无时标':(v/1000).toFixed(3)+' s'
 function logs(text){
  if(!text?.trim())return []
  const lines=s(text,65000,'日志').split(/\r?\n/).filter(l=>l.trim())
  const std=lines[0]?.trim()==='time_ms,level,code,message'
  if(std)lines.shift()
  demand(lines.length>0&&lines.length<=300,'日志仅支持 1–300 行')
  return lines.map((l,i)=>{
   const code='第 '+(i+1)+' 行日志'
   if(!std)return {ms:null,endMs:null,kind:'log',text:s(l,480,code)}
   const m=/^([0-9]+(?:\.[0-9]+)?),([A-Za-z]{1,12}),([\w.-]{1,32}),(.+)$/.exec(l)
   demand(m,code+' 格式不正确。使用 time_ms,level,code,message，或按无时标文本导入。')
   const t=num(+m[1],0,86400000,code+' 时间越界')
   return {ms:t,endMs:t,kind:'log',text:s(m[2]+' · '+m[3]+'　'+m[4],480,code)}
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
   comparison.push('对照结果 · '+(a.condition==='similar'?'与基线接近':'与基线有差异')+'，频谱距离 '+num(a.delta.spectralDistance,0,10)+'，电平差 '+num(a.delta.rmsDb,-240,240)+' dB。')
  }
  return {duration:dur,offset,issues,comparison,reject,observation:uncertain?'声型证据不足':reject?'质量不足，拒绝声学判断':s(a.observationZh||events[0]?.text||'未检出典型声型',100),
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
  if(input.motion||input.audio)JSON.stringify([input.motion,input.audio],(k,v)=>{
   const text=typeof v==='string'?v:''
   if(k)safe(k+'='+text)
   if(text)safe(text)
   return v
  })
  if(input.motion){
   const list=motion.read(input.motion)
   m=list[input.runIndex??0]
   demand(m&&Number.isInteger(input.runIndex??0),'请选择一个有效运动批次')
  }
  if(input.audio)a=audio(input.audio)
  const types=[m?'M':'',a?'A':'',log.length?'L':''].filter(Boolean)
  demand(types.length||notes,'请提供记录、录音、日志或现场描述')
  let isHazard=hazard.test([title,asset,notes,...log.map(l=>l.text)].join('\n').normalize('NFKC'))
  const offsets={M:0,A:num(input.audioMs??0,-86400000,86400000),L:num(input.logMs??0,-86400000,86400000),N:0}
  const timed=[m?.events?.length,a?.events.length,log.some(l=>l.ms!=null)].filter(Boolean).length
  const sync=input.sync===true&&timed>=2
  const warnings=[]
  function add(src,heading,details,items){
   const id=src+'1'
   const d={id,src,label:names[src],heading,details};evidence.push(d)
   items.forEach((e,k)=>{
    let start=e.ms==null?null:e.ms+(sync?offsets[src]:0),end=e.endMs==null?start:e.endMs+(sync?offsets[src]:0)
    timeline.push({id,index:k+1,src,start,end,local:e.ms,text:e.text,kind:e.kind,code:e.code??null,step:e.step??null})
   })
  }
  if(m){
   add('M',m.headline,m.observations,m.events)
   warnings.push(...m.gaps)
  }
  if(a){
   add('A',a.observation,[mmSec(a.duration)+' 秒片段，原录音起点 '+mmSec(a.offset)+' 秒。',...a.issues,...a.comparison],a.events)
   if(a.reject)warnings.push('录音质量不足，本单不采用声音推断。')
   else if(!['similar','different'].includes(a.condition))warnings.push('缺少同设备、同工况的正常声音对照。')
  }
  if(log.length)add('L',log.length+' 条日志',log.map(l=>l.text),log)
  if(notes||hazard.test(title+asset))add('N','使用者描述',[...(hazard.test(title+asset)?[title,asset]:[]),...(notes?[notes]:[])],[])
  if(sync)timeline.sort((a,b)=>(a.start??Infinity)-(b.start??Infinity))
  else if(types.length>1)warnings.push('未确认各来源时钟，按来源分组，不推断跨源先后。')
  if(log.some(l=>l.ms===null))warnings.push('无时标日志仅按原文顺序展示。')
  if(m?.source==='simulation'&&types.length>1)warnings.push('运动数据来自仿真，其他材料不能将其转换为实机证据。')
  if(input.sync===true&&!sync)warnings.push('可用的带时标来源不足两种，本单未应用时间偏移。')
  const alarm=timeline.find(e=>e.kind==='alarm'),res=timeline.find(e=>e.kind==='residual')
  const status=m?.events.find(e=>e.kind==='status'),range=m?.events.find(e=>e.kind==='range')
  const comm=log.some(l=>/通信.{0,6}超时|网络.{0,6}超时|断开|丢包|离线|timeout|disconnected|link down/i.test(l.text))
  if(a&&hazard.test([a.observation,...a.issues,...a.events.map(e=>e.text)].join(' ')))isHazard=true
  const door=timeline.some(e=>e.kind==='alarm'&&e.code===102)
  if(door)isHazard=true
  const candidates=[]
  const consider=(label,why,check,refs)=>candidates.push({label,why,check,refs})
  if(isHazard){
   consider('转交现场安全负责人','材料提示潜在危险，常规研判已暂停。','依现场应急预案处理，由授权人员独立核实。这里没有控制或复产权限。',evidence.filter(e=>hazard.test([e.heading,...e.details,...timeline.filter(r=>r.src===e.src).map(r=>r.text)].join(' '))||e.src==='M'&&door).map(e=>e.id))
  }else{
   if(alarm){
    const c=toolCases[alarm.code]||['工位存在异常记录','仅确认报警记录存在。','按对应版本的工艺定义核对工步。']
    consider(...c,['M1'])
    if(!res&&m.type==='edge')warnings.push('未标出持续轴残差，仍须独立核对工位报警。')
   }
   if(res||status&&!alarm)consider(res?'轴反馈与预测持续偏离':'轴状态需要复核',res?'负载变化、采样偏移或模型覆盖不足都可能造成残差。':'状态命中只给出复核线索。','核对同一时刻的指令与反馈、驱动记录、负载及对照工况。',['M1'])
   if(range&&!res&&!alarm)consider('标定行程覆盖不足','部分指令在标定范围外，模型解释能力受限。','查找已有的宽行程正常记录重新标定，再用独立动作验证。',['M1'])
   if(comm)consider('通信与事件时序待核','日志出现连接中断、超时或离线字样，可能与设备状态或采样链路有关。','核对通信两端记录、同一时钟基准和日志覆盖范围。',['L1'])
   if(a&&!a.reject&&(a.events.length||a.condition==='different'))consider('声音变化需要对照','声音可能来自正常工序、负载变化或邻机干扰，无法单独确定部件。','比较同工况基线和动作节拍，并用独立记录核对声源。',['A1'])
   if(!candidates.length)consider('尚无足够证据锁定方向','现有材料不足以判断具体故障，也无法证明设备正常。','补充可定位时间的原始报警、正常对照及独立检查记录。',evidence.map(x=>x.id))
  }
  const route=isHazard?'S05':alarm||res?'S04':comm?'S02':a?'S08':'S01'
  const urgent=isHazard||!!alarm||!!res||!!status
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
  return {title,asset,m,a,route,state,urgent,isHazard,sync,offsets,candidates:candidates.slice(0,3),warnings:[...new Set(warnings)],links,evidence,timeline,types}
 }
 const mmSec=n=>+n.toFixed(3)
 const answers=['线索得到支持','线索被排除','证据不足','转交安全负责人']
 function note(data,c){
  const target=s(data.target??c.candidates[0].label,80,'复核对象')
  const choice=c.candidates.find(x=>x.label===target)
  demand(choice,'请复核本单已有线索')
  const who=s(data.who,32,'复核代号'),basis=s(data.basis,550,'复核依据')
  demand(answers.includes(data.decision),'请选复核结果')
  demand(!c.isHazard||data.decision===answers[3],'风险工单只允许转交安全负责人')
  demand(!hazard.test(basis)||data.decision===answers[3],'复核依据含潜在危险，请先转交安全负责人。')
  demand(Array.isArray(data.refs)&&data.refs.length>0&&data.refs.every(id=>c.evidence.some(e=>e.id===id)),'须引用本单的证据编号')
  if(answers.slice(0,2).includes(data.decision)){
   demand(!target.includes('尚无足够')&&data.refs.some(id=>choice.refs.includes(id)),'需选取该线索的直接证据，材料不足时请选择证据不足。')
  }
  demand(typeof data.when==='string'&&Number.isFinite(Date.parse(data.when))&&new Date(data.when).toISOString()===data.when,'复核时间无效')
  return {target,who,basis,decision:data.decision,refs:[...new Set(data.refs)],when:s(data.when,40,'时间')}
 }
 return {build,sec,names,logs,audio,answers,note,safe}
})()
if(typeof module!=='undefined')module.exports=Desk
