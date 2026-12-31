'use strict'
// Local, conservative filters for a small set of identifiable formats. A pass
// never establishes permission, anonymity, or safe operating conditions.
const Guard=(()=>{
 const norm=s=>String(s).normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g,'')
 const riskyZh=/有人.{0,20}危险区|人员.{0,24}危险区|人员被困|(?:有人|人员|工人|操作员|员工)(?:受伤|被夹|被压|卷入|被困)|夹伤|夹住(?:工人|人员|操作员|员工|人|手|脚)|人员.{0,10}被夹|明火|烟雾(?:报警|警报|告警|异常)|触电|冒烟|起火|着火|火灾|失控|碰撞|急停.{0,16}(?:仍|继续|按下|动作后|停止不了|不停|未停)|(?:无法|不能|按下|已按)(?:紧急停止|急停)|(?:开门|门开|门已开).{0,14}(?:仍|继续|未停|不停|运动中|运转中)|强制(?:使能|输出)|(?:短接|解除|屏蔽|绕过|旁路|禁用|取消|跳过|跳接|屏弃|强制).{0,12}(?:防护|急停|安全|保护|联锁|互锁|光栅|限位)|(?:急停|紧急停止|安全门|防护门|安全回路|安全继电器|安全链|安全光栅|光幕|光栅|安全锁|联锁|互锁|防护信号|安全信号|防护装置).{0,10}(?:已开|按了|按下|按动|没用|不起效|失效|故障|无效|不起作用|没反应|不生效|失灵|失去|未生效|无法|断开|异常|报警|触发|丢失|失联|失常|损坏|被短接|旁路|屏蔽|绕过|禁用|解除|短接|被取消|打开|开启|未关|未闭|未锁|断路|短路|破坏|脱落|不动作|不响应|失去作用)/
 const riskyEn=/(?:emergencystop|estop|safety(?:door|guard|circuit|relay|interlock|gate)?|guard(?:door)?|interlock|lightcurtain)(?:button|switch)?(?:is|has|was)?(?:pressed|activated|engaged|notclosed|unlocked|tripp?ed|trip|fail|fault|broken|ineffective|disabled|bypass|override|notworking|tripped|open|loss|lost|disconnected|triggered|active|error|malfunction)|(?:bypass|disable|override|shortcircuit)(?:the)?(?:safety|guard|interlock|lightcurtain|estop|emergencystop)|smokedetected|firedetected|electricshock|persontrapped|personinjured/i
 const hazard=Object.freeze({test(v){
  const t=norm(v).replace(/[\s_\-‐‑‒–—:：.·]+/g,'')
  return riskyZh.test(t)||riskyEn.test(t)
 }})
 const keyName=/(?:api[_ -]?key|authorization|private[_ -]?key|密码|口令|密钥|验证码|密码串|password|passwd|pwd|passphrase|client[_ -]?secret|secret[_ -]?key|access[_ -]?key(?:[_ -]?id)?|auth[_ -]?token|(?:access|refresh|id|session)?[_ -]?token|cookie|session[_ -]?id|凭证|令牌|秘钥|口令码|secret|pin[_ -]?code|otp)$/i
 const assigned=/(?:api[_ -]?key|authorization|private[_ -]?key|密码|口令|密钥|验证码|密码串|password|passwd|pwd|passphrase|client[_ -]?secret|secret[_ -]?key|access[_ -]?key(?:[_ -]?id)?|token|cookie|session[_ -]?id|凭证|令牌|秘钥|secret|pin[_ -]?code|\botp)\s*(?:["']\s*)?(?:[:=]|为|是)\s*(?:["']\s*)?[^\s"']/i
 const credential=/(?:gh[pousr]_|github_pat_|xox[baprs]-)[a-z\d_-]{8,}|AKIA[A-Z0-9]{16}|[a-z]{1,24}:\/\/[^\s\/@:]{1,256}:[^\s\/@]{1,512}@|\bsk-[a-z\d_-]{8,}|\bbearer\s+\S+|-----BEGIN [A-Z ]{0,48}PRIVATE KEY|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/i
 const phone=/(?:^|[^a-z0-9.])(?:(?:\+?86|0086)[ \t-]?)?1[3-9]\d[ \t-]?\d{4}[ \t-]?\d{4}(?![a-z0-9]|\.\d)/i
 const email=/[a-z0-9_+.%'-]{1,64}@[a-z0-9](?:[a-z0-9.-]{0,250}[a-z0-9])?\.[a-z]{2,63}\b/i
 const privateIP=/(?:^|[^\d.])(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168|169\.254|127\.\d{1,3})\.\d{1,3}\.\d{1,3}(?!\d|\.\d)/
 const identity=/(?:^|[^a-z0-9.])[1-9]\d{5}(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[0-9x](?![a-z0-9])/i
 function rejectSecret(){throw Error('材料疑似包含凭据或口令。请在原系统移除敏感内容后重试。')}
 function rejectPrivate(){throw Error('材料疑似包含手机号、邮箱、证件号或内网 IP。请先在原系统脱敏。')}
 function safe(value){
  const t=norm(value)
  if(assigned.test(t)||credential.test(t))rejectSecret()
  if(phone.test(t)||identity.test(t)||(t.includes('@')&&email.test(t))||(t.includes('.')&&privateIP.test(t)))rejectPrivate()
  return value
 }
 // Inspect the complete submitted object, including ignored fields and other
 // batch runs, before projection. Never serialize suspicious values into errors.
 function inspect(value){
  function visit(v,depth){
   if(depth>32)throw Error('材料层级过深，请检查文件格式。')
   if(typeof v==='string'){safe(v);return}
   if(typeof v==='number'){
    if(!Number.isFinite(v))throw Error('材料数值无效。')
    if(Number.isInteger(v)&&v>=13000000000&&v<=19999999999)rejectPrivate()
    return
   }
   if(!v||typeof v!=='object')return
   if(Array.isArray(v)){for(const x of v)visit(x,depth+1);return}
   for(const k of Object.keys(v)){
    safe(k)
    const x=v[k]
    if(x!==null&&x!==undefined&&x!==''&&keyName.test(norm(k).trim()))rejectSecret()
    visit(x,depth+1)
   }
  }
  visit(value,0)
  return value
 }
 return Object.freeze({hazard,safe,inspect})
})()
if(typeof module!=='undefined')module.exports=Guard
