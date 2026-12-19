'use strict'
const assert=require('node:assert/strict'),B=require('../core/book'),D=require('../core/desk'),R=require('../core/report')
const c={title:'安全门失效',asset:'SIM',log:'人工补充'}
assert.deepEqual(D.build(c).candidates[0].refs,['N1'])
const m={title:'测试',asset:'SIM',motion:require('../examples/motion/EdgeMotion-AF301.json')}
const note={who:'A',decision:D.answers[3],when:'2026-12-18T00:00:00.000Z',basis:'发现人员被困，转交。',refs:['M1']}
const t=B.make('HC-0020',m,[note],true)
assert.throws(()=>B.gateway(t))
assert.ok(!R.html(t).includes('候选研判与复核方向'))
assert.throws(()=>D.build({...m,motion:{...m.motion,token:'EXAMPLE'}}))
assert.throws(()=>D.build({...m,audio:{...require('../pilot/trial/cards/SYN-A001.json'),sha256:'fake'}}))
console.log('Edge cases OK · title-only safety reference, manual escalation, nested secrets, invalid digest')
