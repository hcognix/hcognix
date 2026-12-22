'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const Motion=require('../core/motion.js')
const browser=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../core/motion.js'),'utf8')+'\nMotion')
const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/motion/'+name+'.json'),'utf8'))
const af='AxisFlow-AF301',slip='EdgeMotion-AF301',dist='EdgeMotion-disturbed',batch='EdgeMotion-batch',station='EdgeMotion-batch-station'
let runs=0,rejected=0
for(const name of [af,slip,dist,batch,station]){
 const d=read(name),before=JSON.stringify(d),rows=Motion.read(d)
 assert.equal(JSON.stringify(rows),JSON.stringify(browser.read(d)))
 assert.equal(JSON.stringify(d),before)
 for(const r of rows){
  ++runs
  let previous=-1
  assert.ok(r.metrics.length>0&&r.gaps.length>0)
  assert.equal(r.source,'simulation')
  for(const e of r.events){
   assert.ok(e.ms>=previous&&e.ms<=e.endMs&&e.endMs<=r.durationMs)
   previous=e.ms
  }
 }
}
const [a]=Motion.read(read(af)),[s]=Motion.read(read(slip)),[b,g,f]=Motion.read(read(station))
for(const r of [a,s,b]){
 const alarms=r.events.filter(e=>e.kind==='alarm')
 assert.equal(alarms.length,1)
 assert.deepEqual([alarms[0].code,alarms[0].step,alarms[0].ms],[301,4,1962])
 assert.ok(!r.events.some(e=>e.kind==='status'||e.kind==='residual'))
 assert.equal(r.durationMs,1962)
}
assert.equal(a.metrics[0].rmseMm,null)
assert.ok(a.events.every(e=>e.ms===e.endMs))
assert.equal(b.events[0].endMs,300)
assert.match(s.events[0].text,/0\.552 N·m/)
assert.equal(g.metrics[0].beyond,1016)
assert.equal(g.events.find(e=>e.kind==='range').ms,4812)
assert.ok(f.events.some(e=>e.code===201))
assert.equal(f.events.filter(e=>e.kind==='residual').length,2)
const [h,x]=Motion.read(read(batch)),[y]=Motion.read(read(dist))
assert.equal(h.events.length,0)
assert.equal(x.events[0].ms,535)
assert.equal(x.events[0].endMs,815)
assert.deepEqual(x.events,y.events)
assert.equal(x.metrics[0].axis,'X')
assert.ok(x.metrics[0].peakMm>0.26&&x.metrics[0].peakMm<0.27)
// Simulate flagged range, overlapping across axes. Summary counts frames once.
const u=read(dist)
u.source='bench_unverified'
for(const axis of u.axes){
 axis.statusEvents=[{first:0,last:1,peakAt:0,peak:0x80000000}]
 axis.statusCount=2
 axis.nonzeroStatus=3
 axis.ranges=[{first:1,last:1,peakAt:1,peak:.125}]
 axis.beyond=1
}
u.axes[1].excessSpeed=4
u.summary.flags=2
u.summary.outsideFrames=1
const [v]=Motion.read(u)
assert.equal(v.source,'bench_unverified')
assert.equal(v.events.filter(e=>e.kind==='status'&&e.text.includes('0x80000000')).length,2)
assert.equal(v.events.filter(e=>e.kind==='range').length,2)
assert.ok(v.gaps.some(t=>t.includes('未命中掩码')))
assert.equal(v.metrics[1].speedExcess,4)
const edge=read(batch)
edge.runs[0].axes['2'].nonzero_status_samples=1
edge.runs[0].events.push({kind:'status',run:'holdout',axis_id:'2',axis:'Y',first:1,last:1,start_s:.005,end_s:.005,frame_count:1,start_step:null,end_step:null,status:'0x00000008',labels:'<script>不可输出</script>'})
const [status]=Motion.read(edge)
assert.equal(status.events[0].kind,'status')
assert.ok(!JSON.stringify(status).includes('script'))
const unsafe=read(af)
unsafe.reason=unsafe.events[0].msg='<img src=x onerror=alert(1)>'
assert.ok(!JSON.stringify(Motion.read(unsafe)).includes('<img'))
function bad(name,mutate){
 const d=read(name)
 mutate(d)
 assert.throws(()=>Motion.read(d),/运动记录/)
 ++rejected
}
for(const name of [af,slip,dist,batch,station])bad(name,d=>delete d.schema)
bad(af,d=>d.faultCode=102)
bad(af,d=>d.events.pop())
bad(af,d=>d.step=5)
bad(af,d=>d.finished=2)
bad(af,d=>d.maxErrorMm[2]=NaN)
bad(af,d=>d.source='bench_unverified')
bad(af,d=>d.events[1].t=9999)
bad(slip,d=>d.summary.station[0].step=0)
bad(slip,d=>d.summary.station.push(d.summary.station[0]))
bad(slip,d=>d.axes.pop())
bad(slip,d=>d.axes[0].statusEvents[0].peak=2)
bad(dist,d=>d.asset='<svg/>')
bad(dist,d=>d.run='foo\nbar')
bad(dist,d=>d.units.time='ms')
bad(dist,d=>d.axes[0].peak='0.1')
bad(dist,d=>d.axes[0].intervals[0].last=d.n)
bad(dist,d=>d.axes[0].intervals[0].peak=-1)
bad(dist,d=>d.axes[0].intervals=Array(2049).fill(d.axes[0].intervals[0]))
bad(dist,d=>d.summary.problems++)
bad(batch,d=>d.runs[1].events[0].start_s=.06)
bad(batch,d=>d.runs[1].events[0].peak_s=.537)
bad(batch,d=>d.runs.push(d.runs[1]))
bad(batch,d=>d.runs[1].hardware_validated=true)
bad(batch,d=>d.runs[1].model_sha256='bad')
bad(batch,d=>d.runs[1].events=[])
bad(batch,d=>d.runs[1].events[0].kind='__proto__')
bad(station,d=>d.runs[0].steps[1].step=10)
bad(station,d=>d.runs[2].station_fault_frames=0)
bad(station,d=>d.runs[1].axes['1'].beyond_calibration--)
console.log('Motion OK · '+runs+' runs · '+rejected+' invalid inputs rejected · Node + browser VM')
