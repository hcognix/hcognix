'use strict'
// Text-only summaries over validated Desk.logs records. Source order never changes.
const LogTriage=(()=>{
 const alarms=new Set(['ERROR','ERR','ALARM','FAULT','FATAL','CRITICAL','CRIT','TRIP'])
 const warnings=new Set(['WARN','WARNING'])
 function analyze(rows){
  if(!rows.length)return null
  const structured=rows[0].ms!==null
  const seen=new Map(),frequency=new Map()
  let alarmCount=0,warnCount=0,duplicateCount=0,reverseCount=0,firstAt=-1
  let duplicate=null,reverse=null
  for(const [i,row] of rows.entries()){
   const key=structured?JSON.stringify([row.ms,row.level,row.code,row.message]):row.text
   if(seen.has(key)){
    duplicateCount++
    duplicate??=[seen.get(key),row.line]
   }else seen.set(key,row.line)
   if(!structured)continue
   if(i>0&&row.ms<rows[i-1].ms){
    reverseCount++
    reverse??=[rows[i-1].line,row.line]
   }
   if(warnings.has(row.level))warnCount++
   if(!alarms.has(row.level))continue
   if(firstAt<0)firstAt=i
   alarmCount++
   frequency.set(row.code,(frequency.get(row.code)||0)+1)
  }
  const first=firstAt<0?null:rows[firstAt]
  const context=first?rows.slice(Math.max(0,firstAt-1),firstAt+2):[]
  // Stable sort resolves equal counts by the position of the first occurrence.
  const topCodes=Array.from(frequency,([code,count])=>({code,count})).sort((a,b)=>b.count-a.count).slice(0,5)
  const summary=first?
   '按原文顺序，首条报警为 '+first.ref+'（第 '+first.line+' 行，原始 '+first.ms+' ms），共 '+alarmCount+' 条报警、'+warnCount+' 条预警。':
   structured?'未匹配明确报警级别，预警 '+warnCount+' 条，设备状态待核实。':
   '普通文本保留原行序，未推断时间、级别或报警码。'
  const issues=[]
  if(reverse)issues.push('日志时标有 '+reverseCount+' 处倒序，首处在第 '+reverse[0]+'、'+reverse[1]+' 行。请核实采集顺序和时钟，原文靠前的记录未必在时间上更早。')
  if(duplicate)issues.push('发现 '+duplicateCount+' 条重复记录，首对在第 '+duplicate[0]+'、'+duplicate[1]+' 行。统计保留重复行，条数不能直接视为故障次数。')
  return {structured,total:rows.length,alarmCount,warnCount,duplicateCount,reverseCount,first,context,topCodes,summary,issues}
 }
 // Only examine the message. A vendor code, e.g. TIMEOUT, has no portable meaning.
 // These patterns are review cues, not an NLP classifier. Split contrasts so a
 // negated clause cannot suppress a separate positive observation.
 function communication(row){
  const parts=row.message.normalize('NFKC').split(/[，,;；。!?！？]|\.\s+|但(?:是)?|然而|随后|而后|\b(?:but|however|then)\b/i)
  return parts.some(clause=>{
   if(!clause.trim())return false
   if(/(?:未|没有|并无|无(?!线)|否认|不曾|并非|不存在|排除|否定|不再|不会|不是|不代表|不应).{0,14}(?:断开|掉线|丢包|离线|超时|中断|失联|异常|失败|timeout|disconnected|link down)/i.test(clause))return false
   if(/\b(?:no|not|never|without|zero|false|none|didn't|isn't|wasn't)\b/i.test(clause))return false
   if(/(?:断开|掉线|丢包|离线|超时|中断|失联|异常|失败|timeouts?|packet loss|disconnected|link down)(?:率|数|计数|次数|状态|标志|报警|事件|故障|s| count| flag)?\s*(?:[:=为]|\bis\b)?\s*(?:0(?:\.0+)?(?![\d.])|false\b|none\b|否|无|未(?:发生|出现|检测到|发现)|不存在|已排除|设置|参数|设定|阈值|配置|时长|演练|测试|仿真)/i.test(clause))return false
   if(/(?:^|[^\d.])0(?:\.0+)?\s*%?\s*(?:丢包|超时|packet loss|timeouts?)/i.test(clause))return false
   return /(?:通讯|通信|网络|网口|链路|总线|连接|心跳|报文|网关|TCP|以太网|EtherCAT|Modbus|Profinet).{0,8}(?:超时|中断|断开|失联|离线|失败|掉线|异常)|(?:节点|设备|控制器|采集器|PLC).{0,3}(?:断开|失联|离线)|丢包|掉线|^断开$|^离线$|\b(?:disconnected|packet loss|link down|connection lost|(?:network|connection|socket|tcp|communication|heartbeat|bus|link|gateway)\s+(?:timeout|timed out|offline))\b|^timeout$/i.test(clause.trim())
  })
 }
 return Object.freeze({analyze,communication})
})()
if(typeof module!=='undefined'&&module.exports)module.exports=LogTriage
