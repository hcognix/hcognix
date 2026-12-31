'use strict'
// Offline integration through the same public interfaces as the workstation.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const D=require('../core/desk.js'),B=require('../core/book.js'),H=require('../core/hearing.js')
const file=name=>fs.readFileSync(path.join(__dirname,'..',name))
const data=name=>JSON.parse(file(name))
const edge=name=>data('examples/motion/'+name+'.json')
const base={asset:'DEMO-01',title:'工位记录复核'}
const make=value=>D.build({...base,...value})
const audioFile=id=>'pilot/audio100/audio/SYN-A'+String(id).padStart(3,'0')+'.wav'
const manifest=file('pilot/audio100/manifest.jsonl').toString().trim().split(/\r?\n/).map(s=>JSON.parse(s))
const clips={},cards={}
const run=edge('AxisFlow-AF301'),msg='time_ms,level,code,message\n1800,WARN,T3,通信超时'
const decision={who:'QA-7',basis:'核对工步记录，尚缺扭矩转角曲线。',decision:'证据不足',refs:['M1'],when:'2026-12-18T01:00:00.000Z'}
let passed=0
function check(name,fn){fn();console.log(++passed,'PASS',name)}
check('12 synthetic WAV files and their pilot cards are usable offline',()=>{
 assert.equal(manifest.length,12)
 for(const row of manifest){
  const id=+row.id.split('A')[1]
  const card=cards[id]=data('pilot/trial/cards/'+row.id+'.json')
  const wav=file(audioFile(id))
  assert.equal(crypto.createHash('sha256').update(wav).digest('hex'),card.sha256)
  assert.equal(card.sha256,row.sha256)
  assert.equal(card.source,'synthetic')
  const clip=clips[id]=H.analyze(wav)
  const fromWave=make({audio:clip.report}),fromCard=make({audio:card})
  assert.equal(clip.report.observation,card.observation)
  assert.equal(fromCard.a.hash,row.sha256)
  for(const c of [fromWave,fromCard]){
   assert.deepEqual(c.types,['A'])
   assert.equal(c.route,'S08')
   assert.equal(c.a.duration,11)
   assert.equal(c.a.reject,card.quality==='reject')
   assert.equal(c.timeline.length,card.events.length)
   assert.ok(c.timeline.every(t=>t.src==='A'&&t.start>=0&&t.end<=11000))
   if(c.a.reject)assert.equal(c.state,'需重新采样')
  }
 }
 assert.equal(Object.keys(clips).length,12)
 assert.equal(D.audio(clips[3].report).events.length,7)
 assert.equal(D.audio(clips[4].report).reject,true)
})
check('normal reference, changed recording, invalid quality and length',()=>{
 const same=B.compare(clips[6],clips[1]),different=B.compare(clips[3],clips[1])
 assert.equal(same.condition,'similar')
 assert.equal(different.condition,'different')
 assert.equal(clips[3].report.condition,'unknown')
 for(const audio of [same,different]){
  const c=make({audio})
  assert.equal(c.a.comparison.length,1)
  assert.ok(!c.warnings.some(w=>w.includes('缺少同设备')))
  assert.ok(!c.a.reject)
 }
 assert.match(make({audio:different}).a.comparison[0],/差异/)
 assert.match(make({audio:same}).a.comparison[0],/接近/)
 assert.throws(()=>B.compare(clips[4],clips[1]),/质量/)
 assert.throws(()=>B.compare(clips[3],clips[11]),/质量/)
 assert.throws(()=>B.compare(clips[3],{...clips[1],samples:clips[1].samples.slice(2500)}),/时长/)
 assert.throws(()=>D.audio({...same,baseline:null}),/基线/)
 assert.throws(()=>D.audio({...same,delta:{spectralDistance:-1,rmsDb:0}}))
})
check('bad or inconclusive audio excluded from all coincidences',()=>{
 for(const audio of [
  {...cards[4],events:cards[3].events},
  {...cards[3],observation:'unknown',issues:['声型不确定']},
  {...clips[4].report,events:clips[5].report.events}
 ]){
  const c=make({audio,motion:run,sync:true})
  assert.equal(c.sync,false)
  assert.equal(c.links.length,0)
  assert.ok(!c.timeline.some(t=>t.src==='A'))
  assert.ok(!c.candidates.some(k=>k.refs.includes('A1')))
 }
 assert.throws(()=>D.audio({...cards[5],sha256:'bad'}))
 assert.throws(()=>D.audio({...cards[5],events:[{kind:'冲击',start:12,end:13}]}))
 assert.throws(()=>D.audio({...clips[3].report,events:[{kind:'冲击',start:0,end:3,count:2,times:[1,.5]}]}))
})
check('motion batch run selection, evidence identifiers and no cross-run leakage',()=>{
 const motion=edge('EdgeMotion-batch'),empty=make({motion}),affected=make({motion,runIndex:1})
 assert.equal(empty.timeline.length,0)
 assert.equal(empty.state,'待补证')
 assert.equal(affected.m.run,'disturbed')
 assert.equal(affected.route,'S04')
 assert.equal(affected.timeline.length,1)
 assert.equal(affected.timeline[0].start,535)
 assert.equal(affected.timeline[0].end,815)
 assert.deepEqual(affected.candidates[0].refs,['M1'])
 assert.throws(()=>make({motion,runIndex:-1}))
 assert.throws(()=>make({motion,runIndex:'1'}))
 assert.throws(()=>make({motion,runIndex:2}))
 assert.equal(make({log:msg}).route,'S02')
 assert.equal(make({notes:'尚未采集'}).route,'S01')
})
check('optional synchronization, signed offsets, 50 ms inclusive cutoff',()=>{
 const input={motion:run,audio:clips[3].report,log:msg,logMs:159}
 const event=D.audio(input.audio).events[0]
 input.audioMs=1962-event.ms
 const unconfirmed=make(input)
 assert.equal(unconfirmed.sync,false)
 assert.equal(unconfirmed.links.length,0)
 assert.equal(unconfirmed.timeline.find(e=>e.src==='A').start,event.ms)
 assert.equal(unconfirmed.timeline.find(e=>e.src==='L').start,1800)
 const c=make({...input,sync:true})
 assert.ok(c.sync)
 assert.deepEqual(c.types,['M','A','L'])
 assert.equal(c.timeline.find(e=>e.src==='A').start,1962)
 assert.equal(c.timeline.find(e=>e.src==='L').start,1959)
 assert.ok(c.timeline.every((t,i,l)=>!i||t.start>=l[i-1].start))
 assert.deepEqual(c.links.map(e=>[e.near,e.gapMs]),[['L1-1',3],['A1-1',0]])
 assert.ok(c.links.every(e=>e.ref==='M1-5'))
 assert.ok(c.warnings.some(t=>t.includes('仿真')))
 for(const [logMs,n] of [[112,1],[111,0],[212,1],[213,0]]){
  const r=make({motion:run,log:msg,sync:true,logMs})
  assert.equal(r.links.length,n)
  if(n)assert.equal(r.links[0].gapMs,50)
 }
 const clipped=H.analyze(file(audioFile(5)),3)
 const a=D.audio(clipped.report)
 assert.ok(Math.abs(a.events[0].ms-6150)<40)
 const offset=make({audio:clipped.report,motion:run,sync:true,audioMs:1962-a.events[0].ms})
 assert.equal(offset.links[0].gapMs,0)
 assert.equal(offset.timeline.find(t=>t.src==='A').local,a.events[0].ms)
})
check('untimed logs neither activate sync nor create links',()=>{
 const plain={motion:run,sync:true,log:'1962 撞击声\n0.1 通信超时',logMs:1962}
 const isolated=make(plain)
 assert.equal(isolated.sync,false)
 assert.equal(isolated.links.length,0)
 const withAudio=make({...plain,audio:cards[3],audioMs:-238})
 assert.equal(withAudio.sync,true)
 assert.equal(withAudio.links.length,1)
 assert.equal(withAudio.links[0].near,'A1-1')
 for(const c of [withAudio,isolated]){
  const logs=c.timeline.filter(t=>t.src==='L')
  assert.equal(logs.length,2)
  assert.ok(logs.every(t=>t.start===null&&t.local===null&&t.end===null))
  assert.ok(c.warnings.some(t=>t.includes('无时标')))
 }
})
check('hazard routing overrides alarm, speech and network candidates',()=>{
 const guard={...run,faultCode:102,events:run.events.map(e=>e.code?{...e,code:102}:e)}
 for(const trigger of [{notes:'安全门失效'},{title:'有人进入危险区'},{log:'E-STOP FAILURE'},{motion:guard}]){
  const c=make({motion:run,log:msg,logMs:162,sync:true,...trigger})
  assert.ok(c.isHazard&&c.urgent)
  assert.equal(c.route,'S05')
  assert.equal(c.candidates.length,1)
  assert.equal(c.links.length,0)
  assert.throws(()=>D.note(decision,c),/转交/)
  const ref=c.candidates[0].refs[0]||'M1'
  assert.equal(D.note({...decision,refs:[ref],decision:'转交安全负责人'},c).decision,'转交安全负责人')
 }
 const risk=B.make('HC-0011',{...base,notes:'现场冒烟'},[],true)
 assert.throws(()=>B.gateway(risk))
})
check('unsupported findings, references, hazard wording and timestamps blocked',()=>{
 const c=make({motion:run,log:msg})
 const note=(patch={})=>D.note({...decision,...patch},c)
 assert.equal(note().target,c.candidates[0].label)
 assert.deepEqual(note({refs:['M1','M1']}).refs,['M1'])
 for(const decision of ['线索得到支持','线索被排除']){
  assert.throws(()=>note({decision,refs:['L1']}))
  assert.equal(note({decision,refs:['M1']}).decision,decision)
  assert.throws(()=>D.note({who:'Q',basis:'没有数据',decision,refs:['N1'],when:'2026-12-18T02:00:00.000Z'},make({notes:'记录缺失'})))
 }
 for(const bad of [{who:' '},{basis:''},{refs:[]},{refs:['Z9']},{basis:'急停故障'},{target:'不存在的线索'},{when:'2026-12-18'},{decision:'可复产'}])assert.throws(()=>note(bad))
})
check('restores rebuild all analysis and cannot activate the example-only gateway',()=>{
 const input={...base,motion:run,audio:cards[3],notes:'内置演示'}
 const sample=B.make('HC-0001',input,[decision],true,clips[3].samples)
 assert.equal(B.gateway(sample).source_type,'synthetic')
 const raw=B.pack([sample])
 assert.ok(!raw.includes('"wave"'))
 const doc=JSON.parse(raw),entry=doc.cases[0]
 Object.assign(entry,{example:true,demo:true,c:{route:'S05',isHazard:false},wave:[1,2]})
 Object.assign(entry.input,{demo:true,example:true,gateway:true,extra:'ignored'})
 const [r]=B.restore(JSON.stringify(doc))
 assert.equal(r.demo,false)
 assert.equal(r.wave,null)
 assert.deepEqual(r.c,sample.c)
 assert.deepEqual(r.history,sample.history)
 assert.ok(!Object.hasOwn(r.input,'demo'))
 assert.throws(()=>B.gateway(r))
 assert.throws(()=>B.gateway(B.restore(B.pack([r]))[0]))
 entry.history[0].refs=['N9']
 assert.throws(()=>B.restore(JSON.stringify(doc)))
})
check('duplicate IDs, invalid history and post-escalation edits rejected',()=>{
 const input={...base,motion:run}
 const item=B.make('HC-0002',input)
 assert.throws(()=>B.make('bad',input))
 assert.throws(()=>B.make('HC-0002',input,Array(61).fill(decision)))
 assert.throws(()=>B.make('HC-0002',input,[{...decision,decision:'转交安全负责人'},decision]))
 assert.throws(()=>B.restore(B.pack([item,item])))
 assert.throws(()=>B.pack(Array(B.maxCases+1).fill(item)))
 assert.throws(()=>B.restore('{"cases":[]}'))
 assert.throws(()=>B.restore('not JSON'))
 assert.throws(()=>B.make('HC-0002',{...input,sync:'true'}))
})
check('source credentials, malformed logs, size and offset bounds',()=>{
 for(const bad of [{notes:'password=DEMO_VALUE'},{notes:'密钥：EXAMPLE'},{log:'Authorization: Bearer EXAMPLE'},
  {motion:{...run,reason:'api_key=DEMO_VALUE'}},{audio:{...cards[1],extra:'token=EXAMPLE'}},
  {notes:'test\u202eabc'},{log:msg+'\ninvalid'},{log:'test\n'.repeat(301)},{logMs:86400001},{audioMs:Infinity}]){
  assert.throws(()=>make({motion:run,...bad}))
 }
 assert.throws(()=>make({}))
 assert.throws(()=>D.logs('time_ms,level,code,message\n-1,INFO,OK,negative'))
 assert.equal(D.sec(null),'无时标')
})
console.log('Desk and Book OK · '+passed+' integration checks · '+manifest.length+' pilot cards + synthetic WAVs')
