'use strict'
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const Desk=require('../core/desk.js'),ReviewDoc=require('../core/report.js')
function read(name){return JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/motion',name),'utf-8'))}
const base={asset:'XYZ-001',title:'模拟工单'}
const c=Desk.build({...base,motion:read('AxisFlow-AF301.json')})
let n=0
function test(name,run){run();console.log(++n,'PASS',name)}
function note(workorder=c,extra={}){
 return Desk.note({who:'QA',basis:'检查原始记录，尚缺独立证据。',decision:'证据不足',refs:[workorder.evidence[0].id],when:'2026-12-18T00:00:00.000Z',...extra},workorder)
}
function sheet(o={}){
 const output=ReviewDoc.html({id:'HC-0001',c,demo:true,...o})
 assert.ok(output.startsWith('<!doctype html>'))
 assert.ok(output.includes("script-src 'none'"))
 assert.ok(!/<script|<iframe|javascript:|<embed|<audio |<video |<img /i.test(output))
 assert.ok(!output.includes('undefined'))
 return output
}
test('browser-free static alarm report',()=>{
 const s=sheet()
 for(let t of ['HC-0001','AF301','1962 ms','演示工单','最大跟随误差','M1-1','暂无人工意见'])assert.ok(s.includes(t),t)
})
test('feedback report labels residual correctly',()=>{
 const s=sheet({c:Desk.build({...base,motion:read('EdgeMotion-disturbed.json')})})
 assert.ok(s.includes('峰值残差 mm')&&s.includes('535 – 815 ms'))
})
test('cross-source times include source offsets only when confirmed',()=>{
 const input={...base,motion:read('AxisFlow-AF301.json'),log:'time_ms,level,code,message\n1800,WARN,T3,超时',logMs:159}
 const s=sheet({c:Desk.build(input)})
 assert.ok(s.includes('1800 ms')&&!s.includes('1959 ms')&&s.includes('未确认跨源对时'))
 const y=sheet({c:Desk.build({...input,sync:true})})
 assert.ok(y.includes('1959 ms')&&y.includes('1800 ms')&&y.includes('3 ms')&&y.includes('L1-1')&&y.includes('时间接近不证明因果'))
})
test('target and review history are retained',()=>{
 const a=note(),b=note(c,{who:'复核乙',decision:'线索得到支持'})
 const s=sheet({history:[a,b]})
 assert.ok(s.includes('复核对象')&&s.includes(b.target)&&s.includes('复核乙')&&s.includes('线索得到支持'))
})
test('manual safety escalation',()=>{
 const x=Desk.build({...base,notes:'急停失效'})
 const result=sheet({c:x,history:[note(x,{decision:'转交安全负责人'})]})
 assert.ok(result.includes('安全升级')&&result.includes('安全转交依据'))
})
test('all imported text and history is escaped',()=>{
 const evil='</style><script>bad()</script><img src=x> & "'
 const x=Desk.build({asset:evil,title:evil,notes:evil,log:evil})
 const result=sheet({id:evil,c:x,history:[{...note(x),target:evil,basis:evil,who:evil}]})
 assert.ok(result.includes('&lt;script&gt;')&&result.includes('&amp;')&&!result.includes(evil))
})
test('waveform only, no sound or base64 retained',()=>{
 const audio={schema:'hcausenet.audio/0.1',condition:'unknown',offsetSec:.2,query:{duration:3,issues:[]},events:[{start:.7,end:.8,kind:'单次冲击'}]}
 const x=Desk.build({...base,audio})
 const wave=Float32Array.from({length:48000},(_,i)=>Math.sin(i/10))
 const s=sheet({c:x,wave})
 assert.ok(s.includes('900 – 1000 ms')&&s.includes('3200 ms')&&s.includes('<svg ')&&!s.includes('base64'))
 assert.ok(!sheet({c:x,wave:null}).includes('<svg'))
 wave[9]=NaN
 assert.ok(!sheet({c:x,wave}).includes('<svg'))
})
test('low quality audio reports refusal and omits candidates',()=>{
 const audio={schema:'hcausenet.audio/0.1',condition:'reject',query:{duration:3,issues:['削波过多']},events:[{start:1,end:2,kind:'不应显示'}]}
 const s=sheet({c:Desk.build({...base,audio})})
 assert.ok(s.includes('削波过多')&&s.includes('不参与判断')&&!s.includes('不应显示'))
})
test('untimed notes-only record',()=>{
 const s=sheet({demo:false,c:Desk.build({...base,notes:'只凭口述，待补证'})})
 assert.ok(s.includes('暂无可列出')&&s.includes('本地复核')&&!s.includes('演示工单'))
})
