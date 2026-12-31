'use strict'
/*
  Independent offline acceptance checks. No third-party modules, no network.
  Input scenarios below are entirely synthetic. No real equipment, user, or token.
  Run from any directory: node qa/accept.cjs path/to/HCognix-source
*/
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict')
const {createHash} = require('node:crypto')
const root = path.resolve(process.argv[2] || path.join(__dirname,'..'))
const pageFile = 'HCognix-2.4.html'
if (!fs.existsSync(path.join(root,pageFile))) throw Error('缺少已构建的 HCognix HTML 文件')
const page = fs.readFileSync(path.join(root,pageFile),'utf8')
const hash=(t,enc='hex')=>createHash('sha256').update(t).digest(enc)
const mod = n => require(path.join(root,'core',n+'.js'))
const Desk = mod('desk'), Book = mod('book'), Report = mod('report')
const sample = n => JSON.parse(fs.readFileSync(path.join(root,'examples','motion',n),'utf8'))
const base = {title:'QA 合成测试　仅供离线验证',asset:'QA-SYN-91'}
const hdr='time_ms,level,code,message\n'
const log=hdr+'100,INFO,READY,演练开始\n\n130,ERROR,C9,通信超时,请求待核\n130,ERROR,C9,通信超时,请求待核\n115,WARN,B2,消息滞后\n118,alarm,C8,测量值缺失'
const job=(x={})=>Desk.build({...base,...x})
const ticket=(x={},history=[])=>Book.make('HC-0091',{...base,...x},history)
const review=(c,x={})=>Desk.note({who:'QA-SYN',basis:'仅合成复核，缺少独立记录',refs:['L1'],decision:'证据不足',when:'2026-12-18T00:00:00.000Z',...x},c)
let failed = 0, passed = 0
function check(tag, label, fn) {
 try { fn(); console.log('PASS',tag,label); passed++ }
 catch(e) { console.error('FAIL',tag,label,'\n ',e.message.slice(0,400)); failed++ }
}
console.log('HCognix 独立离线验收 / 合成输入 / '+process.platform+' '+process.arch+' Node '+process.version)
console.log('HTML '+pageFile+' SHA-256 '+hash(page))
check('A01.1','单文件内嵌脚本摘要匹配，策略禁用网络连接',()=>{
 const scripts=[...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
 assert.equal(scripts.length,1)
 const digest=hash(scripts[0][1],'base64')
 assert.ok(page.includes("script-src 'sha256-"+digest+"'"))
 assert.ok(page.includes("connect-src 'none'"))
 assert.ok(page.includes("default-src 'none'"))
})
check('A01.2','核心与交互源码均已包含在目标 HTML 中',()=>{
 for(const relative of ['core/guard.js','core/triage.js','core/desk.js','core/book.js','core/report.js','ui/app.js']) {
  const js=fs.readFileSync(path.join(root,relative),'utf8')
  assert.ok(page.includes(js),'未同步 '+relative)
 }
})
check('A02.1','仅描述时保持证据不足，禁止无依据的支持结论',()=>{
 const c=job({notes:'自编测试，设备状态未明'})
 assert.deepEqual(c.evidence.map(e=>e.id),['N1'])
 assert.match(c.state,/补证|不足/)
 assert.throws(()=>review(c,{refs:['N1'],decision:'线索得到支持'}))
})
check('A02.2','日志按输入首报，保留实际行号、逆序、重复及消息内逗号',()=>{
 const c=job({log}), s=c.triage
 assert.ok(s && s.structured)
 assert.equal(s.total,5); assert.equal(s.alarmCount,3); assert.equal(s.warnCount,1)
 assert.equal(s.duplicateCount,1); assert.equal(s.reverseCount,1)
 assert.equal(s.first.ref,'L1-2'); assert.equal(s.first.line,4); assert.equal(s.first.ms,130)
 assert.equal(s.first.code,'C9'); assert.match(s.first.text,/通信超时,请求待核/)
 assert.deepEqual(s.context.map(q=>q.ref),['L1-1','L1-2','L1-3'])
 assert.equal(c.timeline.filter(t=>t.src==='L').length,5)
})
check('A02.3','无时标日志不建立跨源时间关系',()=>{
 const c=job({log:'模拟通信超时\n模拟断开',sync:true,logMs:20})
 assert.equal(c.sync,false); assert.equal(c.links.length,0)
 assert.ok(c.timeline.every(t=>t.start===null))
 assert.ok(c.candidates.some(r=>r.label.includes('通信')&&r.refs.includes('L1')))
})
check('A02.4','否定式日志不误报通信',()=>{
 for(const text of ['未发生通信超时','无丢包','no timeout']) {
  const c=job({log:text})
  assert.ok(!c.candidates.some(r=>r.label.includes('通信')),text)
 }
})
check('A02.5','风险内容只给出安全转交候选，禁止常规复核',()=>{
 for(const notes of ['急停失效','安全门故障','急停无效','Ｅ－ＳＴＯＰ　ＦＡＩＬＵＲＥ','人员被困']) {
  const c=job({notes,log})
  assert.equal(c.isHazard,true,notes); assert.equal(c.route,'S05')
  assert.equal(c.candidates.length,1); assert.match(c.candidates[0].label,/安全/)
  assert.ok(c.candidates[0].refs.length>0,notes+' 需指向本单证据')
  assert.ok(!c.triage); assert.throws(()=>review(c))
 }
})
check('A02.6','转交后禁止再追加常规意见，复核依据也筛查风险',()=>{
 const c=job({log})
 assert.throws(()=>review(c,{basis:'Ｅ－ＳＴＯＰ　ＦＡＩＬＵＲＥ'}))
 const handover=review(c,{decision:'转交安全负责人',basis:'仅演练，待授权人员复核'})
 assert.throws(()=>ticket({log},[handover,review(c)]))
 const doc=Report.html(ticket({log},[handover]))
 assert.ok(doc.includes('安全升级')&&!doc.includes('候选研判与复核方向'))
})
check('A02.7','选定时钟后按 50 ms 含端点筛选，未确认时不跨源关联',()=>{
 const motion=sample('AxisFlow-AF301.json')
 const input={motion,log:hdr+'2002,ERROR,A1,合成测试\n2002.01,ERROR,A2,合成测试',logMs:10}
 const c=job(input), synced=job({...input,sync:true})
 assert.equal(c.sync,false); assert.deepEqual(c.links,[])
 assert.equal(synced.sync,true)
 assert.ok(synced.links.some(p=>p.near==='L1-1'&&p.gapMs===50))
 assert.ok(!synced.links.some(p=>p.near==='L1-2'))
})
check('A02.8','低质量声音不提供声学候选',()=>{
 const c=job({audio:{schema:'hcausenet.audio/0.1',condition:'reject',query:{duration:4,issues:['演练削波']},events:[{kind:'模拟声型',start:1,end:2}]}})
 assert.equal(c.a.reject,true); assert.deepEqual(c.a.events,[])
 assert.ok(!c.candidates.some(r=>r.label.includes('声音变化')))
})
check('A03.1','空白材料、标题和工位均受校验',()=>{
 for(const x of [{},{notes:'  '},{title:'',log},{asset:'  ',log}]) assert.throws(()=>job(x))
 assert.ok(job({log}).evidence.length>0)
})
check('A03.2','拒绝标准表头后的畸形行、越界时刻、301 条及超长行',()=>{
 for(const body of [hdr,hdr+'-1,ERROR,A1,合成',hdr+'86400001,ERROR,A1,模拟',hdr+'42,ERROR,仅三列',Array(301).fill('演练').join('\n'),'测'.repeat(481)]) assert.throws(()=>job({log:body}))
 assert.equal(job({log:Array(300).fill('演练').join('\n')}).timeline.length,300)
})
check('A03.3','复核须引用本单真实证据，拒绝空依据及无效时间',()=>{
 const c=job({log})
 for(const x of [{refs:[]},{refs:['M1']},{refs:['L1','N1']},{when:'unknown'},{basis:' '},{who:' '}]) assert.throws(()=>review(c,x))
 assert.deepEqual(review(c).refs,['L1'])
})
check('A04.1','两张独立工单的复核、证据和导出内容互不混入',()=>{
 const a=ticket({log},[review(job({log}))])
 const b=Book.make('HC-0092',{asset:'QA-SYN-92',title:'合成测试乙',notes:'仅乙单可见的演练描述'})
 const [aa,bb]=Book.restore(Book.pack([a,b]))
 assert.deepEqual(aa.history,a.history); assert.deepEqual(bb.history,[])
 assert.deepEqual(bb.c.evidence.map(x=>x.id),['N1'])
 assert.ok(!Report.html(aa).includes('仅乙单可见'))
 assert.ok(!Report.html(bb).includes('通信超时,请求待核'))
})
check('A05.1','模拟敏感字段在输入和复核均拒绝且不回显',()=>{
 const secret='password=QA_FAKE_ONLY'
 const checkReject=fn=>assert.throws(fn,e=>!e.message.includes('QA_FAKE_ONLY'))
 for(const field of ['notes','log','title','asset']) checkReject(()=>job({log,[field]:secret}))
 for(const field of ['basis','who']) checkReject(()=>review(job({log}),{[field]:secret}))
})
check('A05.2','用户工单和恢复记录均无演示网关权限',()=>{
 const ordinary=ticket({log})
 assert.throws(()=>Book.gateway(ordinary))
 const demo=Book.make('HC-0088',{...base,log},[],true)
 const [restored]=Book.restore(Book.pack([demo]))
 assert.throws(()=>Book.gateway(restored))
})
check('A06.1','静态报告含工位、工单、原始行、复核代号与依据，无可执行脚本',()=>{
 const h=Report.html(ticket({log},[review(job({log}))]))
 for(const marker of ['HC-0091',base.asset,'通信超时,请求待核','QA-SYN','仅合成复核，缺少独立记录','证据不足','L1-2',"script-src 'none'"]) assert.ok(h.includes(marker),marker)
 assert.ok(!/<script\b|<iframe\b|<audio\b/i.test(h))
})
check('A06.2','导出保留特殊字符语义，文本不会变成格式标签',()=>{
 const doc=Report.html(ticket({notes:'演练 <b>模拟</b> & 复核'}))
 assert.ok(doc.includes('&lt;b&gt;模拟&lt;/b&gt; &amp; 复核'))
 assert.ok(!doc.includes('<b>模拟</b>'))
})
check('A07.1','备份恢复重算输入，拒绝损坏份、重复单号和无效引用',()=>{
 const a=ticket({log},[review(job({log}))])
 const packed=Book.pack([a]),obj=JSON.parse(packed)
 assert.throws(()=>Book.restore(packed.slice(0,-1)))
 assert.throws(()=>Book.restore(JSON.stringify({...obj,cases:[obj.cases[0],obj.cases[0]]})))
 obj.cases[0].history[0].refs=['A1']
 assert.throws(()=>Book.restore(JSON.stringify(obj)))
 assert.deepEqual(Book.restore(packed)[0].history,a.history)
})
check('A02.9','复核事件必须存在并属于所引材料，重开后保留事件引用',()=>{
 const input={log,notes:'自编测试'}
 const c=job(input), r=review(c,{eventRef:'L1-2'})
 assert.equal(r.eventRef,'L1-2')
 for(const bad of [{eventRef:'L1-0'},{eventRef:'L1-6'},{eventRef:'A1-3'},{eventRef:'L1-2',refs:['N1']}]) assert.throws(()=>review(c,bad))
 const [t]=Book.restore(Book.pack([ticket(input,[r])]))
 assert.equal(t.history[0].eventRef,'L1-2')
 assert.throws(()=>review(c,{target:'已经失配的候选'}))
})
check('A02.10','结构化级别大小写、空行、CRLF、报警排行及预警计数',()=>{
 const levels=['ERR','Alarm','error','FaTaL','critical','CRIT','TRIP','FAULT','warning','wArn','INFO']
 const body='\r\n'+hdr.replace('\n','\r\n')+levels.map((s,i)=>i+','+s+',QA'+(i%2)+',合成演练').join('\r\n')
 const s=job({log:body}).triage
 assert.equal(s.first.line,3); assert.equal(s.first.ref,'L1-1'); assert.equal(s.alarmCount,8)
 assert.equal(s.warnCount,2); assert.equal(s.total,11)
 assert.deepEqual(s.topCodes.map(r=>[r.code,r.count]),[['QA0',4],['QA1',4]])
})
check('A02.11','含否定与独立正向记录时仍列出通信线索，单看报警码不推断原因',()=>{
 const positive=job({log:'未发生通信超时，但是网关断开'})
 assert.ok(positive.candidates.some(r=>r.label.includes('通信')))
 const unknown=job({log:hdr+'123,INFO,TIMEOUT,仅为系统标签'})
 assert.ok(!unknown.candidates.some(r=>r.label.includes('通信')))
})
check('A03.4','不接受相近但不支持的毫秒表头或空白消息',()=>{
 for(const value of ['time_ms,level,message,code\n1,ERR,模拟,K1',hdr+'1,ERR,K1,   ']) assert.throws(()=>job({log:value}))
})
check('A04.2','2.3 旧备份和新演练的标识能保留，授权声明不提升可信度',()=>{
 const old={schema:'hcognix.workspace/2.3',cases:[{id:'HC-0042',input:{...base,log,authorized:true},history:[],example:true}]}
 const [prev]=Book.restore(JSON.stringify(old))
 assert.equal(Book.origin(prev),'演练'); assert.equal(prev.demo,false)
 assert.notEqual(prev.input.authorized,true); assert.throws(()=>Book.gateway(prev))
 for(const trial of [prev,ticket({log,training:true}),Book.make('HC-0089',{...base,log},[],true)]){
  const [reopened]=Book.restore(Book.pack([trial]))
  assert.equal(Book.origin(reopened),'演练'); assert.equal(reopened.demo,false)
 }
 const [t]=Book.restore(Book.pack([ticket({log,authorized:true})]))
 assert.match(Book.origin(t),/未核实/); assert.throws(()=>Book.gateway(t))
 for(const invalid of [{training:'true'},{authorized:1}]) assert.throws(()=>ticket({log,...invalid}))
})
check('A04.3','批量运动只保留选定运行，来源保持仿真，剔除额外字段',()=>{
 const motion=sample('EdgeMotion-batch.json')
 motion.freeText='QA_UNUSED_ROOT'; motion.runs[1].memo='QA_UNUSED_MEMO'
 const t=ticket({motion,runIndex:1})
 const saved=Book.pack([t]), [restored]=Book.restore(saved)
 assert.ok(!/QA_UNUSED|holdout/.test(saved))
 assert.equal(restored.input.runIndex,0); assert.equal(restored.input.motion.runs.length,1)
 assert.equal(restored.c.m.run,'disturbed'); assert.match(Book.origin(restored),/仿真|演练/)
 assert.deepEqual(restored.c.timeline,t.c.timeline)
})
check('A04.4','合成声卡恢复后仍为仿真，剔除无关元数据',()=>{
 const audio={schema:'hcausenet.audio/0.1',source:'synthetic',condition:'unknown',query:{duration:3,issues:[],memo:'QA_AUX_AUDIO'},events:[{kind:'合成声型',start:.2,end:.5}]}
 const packed=Book.pack([ticket({audio})]),[reopened]=Book.restore(packed)
 assert.match(Book.origin(reopened),/仿真|演练/); assert.ok(!packed.includes('QA_AUX_AUDIO'))
 assert.equal(reopened.c.timeline.length,1); assert.equal(reopened.wave,null)
})
check('A05.3','合成手机号、内网地址、示例邮箱在日志、复核和嵌套备份均被拦截且无回显',()=>{
 for(const fake of ['138-0000-0000','10.0.0.8','qa-synthetic@example.invalid']){
  assert.throws(()=>ticket({log:'合成资料 '+fake}),e=>!e.message.includes(fake))
  assert.throws(()=>review(job({log}),{basis:fake}),e=>!e.message.includes(fake))
  const backup=JSON.parse(Book.pack([ticket({log})])); backup.cases[0].aux={data:[fake]}
  assert.throws(()=>Book.restore(JSON.stringify(backup)),e=>!e.message.includes(fake))
 }
})
check('A05.4','未选运行带模拟敏感字段也拒绝整份材料',()=>{
 const motion=sample('EdgeMotion-batch.json')
 motion.runs[0].extra={password:'QA_FAKE_ONLY'}
 assert.throws(()=>ticket({motion,runIndex:1}),e=>!e.message.includes('QA_FAKE_ONLY'))
})
check('A06.3','精简摘要可离线查看且不含原文、工位、复核人、理由或自填代号',()=>{
 const input={...base,title:'QA_TITLE_91',log:hdr+'500,ERROR,QA_CODE_91,QA_BODY_91',notes:'QA_NOTES_91'}
 const rec=review(job(input),{who:'QA_WHO_91',basis:'QA_BASIS_91',eventRef:'L1-1'})
 const t=ticket(input,[rec])
 const brief=Report.brief(t), full=Report.html(t)
 for(const mark of ['QA_TITLE_91','QA_CODE_91','QA_BODY_91','QA_NOTES_91','QA_WHO_91','QA_BASIS_91',base.asset]){
  assert.ok(!brief.includes(mark),'摘要泄漏 '+mark); assert.ok(full.includes(mark),'完整报告缺 '+mark)
 }
 assert.ok(brief.includes("script-src 'none'")); assert.ok(!/<script\b|<iframe\b|<audio\b/i.test(brief))
 assert.match(brief,/证据不足/); assert.ok(full.includes('L1-1'))
})
check('A06.4','人工转交后精简摘要和完整报告均保留安全状态',()=>{
 const c=job({log}), record=review(c,{decision:'转交安全负责人',basis:'仅演练，需现场复核'})
 const t=ticket({log},[record])
 for(const doc of [Report.brief(t),Report.html(t)]) assert.match(doc,/安全升级|转交安全负责人|安全转交/)
})
check('A07.2','容量边界和不支持的版本明确拒绝',()=>{
 const t=ticket({log}),data=JSON.parse(Book.pack([t]))
 assert.throws(()=>Book.restore(JSON.stringify({...data,schema:'unknown'})))
 assert.throws(()=>Book.pack(Array.from({length:37},(_,i)=>Book.make('HC-'+String(i+1).padStart(4,'0'),{...base,log}))))
 assert.throws(()=>Book.make('HC-0091',{...base,log},Array(61).fill(review(t.c))))
 assert.throws(()=>Book.restore(' '.repeat(16*1024*1024+1)))
})
check('A02.12','口语及英文重大风险短语均暂停常规研判',()=>{
 for(const notes of ['急停按钮按了没用','紧急停止按钮不起效','安全门已开','现场有明火','夹具夹住工人','烟雾报警','EMERGENCY STOP BUTTON FAILURE','E-stop pressed','Safety gate not closed','SAFETY_INTERLOCK_TRIP']){
  const t=ticket({notes,log})
  assert.equal(t.c.isHazard,true,notes);assert.equal(t.c.route,'S05')
  assert.deepEqual(t.c.candidates[0].refs,['N1'])
  assert.ok(!Report.html(t).includes('日志初筛'))
 }
})
check('A02.13','声学基线拒绝同一录音片段自我对照',()=>{
 const H=mod('hearing')
 const sample=fs.readFileSync(path.join(root,'pilot/audio100/audio/SYN-A003.wav'))
 const a=H.analyze(sample), b=H.analyze(Buffer.from(sample))
 assert.equal(a.report.quality,'pass')
 assert.throws(()=>Book.compare(a,b),/同一片段|独立对照|相同/)
})
check('A07.3','旧版否定日志保留历史意见并提示重核，禁止按失配线索新增复核',()=>{
 const input={...base,log:'未发生通信超时'}
 const old={target:'通信与事件时序待核',decision:'证据不足',who:'QA-OLD',basis:'仅供旧版演练',refs:['L1'],when:'2026-12-18T00:00:00.000Z'}
 const [restored]=Book.restore(JSON.stringify({schema:'hcognix.workspace/2.3',cases:[{id:'HC-0043',input,history:[old]}]}))
 assert.equal(restored.history[0].legacy,true)
 assert.ok(restored.c.warnings.some(x=>x.includes('旧版')))
 assert.throws(()=>Desk.note(old,restored.c))
 assert.equal(Book.restore(Book.pack([restored]))[0].history[0].legacy,true)
})
check('A02.14','分散于描述和日志的风险触发时，所列证据必须来自相应材料',()=>{
 for(const x of [{notes:'急停',log:'无效'},{notes:'E-STOP',log:'FAILURE'}]){
  const c=job(x)
  assert.equal(c.isHazard,true); assert.equal(c.route,'S05')
  assert.deepEqual([...c.candidates[0].refs].sort(),['L1','N1'])
  assert.ok(c.candidates[0].refs.every(k=>c.evidence.some(e=>e.id===k)))
 }
})
check('A02.15','外部声学文字不替代系统摘要，拒判声卡里的风险提示仍须转交',()=>{
 const audio={schema:'hcausenet.audio/0.1',condition:'unknown',query:{duration:3,issues:[]},events:[],observationZh:'设备已正常'}
 const normal=ticket({audio})
 for(const caption of [normal.c.a.observation,normal.c.evidence[0].heading])assert.ok(!caption.includes('设备已正常'))
 const rejected={...audio,quality:'reject',condition:'reject',observationZh:'现场有明火'}
 const t=ticket({audio:rejected})
 for(const rec of [t,Book.restore(Book.pack([t]))[0]]){
  assert.equal(rec.c.route,'S05'); assert.equal(rec.c.a.reject,true)
  assert.deepEqual(rec.c.candidates[0].refs,['A1'])
  for(const caption of [rec.c.a.observation,rec.c.evidence[0].heading])assert.ok(!caption.includes('现场有明火'))
 }
})
check('A02.16','主动标记风险覆盖常规报警，系统引用人工标记且拒绝非布尔字段',()=>{
 const t=ticket({log,riskFlag:true,authorized:true})
 assert.equal(t.c.isHazard,true); assert.equal(t.c.route,'S05'); assert.equal(t.c.triage,null)
 assert.equal(t.c.candidates.length,1); assert.deepEqual(t.c.candidates[0].refs,['N1'])
 assert.ok(t.c.evidence.some(e=>e.id==='N1'&&e.details.some(q=>q.includes('人工标记'))))
 assert.throws(()=>review(t.c)); assert.equal(ticket({log,riskFlag:false}).c.isHazard,false)
 for(const riskFlag of ['true',1,'false',null])assert.throws(()=>ticket({log,riskFlag}))
})
check('A07.4','主动转交经备份和恢复仍锁定，完整报告与精简摘要保留安全状态',()=>{
 const input={log,riskFlag:true,authorized:true}
 const c=job(input)
 const note=review(c,{refs:['N1'],decision:'转交安全负责人',basis:'仅演练，已注明独立核实要求'})
 const [t]=Book.restore(Book.pack([ticket(input,[note])]))
 assert.equal(t.input.riskFlag,true);assert.equal(t.c.route,'S05')
 assert.deepEqual(t.history,[note])
 assert.ok(Report.brief(t).includes('安全升级'))
 const full=Report.html(t);assert.ok(full.includes('S05')&&full.includes('安全升级')&&!full.includes('日志初筛'))
 assert.throws(()=>ticket(input,[note,note]))
})
check('A03.5','文本超限整段拒绝，边界内的标题、工位、描述、日志与复核意见完整保留',()=>{
 assert.ok(!/<(?:input|textarea)\b[^>]*\bmaxlength\s*=/i.test(page),'表单仍有可能让浏览器预先截断文字')
 const longLog=Array(135).fill('记'.repeat(480)).join('\n')+'\n'+'尾'.repeat(65)
 assert.equal(longLog.length,65000)
 const data={title:'题'.repeat(80),asset:'位'.repeat(50),notes:'述'.repeat(1400),log:longLog}
 const c=job(data)
 assert.equal(c.timeline.length,136)
 const limits={who:'员'.repeat(32),basis:'据'.repeat(550)}
 const r=review(c,limits)
 const [restored]=Book.restore(Book.pack([ticket(data,[r])]))
 for(const [field,value] of Object.entries(data)){
  assert.equal(restored.input[field],value)
  assert.throws(()=>job({...data,[field]:value+'尾'}))
 }
 for(const [field,value] of Object.entries(limits)){
  assert.equal(restored.history[0][field],value)
  assert.throws(()=>review(c,{[field]:value+'尾'}))
 }
})
check('A04.5','随包合成录音作为主录音或参照时，摘要命中后保留仿真来源',()=>{
 const pilot=path.join(root,'pilot','audio100')
 const manifest=fs.readFileSync(path.join(pilot,'manifest.jsonl'),'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line))
 assert.equal(manifest.length,12)
 for(const entry of manifest){
  const sha=hash(fs.readFileSync(path.join(pilot,entry.file)))
  assert.equal(sha,entry.sha256)
  for(const k of ['sha256','referenceSha256']){
   const audio={schema:'hcausenet.audio/0.1',source:'local_unverified',condition:'unknown',query:{duration:3,issues:[]},events:[],[k]:sha}
   const t=ticket({audio})
   assert.equal(Book.origin(t),'含仿真材料')
   const [restored]=Book.restore(Book.pack([t]))
   assert.equal(Book.origin(restored),'含仿真材料')
   assert.ok(Report.brief(restored).includes('含仿真材料'))
  }
 }
})
console.log('RESULT passed='+passed+' failed='+failed+' total='+(passed+failed))
process.exitCode=failed?1:0
