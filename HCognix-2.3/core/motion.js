'use strict'
// Read-only adapters. Output event times are ms from the first frame of ONE run.
const Motion=(()=>{
 const perRun=2048, perFile=8192
 function check(value,msg='报告字段不正确'){if(!value)throw new Error('运动记录 · '+msg)}
 const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
 const num=(v,lo=0,hi=1e12)=>Number.isFinite(v)&&v>=lo&&v<=hi
 const int=(v,lo,hi)=>Number.isInteger(v)&&num(v,lo,hi)
 const near=(x,y)=>num(x)&&Math.abs(x-y)<=1e-8+Math.abs(y)*1e-12
 const arr=(a,lo=0,hi=perRun)=>Array.isArray(a)&&a.length>=lo&&a.length<=hi
 const label=v=>typeof v==='string'&&/^[\p{L}\p{N}_][\p{L}\p{N}_.-]{0,63}$/u.test(v)
 const axisID=id=>typeof id==='string'&&String(+id)===id&&int(+id,1,32767)
 const fmt=v=>String(+v.toPrecision(6))
 const ms=v=>+v.toFixed(7)
 const cause={101:'来料等待超时',102:'防护门信号断开',201:'轴跟随误差越限',202:'定位未稳定',301:'拧紧扭矩未达到或保持不足',302:'胶路压力确认超时',303:'真空建立超时',304:'释放确认超时',305:'关阀确认超时',401:'人工中止模拟'}
 const stationLabels={screw:'自动拧紧',pick:'上下料',glue:'轮廓点胶'}
 function alarm(code,step,t0,t1,torque){
  check(int(code,-0xffffffff,0xffffffff)&&code!==0&&int(step,1,256),'工位码或工步无效')
  const measured=torque===undefined?'':'，模拟扭矩 '+fmt(torque)+' N·m'
  return {ms:t0,endMs:t1,kind:'alarm',code,step,text:'第 '+step+' 步 AF'+code+' · '+(cause[code]||'未映射工位码')+measured}
 }
 function source(r){
  check(obj(r)&&['simulation','bench_unverified'].includes(r.source)&&label(r.asset)&&label(r.run),'来源、设备或运行标识无效')
 }
 function eventSort(a,b){return a.ms-b.ms||a.endMs-b.endMs}
 function result(r){
  check(r.events.length<=perRun,'每个运行最多接收 2048 条事件，请分段复核')
  r.events.sort(eventSort)
  const first=r.events.find(e=>e.kind==='alarm')
  if(first)r.observations.unshift(first.text)
  if(r.type==='edge'){
   const count=k=>r.events.filter(e=>e.kind===k).length
   const residuals=count('residual'),ranges=count('range'),status=count('status')
   r.observations.push('共 '+r.metrics.length+' 轴，持续残差 '+residuals+' 段，行程外 '+ranges+' 段，轴状态记录 '+status+' 段。')
   const top=r.metrics.reduce((m,z)=>z.peakMm>m.peakMm?z:m)
   r.observations.push(top.axis+' 轴绝对残差峰值最大，为 '+fmt(top.peakMm)+' mm。')
   const speeds=r.metrics.filter(z=>z.speedExcess>0)
   if(ranges||speeds.length)r.gaps.push('部分行程或指令峰速超出标定范围，请核对适用工况。')
   if(speeds.length)r.observations.push('超过标定峰速的采样数为 '+speeds.map(z=>z.axis+' 轴 '+z.speedExcess+' 帧').join('、')+'。')
   if(status)r.gaps.push('需对照本设备版本和状态位定义复核状态字。')
   if(first&&!residuals)r.observations.push('工位有报警，位置残差未触发持续复核规则。')
   r.headline=first?'工位报警 AF'+first.code:status?'轴状态待核对':residuals?'持续残差 '+residuals+' 段':ranges||speeds.length?'超出标定范围':'未见持续残差'
  }
  if(first)r.gaps.push('需核对原始工步信号、工具记录和独立检修证据。')
  r.gaps.push(r.source==='simulation'?'仿真数据只用于验证复核流程。':'台架信息尚未实机验证，请核对时间基准、轴映射和实际工况。')
  return r
 }
 function axisflow(d){
  check(d.source==='simulation'&&typeof d.station==='string'&&Object.hasOwn(stationLabels,d.station)&&d.dtMs===1,'AxisFlow 工位或来源不正确')
  check(['none','guard','freeze','missing',({screw:'slip',glue:'blocked',pick:'vacuum'})[d.station]].includes(d.scenario),'仿真场景无效')
  check(int(d.plannedMs,1,120000)&&int(d.endMs,0,d.plannedMs)&&int(d.step,1,256)&&int(d.planned,1,256)&&int(d.finished,0,d.planned))
  check(arr(d.maxErrorMm,3,3)&&d.maxErrorMm.every(v=>num(v))&&num(d.peakMmSec)&&arr(d.events,1,600),'轴误差或事件超限')
  const fault=d.status==='fault'
  check(fault?int(d.faultCode,1,0xffffffff)&&Object.hasOwn(cause,d.faultCode):d.status==='done'&&d.faultCode===0&&d.endMs===d.plannedMs&&d.planned===d.finished,'运行状态与完成量或工位码不一致')
  const records=[],stepNames=['来料确认','直线移位','圆弧插补','定扭拧紧','延时等待','建立真空','释放工件','打开胶阀','关闭胶阀','回位确认']
  let last=-1,step=0,codes=0,ok=0,confirmed=0,done=false
  for(const e of d.events){
   check(obj(e)&&!done&&int(e.t,Math.max(0,last),d.endMs),'事件时间错误')
   last=e.t
   if(e.code!==undefined){
    check(fault&&e.t===d.endMs&&e.code===d.faultCode&&!codes++,'报警与终帧不一致')
    records.push(alarm(e.code,d.step,e.t,e.t))
   }else if(e.ok===true){
    check(!codes&&(e.step===undefined?e.t===d.endMs&&d.status==='done':e.step===step),'工步确认与终帧不一致')
    if(e.step!==undefined){check(step>confirmed,'工步确认重复');confirmed=step;ok++}else done=true
    records.push({ms:e.t,endMs:e.t,kind:'step',step:e.step??d.step,text:e.step?'第 '+step+' 步工艺已确认':'仿真周期完成'})
   }else{
    check(!codes&&e.step===step+1&&e.t>=1,'工步不连续')
    step=e.step
    records.push({ms:e.t,endMs:e.t,kind:'step',step,text:'第 '+step+' 步 · '+(stepNames.includes(e.msg)?e.msg:'工序开始')})
   }
  }
  check(done===!fault&&codes===Number(fault)&&ok===d.finished&&(step===d.step||d.endMs===0&&d.step===1&&d.faultCode===401),'工步数量或终帧标志不一致')
  const heading=stationLabels[d.station]
  return result({type:'axisflow',source:d.source,asset:'AxisFlow-XYZ-SIM',run:d.station+'-'+d.scenario,durationMs:d.endMs,
   headline:heading+(fault?' · AF'+d.faultCode:' · 仿真完成'),events:records,
   observations:[heading+'已确认 '+d.finished+'/'+d.planned+'，原计划 '+d.plannedMs+' ms。','XYZ 最大轴跟随误差分别为 '+d.maxErrorMm.map(fmt).join(' / ')+' mm。'],
   metrics:d.maxErrorMm.map((peakMm,i)=>({axis:'XYZ'[i],peakMm,rmseMm:null,beyond:null,speedExcess:null})),
   gaps:['本报告仅含跟随误差摘要，未提供逐帧反馈与模型残差。']})
 }
 function frameBounds(q,n){
  check(obj(q)&&int(q.first,0,n-1)&&int(q.last,q.first,n-1),'区段帧号不正确')
 }
 function bounds(q,n,dt){
  frameBounds(q,n)
  check(near(q.start_s*1e3,q.first*dt)&&near(q.end_s*1e3,q.last*dt)&&num(q.start_s)&&num(q.end_s),'区段时钟不一致')
 }
 function init(d,n,dt){
  source(d)
  check(int(n,20,360003)&&num(dt,.000099999999,10000),'时钟或样本数不正确')
  return {type:'edge',source:d.source,asset:d.asset,run:d.run,durationMs:ms((n-1)*dt),events:[],metrics:[],gaps:[],observations:[]}
 }
 function metric(r,axis,peakMm,rmseMm,beyond,speedExcess,n){
  check(label(axis)&&!r.metrics.some(m=>m.axis===axis)&&num(peakMm)&&num(rmseMm,0,peakMm+1e-7)&&int(beyond,0,n)&&int(speedExcess,0,n-1),'轴名或误差统计不正确')
  r.metrics.push({axis,peakMm,rmseMm,beyond,speedExcess})
 }
 function axisEvent(dt,kind,axis,q,peak,pTime,step){
  check(num(peak),'峰值无效')
  const labels={residual:'残差越线，峰值 ',range:'超出标定行程，最大超出 ',status:'状态字记录，区段峰值 '}
  const value=kind==='status'?'0x'+peak.toString(16).toUpperCase():fmt(peak)+' mm'
  const extra=step===undefined||step===null?{}:{step}
  return {kind,ms:ms(dt*q.first),endMs:ms(dt*q.last),text:axis+' 轴'+labels[kind]+value+(pTime==null?'':'（'+fmt(pTime)+' ms）'),...extra}
 }
 function unionCount(items){
  let end=-1,total=0
  for(let s of items.slice().sort((a,b)=>a.first-b.first)){
   total+=Math.max(0,s.last-Math.max(s.first,end+1)+1)
   end=Math.max(s.last,end)
  }
  return total
 }
 function single(d){
  const n=d.n,dt=d.dt*1000,r=init(d,n,dt),s=d.summary,af=d.format==='axisflow'
  check(n<=120001&&num(d.dt)&&d.hardwareValidated===false&&(af||d.format==='pulses')&&(!af||d.source==='simulation'&&dt===1),'记录格式或来源冲突')
  check(obj(s)&&arr(s.station)&&arr(d.axes,1,64)&&label(d.calRun)&&d.calRun!==d.run,'标定、运行标识或轴数无效')
  check(obj(d.units)&&d.units.position==='mm'&&d.units.time==='s'&&d.units.torque==='N·m','需要 mm、s 和 N·m')
  if(af)check(d.asset==='AxisFlow-XYZ-SIM'&&d.axes.length===3&&d.axes.every((a,i)=>obj(a)&&a.name==='XYZ'[i]&&a.id===String(i+1)),'仿真轴映射错误')
  const ids=new Set(),ranges=[],statuses=[],weak=[],unmatched=[]
  let anomalies=0,volume=0,referenceStatus=null
  for(const a of d.axes){
   check(obj(a)&&axisID(a.id)&&!ids.has(a.id)&&num(a.threshold)&&a.threshold>0&&int(a.hold,1,10000)&&num(a.baseline)&&obj(a.model))
   ids.add(a.id)
   metric(r,a.name,a.peak,a.rmse,a.beyond,a.excessSpeed,n)
   check(int(a.peakIndex,0,n-1)&&near(a.atSec,a.peakIndex*d.dt)&&int(a.statusCount,0,n)&&int(a.nonzeroStatus,a.statusCount,n),'轴峰值或状态统计无效')
   if(a.rmse>=a.baseline||a.model.boundary===true)weak.push(a.name)
   if(a.nonzeroStatus>a.statusCount)unmatched.push(a.name)
   for(let [kind,series,expected] of [['residual',a.intervals,null],['range',a.ranges,a.beyond],['status',a.statusEvents,a.statusCount]]){
    check(arr(series)&&(volume+=series.length)<=perRun*3,'区段数量超限')
    let prev=-1,cnt=0
    for(const q of series){
     frameBounds(q,n)
     check(q.first>prev&&int(q.peakAt,q.first,q.last)&&num(q.peak)&&q.peak>0,'区段重叠或峰值帧错误')
     cnt+=q.last-q.first+1;prev=q.last
     if(kind==='residual'){
      check(q.peak>a.threshold&&q.peak<=a.peak+1e-8&&q.last-q.first+1>=a.hold,'连续帧或阈值与复核段不一致')
      anomalies++
     }else if(kind==='range')ranges.push(q)
     else {check(af?q.peak===1:int(q.peak,1,0xffffffff));statuses.push(q)}
     if(!(af&&kind==='status'))r.events.push(axisEvent(dt,kind,a.name,q,q.peak,q.peakAt*dt))
    }
    check(expected===null||cnt===expected,'区间长度与统计不一致')
   }
   if(af){
    check(a.statusCount===a.nonzeroStatus,'工位标志未计入状态')
    const spans=a.statusEvents.map(q=>q.first+':'+q.last).join('/')
    check(referenceStatus===null||spans===referenceStatus,'工位状态与轴镜像不符');referenceStatus=spans
   }
  }
  check(af?s.flags===0?s.station.length===0:s.station.length>0:s.station.length===0,'工位码与状态不一致')
  check(unionCount(ranges)===s.outsideFrames&&unionCount(statuses)===s.flags&&anomalies===s.problems,'全轴统计与区段不一致')
  let last=-1
  const starts=new Set()
  for(const e of s.station){
   check(obj(e)&&int(e.frame,last+1,n-1)&&near(e.sec,e.frame*d.dt)&&num(e.torque,-1e9,1e9)&&d.axes[0].statusEvents.some(q=>q.first<=e.frame&&q.last>=e.frame),'工位报警时刻不一致')
   last=e.frame;starts.add(e.frame)
   r.events.push(alarm(e.code,e.step,ms(dt*e.frame),ms(dt*e.frame),e.torque))
  }
  if(af)check(d.axes[0].statusEvents.every(q=>starts.has(q.first)),'工位事件起点缺失')
  if(weak.length)r.gaps.push(weak.join('、')+' 轴未改善误差基线或拟合触及边界。')
  if(unmatched.length)r.gaps.push(unmatched.join('、')+' 轴含未命中掩码的非零状态。')
  return result(r)
 }
 function batch(d){
  const dt=d.period_ms,af=d.input_kind==='axisflow',ids=obj(d.axes)?Object.keys(d.axes):[]
  check(arr(ids,1,64)&&ids.every(id=>axisID(id)&&obj(d.axes[id])&&num(d.axes[id].review_mm)&&d.axes[id].review_mm>0),'批次轴表无效')
  check(obj(d.calibration)&&label(d.calibration.run)&&arr(d.runs,1,32)&&d.hardware_validated===false&&(af?d.source==='simulation'&&dt===1:d.input_kind==='pulse'),'批次类型、标定或运行数量无效')
  if(af)check(d.asset==='AxisFlow-XYZ-SIM'&&ids.length===3&&ids.every((id,i)=>id===String(i+1)&&d.axes[id].name==='XYZ'[i]),'仿真批次轴映射错误')
  check(typeof d.model_sha256==='string'&&/^[a-f0-9]{64}$/.test(d.model_sha256),'批次模型标识无效')
  const seen=new Set([d.calibration.run])
  let total=0
  return d.runs.map(b=>{
   check(obj(b)&&b.source===d.source&&b.asset===d.asset&&b.hardware_validated===false&&!seen.has(b.run)&&b.model_sha256===d.model_sha256,'批次来源、设备、模型或运行标识冲突')
   seen.add(b.run)
   const n=b.frames,r=init(b,n,dt),groups=new Map(),station=[]
   check(n*ids.length<=360003&&num(b.duration_s)&&near(b.duration_s*1000,(n-1)*dt)&&obj(b.axes)&&Object.keys(b.axes).length===ids.length,'运行时长或轴数无效')
   check(arr(b.steps,af?1:0,af?256:0)&&arr(b.events)&&b.steps.length+b.events.length<=perRun&&(total+=b.steps.length+b.events.length)<=perFile,'请检查工步与事件数量')
   let step=0,last=-1
   for(const e of b.steps){
    bounds(e,n,dt)
    check(e.step===++step&&e.first===last+1,'工步记录中断')
    last=e.last
    r.events.push({ms:ms(e.first*dt),endMs:ms(last*dt),kind:'step',step,text:'第 '+step+' 步'})
   }
   check(!af||last===n-1,'工步覆盖不全')
   const at=i=>af?b.steps.find(s=>s.last>=i).step:null
   for(const id of ids){
    const a=b.axes[id]
    check(obj(a)&&id===a.axis_id&&a.axis===d.axes[id].name&&a.review_mm===d.axes[id].review_mm,'批次轴标识或复核阈值冲突')
    metric(r,a.axis,a.max_abs_residual_mm,a.model_rmse_mm,a.beyond_calibration,a.excess_speed_samples,n)
    check(int(a.peak_index,0,n-1)&&near(a.peak_s,a.peak_index*dt/1000)&&a.peak_step===at(a.peak_index)&&num(a.peak_residual_mm,-1e12)&&near(Math.abs(a.peak_residual_mm),a.max_abs_residual_mm),'轴峰值与帧号不一致')
    check(int(a.nonzero_status_samples,0,n)&&int(a.flagged_samples,0,a.nonzero_status_samples)&&arr(a.review_intervals)&&a.review_intervals.length===a.review_segments,'轴状态或复核区段计数无效')
    check(num(a.baseline_rmse_mm)&&typeof a.better_than_command==='boolean')
    if(!a.better_than_command)r.gaps.push(a.axis+' 轴模型误差未改善指令基线。')
    groups.set(id,{residual:[],range:[],status:[]})
   }
   for(const e of b.events){
    bounds(e,n,dt)
    check(e.run===b.run&&e.frame_count===e.last-e.first+1&&e.start_step===at(e.first)&&e.end_step===at(e.last),'区段工步、运行或帧数不一致')
    if(e.kind==='station_fault'){
     check(af&&e.axis_id===''&&e.axis===''&&(!station.length||e.first>station[station.length-1].last),'工位报警重复或格式错误')
     station.push(e)
     r.events.push(alarm(e.fault_code,e.start_step,ms(e.first*dt),ms(e.last*dt)))
     continue
    }
    check(groups.has(e.axis_id)&&e.axis===b.axes[e.axis_id].axis&&['residual','range','status'].includes(e.kind),'事件种类或轴号无效')
    const g=groups.get(e.axis_id)[e.kind]
    check(!g.length||g[g.length-1].last<e.first,'同轴同类事件交叠')
    g.push(e)
    if(e.kind==='status'){
     check(!af&&typeof e.status==='string'&&/^0x[0-9a-f]{8}$/i.test(e.status)&&+e.status>0,'状态字无效')
     r.events.push(axisEvent(dt,e.kind,e.axis,e,+e.status,null))
    }else{
     check(num(e.peak_s)&&num(e.peak_mm)&&e.peak_mm>0,'区段峰值无效')
     const i=Math.round(e.peak_s*1000/dt)
     check(int(i,e.first,e.last)&&near(e.peak_s*1000,i*dt)&&e.peak_step===at(i),'峰值工步或时钟无效')
     if(e.kind==='residual'){
      const a=b.axes[e.axis_id],q=a.review_intervals[g.length-1]
      bounds(q,n,dt)
      check(q.first===e.first&&q.last===e.last&&q.peak_mm===e.peak_mm&&e.peak_mm>a.review_mm&&e.peak_mm<=a.max_abs_residual_mm+1e-8,'残差复核段不匹配')
     }
     r.events.push(axisEvent(dt,e.kind,e.axis,e,e.peak_mm,i*dt,e.peak_step))
    }
   }
   check(unionCount(station)===b.station_fault_frames,'工位报警统计不一致')
   for(const [id,g] of groups){
    const a=b.axes[id]
    check(g.residual.length===a.review_segments&&unionCount(g.range)===a.beyond_calibration&&unionCount(af?station:g.status)===a.nonzero_status_samples,'批次区段与轴统计不符')
   }
   return result(r)
  })
 }
 function read(d){
  check(obj(d),'请导入 JSON 对象')
  switch(d.schema){
   case 'axisflow.run/1':return [axisflow(d)]
   case 'edgemotion.review/3.1':return [single(d)]
   case 'edgemotion.batch/3.1':return batch(d)
   default:throw new Error('运动记录 · 缺少或不支持的 schema')
  }
 }
 return Object.freeze({read})
})()
if(typeof module!=='undefined'&&module.exports)module.exports=Motion
