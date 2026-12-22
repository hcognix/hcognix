'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const {createHash} = require('node:crypto')
const Hearing = require('../core/hearing.js')
const Wave = require('../core/wav.js')
const pilot = path.join(__dirname,'../pilot/audio100')
const read = file => fs.readFileSync(path.join(pilot,file))
const rows = file => read(file).toString('utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line))
const manifest = rows('manifest.jsonl')
assert.equal(manifest.length,12)
const predictions = new Map()
for(const entry of manifest){
  assert.equal(entry.source,'synthetic')
  assert.equal(entry.split,'smoke_only')
  const wav = read(entry.file)
  assert.equal(createHash('sha256').update(wav).digest('hex'),entry.sha256)
  const {samples,report} = Hearing.analyze(wav)
  assert.ok(samples instanceof Float32Array)
  assert.equal(samples.length,176000)
  assert.equal(report.schema,'hcausenet.audio/0.1')
  assert.equal(report.sampleRate,16000)
  assert.equal(report.offsetSec,0)
  assert.equal(report.query.duration,11)
  assert.ok(report.observationZh)
  assert.equal(report.condition,report.quality==='reject'?'reject':'unknown')
  assert.deepEqual(JSON.parse(JSON.stringify(report)),report)
  for(const event of report.events){
    assert.ok(event.kind&&event.start>=0&&event.start<=event.end&&event.end<=11)
  }
  predictions.set(entry.id,report)
}
assert.equal(predictions.size,manifest.length)
// Load the answer file only after producing all predictions.
const key = new Map(rows('synthetic_key.jsonl').map(row=>[row.id,row]))
assert.equal(key.size,predictions.size)
const timing = {impulse:[],change:[]}
let matches=0, qualityMatches=0
for(const [id,result] of predictions){
  const expected = key.get(id)
  assert.ok(expected)
  if(result.observation===expected.observation)matches++
  else console.error(id,result.observation,'expected',expected.observation)
  if(result.quality===(expected.quality==='pass'?'pass':'reject'))qualityMatches++
  if(expected.event_times_s.length){
    const hits=result.events.flatMap(event=>event.times||[])
    assert.equal(hits.length,expected.event_times_s.length,id)
    assert.equal(result.query.impacts,hits.length,id)
    hits.forEach((t,j)=>timing.impulse.push(Math.abs(t-expected.event_times_s[j])))
  }else if(expected.change_start_s!=null){
    assert.equal(result.events.length,1,id)
    timing.change.push(Math.abs(result.events[0].start-expected.change_start_s))
  }else assert.deepEqual(result.events,[],id)
}
const summary = values => ({n:values.length,maxErrorMs:Math.round(Math.max(...values)*1000)})
console.log(JSON.stringify({syntheticOnly:true,n:key.size,matches,qualityMatches,
  impulses:summary(timing.impulse),changes:summary(timing.change)}))
assert.equal(matches,key.size)
assert.equal(qualityMatches,key.size)
assert.ok(timing.impulse.length===16&&Math.max(...timing.impulse)<.03)
assert.ok(timing.change.length===4&&Math.max(...timing.change)<.22)

function make(seconds,rate,fn){
  const samples = new Float32Array(Math.round(seconds*rate))
  if(fn)for(let i=0;i<samples.length;i++)samples[i]=fn(i/rate,i)
  return Wave.encode(samples,rate)
}
for (const value of [0,.002,.7]){
  const {report:r}=Hearing.analyze(make(3,16000,()=>value))
  assert.equal(r.quality,'reject')
  assert.equal(r.observation,'unusable')
  assert.ok(r.query.issues.length)
  assert.deepEqual(r.events,[])
}
// Clipping before the low-pass filter should still cause rejection.
const clipped = Hearing.analyze(make(3,48000,(_,i)=>i%2?1:-1)).report
assert.equal(clipped.quality,'reject')
assert.equal(clipped.observation,'clipped')
assert.deepEqual(clipped.events,[])
const long = make(120,8000,t=>t<117?0:.2*Math.sin(2*Math.PI*1310*t))
assert.equal(Hearing.analyze(long).samples.length,11*16000)
const {samples,report:r} = Hearing.analyze(long,117)
assert.equal(samples.length,3*16000)
assert.equal(r.inputRate,8000)
assert.equal(r.sourceDurationSec,120)
assert.equal(r.offsetSec,117)
assert.equal(r.events.length,1)
assert.equal(r.observation,'narrow_tone')
assert.ok(r.events[0].start>=0&&r.events[0].end<=3)
assert.ok(Math.abs(r.events[0].hz-1310)<16)
for(const start of [NaN,Infinity,-1,'1',117.1])assert.throws(()=>Hearing.analyze(long,start))
assert.throws(()=>Hearing.analyze(make(2.99,16000)))
assert.throws(()=>Hearing.analyze(Buffer.from('invalid')))
assert.throws(()=>Hearing.analyze(read(manifest[0].file).subarray(0,-1)))
const tail = make(16,48000,t=>.02*Math.sin(2*Math.PI*110*t)+(t>=9&&t<9.02?.44*Math.sin(2*Math.PI*980*t):0))
const selected=Hearing.analyze(tail,4.5)
assert.equal(selected.report.observation,'single_impulse')
assert.equal(selected.report.offsetSec,4.5)
assert.ok(Math.abs(selected.report.events[0].start-4.5)<.03)
// Simulate classic browser scripts, without require/module. No network or DOM.
const sandbox=vm.createContext({wav:Buffer.from(tail)})
for(const name of ['signal-engine','acoustic','wav','hearing']){
  const src=fs.readFileSync(path.join(__dirname,'../core',name+'.js'),'utf8')
  vm.runInContext(src,sandbox,{filename:name+'.js'})
}
const browser=vm.runInContext('JSON.stringify(Hearing.analyze(wav,4.5).report)',sandbox)
assert.equal(browser,JSON.stringify(selected.report))
console.log('Hearing boundary, offset, quality, resampling and classic JS checks passed.')
