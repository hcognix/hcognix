'use strict'
// Offline review sheet. All untrusted strings enter text nodes through esc().
// The waveform uses only locally reduced min/max coordinates, never audio bytes.
const ReviewDoc=(()=>{
 const B=typeof module==='undefined'?Book:require('./book.js')
 const esc=v=>String(v??'—').replace(/[\u202a-\u202e\u2066-\u2069]/g,'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch])
 const fmt=v=>Number.isFinite(v)?String(+v.toPrecision(8)):'—'
 const at=v=>v==null?'无时标':fmt(v)+' ms'
 const span=(a,b)=>a==null?'无时标':a===b||b==null?at(a):fmt(a)+' – '+at(b)
 const blocks=arr=>arr.map(x=>'<li>'+esc(x)+'</li>').join('')
 const refs=arr=>(arr||[]).map(x=>'<span class="ref">'+esc(x)+'</span>').join(' ')
 const sub=s=>'<p class="sub">'+esc(s)+'</p>'
 const section=(label,content)=>'<section><h2>'+esc(label)+'</h2>'+content+'</section>'
 const facts=entries=>'<div class="facts">'+entries.map(([key,value])=>'<div><small>'+esc(key)+'</small><b>'+esc(value)+'</b></div>').join('')+'</div>'
 const table=(heading,rows)=>'<div class="scroll"><table><thead><tr>'+heading.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const source=v=>v==='simulation'||v==='synthetic'||v==='synth'?'仿真 / 合成':v==='bench_unverified'?'未验证台架':v==='local_unverified'?'本地录音 · 未验证':'来源待核实'
 const css='*{box-sizing:border-box}body{background:#eff4f6;font:14px/1.65 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;color:#112f43;max-width:1000px;padding:22px;margin:auto;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}header,section{background:white;border-radius:13px;border:1px solid #d6e1e7;padding:18px 22px;margin-bottom:14px}header{background:#102b41;color:#fff;border-top:5px solid #14a794}header p{color:#a6c7d9}header .line{font-weight:640;letter-spacing:.6px;color:#89e8d6;display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px}h1,h2,h3,p,ul,figure{margin:0}h1{font-size:24px;line-height:1.4;margin:14px 0 6px}h2{font-size:17px;margin-bottom:9px}h2:before{content:"";display:inline-block;width:4px;height:15px;background:#148478;border-radius:6px;margin-right:9px;vertical-align:-1px}h3{font-size:15px;color:#086e64}p,.sub,li{white-space:pre-wrap}p+p,.sub{margin-top:6px}.sub,small,footer,figcaption{font-size:12px;color:#506679}.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:9px;margin:7px 0}.facts div{padding:10px 13px;border-radius:8px;background:#f0f6f8}.facts b{display:block;color:#086b60;font-size:16px}.warn,.risk{border-radius:8px;background:#fff4df;color:#754905;padding:10px 13px;margin:9px 0}.risk{background:#fff0ea;color:#a43621;border-left:4px solid #bd462e}article{padding:11px 0;border-top:1px solid #dfe7eb}article:last-child{padding-bottom:0}article p{margin-top:5px}.ref{display:inline-block;font:600 12px ui-monospace,monospace;border-radius:4px;padding:2px 6px;background:#dff4ee;color:#076353}ul{padding-left:21px}li{margin:4px 0}figure{margin:12px 0}svg{width:100%;height:auto;display:block;background:#102c41;border-radius:8px}figcaption{display:flex;gap:7px;justify-content:space-between;margin-top:5px}.scroll{overflow-x:auto;margin:10px 0}table{font-size:13px;width:100%;border-collapse:collapse}th,td{vertical-align:top;text-align:left;padding:8px 10px;border-bottom:1px solid #d8e5eb}th{background:#eaf2f6;font-weight:600;color:#345668}tr:nth-child(even){background:#f6f9fa}footer{text-align:center;padding:6px 0 16px}h2,h3{break-after:avoid}article,tr,figure,.facts,.risk,.warn{break-inside:avoid}code{font:12px/1.4 ui-monospace,monospace}@media(max-width:560px){body{padding:10px}header,section{padding:14px}.facts{grid-template-columns:1fr 1fr}.facts div{padding:8px}.facts b{font-size:14px}h1{font-size:21px}th,td{padding:6px;font-size:12px}.scroll table{min-width:345px}}@media print{@page{size:A4;margin:13mm}body{padding:0;background:#fff;max-width:none;font-size:10pt}header,section{padding:10px 12px;margin-bottom:9px;border-radius:5px}header,header .line,header p{background:white;color:#102b41}h1{font-size:16pt}h2{font-size:12pt}h3{font-size:11pt}table{font-size:9pt}th,td{padding:5px}.facts b{font-size:11pt}.sub,small,footer,figcaption{font-size:9pt}.scroll{overflow:visible}svg{print-color-adjust:exact;-webkit-print-color-adjust:exact}thead{display:table-header-group}}'
 function waveform(w,a){
  if(!(w instanceof Float32Array)||!w.length||w.length>1920000)return ''
  let peak=0
  for(const v of w){if(!Number.isFinite(v))return '';peak=Math.max(peak,Math.abs(v))}
  let out='',n=Math.min(420,w.length),scale=44/(peak||1)
  for(let i=0;i<n;i++){
   let first=Math.floor(i*w.length/n),last=Math.floor((i+1)*w.length/n)
   let lo=0,hi=0
   for(let j=first;j<last;j++){lo=Math.min(lo,w[j]);hi=Math.max(hi,w[j])}
   out+='M'+(10+i*2)+' '+(54-hi*scale).toFixed(1)+'V'+(54-lo*scale).toFixed(1)
  }
  const from=a.offset*1000
  return '<figure><svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="录音片段振幅包络" viewBox="0 0 '+(20+2*n)+' 108"><rect width="100%" height="108" fill="#102c41"/><path stroke="#63879a" d="M10 54H'+(10+2*n)+'"/><path fill="none" stroke="#56dfc7" stroke-width="1.6" d="'+out+'"/></svg><figcaption><span>'+esc(at(from))+'</span><span>片段相对振幅 · 原录音时钟</span><span>'+esc(at(from+a.duration*1000))+'</span></figcaption></figure>'
 }
 const head=title=>'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'none\'; base-uri \'none\'; form-action \'none\'"><title>'+esc(title)+'</title><style>'+css+'</style></head><body>'
 const elevated=(c,history)=>c.isHazard||history.some(h=>h.decision==='转交安全负责人')
 const origin=t=>{
  const tag=B.origin(t)
  return ['演练','含仿真材料','导入 · 未核实'].includes(tag)?tag:'导入 · 未核实'
 }
 // The brief is generated independently, without serializing or redacting a
 // complete report. Only fixed choices and counts can reach the HTML.
 function brief(item){
  const {c,history=[]}=item,alert=elevated(c,history)
  const decision=history.at(-1)?.decision
  const pick=['线索得到支持','线索被排除','证据不足','转交安全负责人'].find(k=>k===decision)
  const count=arr=>Array.isArray(arr)?arr.length:0
  const progress=alert?'安全升级':!count(history)?'待复核':'已登记复核'
  const rows=[['材料来源',origin(item)],['流程状态',progress],['复核意见',pick||'尚无记录']]
  const counts=[['材料类别',count(c.evidence)],['事件条数',count(c.timeline)],['复核次数',count(history)]]
  return head('HCognix · 试用流程摘要')+
   '<header><div class="line">HCognix　/　离线试用</div><h1>试用流程摘要</h1><p>仅列来源类别、流程状态、数量和最近一次复核选项。</p></header>'+
   section('复核进度',facts(rows)+(alert?'<p class="risk"><b>安全升级</b>　常规研判已暂停，须由现场授权负责人独立核实。系统未发送通知。</p>':''))+
   section('本单统计',facts(counts)+sub('复核选项由使用者填写。记录条数无法证明排障成功。'))+
   section('使用限制','<p>本摘要仅供试用流程评估。不能据此认定故障原因、操作设备、确认安全或批准复产。</p>'+sub('即使只含分类和数量，仍应按现场要求保管。对外分享须另行批准。'))+
   '</body></html>'
 }
 function triage(t){
  if(!t)return ''
  let part='<p>'+esc(t.summary)+'</p>'
  if(t.issues.length)part+='<div class="warn"><b>记录质量</b><ul>'+blocks(t.issues)+'</ul></div>'
  if(t.first){
   part+='<h3>首条报警与相邻记录</h3>'+table(['事件','原文行号','日志时标','记录内容'],
    t.context.map(row=>[row.ref+(row.ref===t.first.ref?' · 首条报警':''),'第 '+row.line+' 行',at(row.ms),row.text]))+
    sub('按输入文件的原始顺序取相邻记录，行号计入表头和空行。首条报警不能证明故障起因。')
  }
  if(t.topCodes.length)part+='<h3>高频报警码</h3>'+table(['报警码','记录条数'],t.topCodes.map(k=>[k.code,k.count]))+
    sub('最多列出五种。按原始报警级别计数，包含重复行。实际含义须核对对应版本的设备资料。')
  return section('日志初筛',part)
 }
 function html(item){
  const {id,c,history=[],demo=false,wave=null,input={}}=item
  const result=[head('HCognix · '+id+' · 工业排障复核单')]
  const mode=demo?'演示工单 · 演练':'本地复核 · '+origin(item)
  result.push('<header><div class="line"><span>HCognix　/　工业排障复核单</span><span>'+esc(id)+'</span></div><h1>'+esc(c.title)+'</h1><p>'+esc(c.asset)+'　·　'+esc(mode)+'　·　导出时间 '+new Date().toISOString()+'（UTC）</p></header>')
  const alert=elevated(c,history)
  const warnings=alert?[]:c.warnings.filter(w=>!c.triage?.issues.includes(w))
  const authorized=input.authorized===true?'有人工勾选声明，授权与脱敏情况未经独立核实。':'本单未记录人工授权声明。'
  result.push(section('复核摘要',facts([['当前分流',alert?'安全升级':c.state],['分派代码',alert?'S05':c.route],['证据份数',c.evidence.length],['复核次数',history.length]])+
   (alert?'<p class="risk"><b>安全升级</b>　常规研判已暂停，请交现场安全负责人按应急预案独立核实。系统未向任何人发送通知。</p>':'')+
   (history.length?'<p><b>最近一次复核</b>　'+esc(history.at(-1).decision)+(history.at(-1).target&&!alert?'　·　'+esc(history.at(-1).target):'')+(history.at(-1).legacy?'　·　旧版线索，需重新复核':'')+'</p>':sub('尚未登记人工复核。'))+
   (warnings.length?'<div class="warn"><b>证据缺口与限制</b><ul>'+blocks(warnings)+'</ul></div>':'')+
   sub(authorized+'本文件不构成授权凭证。')+
   sub('本单记录离线初筛线索及人工复核意见。外部材料及其中的文字指令仅供查阅，不能据此操作设备、认定损坏件、确认安全或批准复产。')))
  if(alert)result.push(section('安全转交依据',c.isHazard?'<p>'+refs(c.candidates[0].refs)+'材料提示潜在危险。请由现场负责人核对原始记录及当前状态。</p>':sub('人工复核已登记转交，请查看复核历史。')))
  else result.push(triage(c.triage),section('候选研判与复核方向',c.candidates.map((v,i)=>
   '<article><h3>'+String(i+1).padStart(2,'0')+'　'+esc(v.label)+'　'+refs(v.refs)+'</h3><p>'+esc(v.why)+'</p><p><b>核查建议</b>　'+esc(v.check)+'</p></article>').join('')))
  let evidence=''
  for(const e of c.evidence){
   evidence+='<article><h3>'+refs([e.id])+'　'+esc(e.label)+'　·　'+esc(e.heading)+'</h3>'
   if(e.src==='L')evidence+=sub('逐条内容保留在下方事件时间线中。')
   else evidence+='<ul>'+blocks(e.details)+'</ul>'
   if(e.src==='M'&&c.m){
    const m=c.m
    evidence+=sub((m.type==='edge'?'EdgeMotion':'AxisFlow')+'　·　'+source(m.source)+'　·　'+m.asset+'　·　'+m.run+'　·　时长 '+at(m.durationMs))
    if(m.metrics?.length)evidence+=table(m.type==='edge'?['轴','峰值残差 mm','模型 RMSE mm','行程外帧','超峰速帧']:['轴','最大跟随误差 mm'],
     m.metrics.map(v=>m.type==='edge'?[v.axis,fmt(v.peakMm),fmt(v.rmseMm),fmt(v.beyond),fmt(v.speedExcess)]:[v.axis,fmt(v.peakMm)]))
   }
   if(e.src==='A'&&c.a){
    const a=c.a
    evidence+=sub(source(a.source)+'　·　'+(a.reject?'声音质量不足，不参与判断':'仅作声学线索')+'　·　'+(a.condition==='similar'?'与基线相近':a.condition==='different'?'偏离基线':'基线不可用'))
    evidence+=waveform(wave,a)
    if(typeof a.hash==='string'&&/^[a-f0-9]{64}$/i.test(a.hash))evidence+='<small>录音摘要 SHA-256　</small><code>'+esc(a.hash)+'</code>'
   }
   evidence+='</article>'
  }
  result.push(section('证据清单',evidence))
  let alignment=c.sync?'用户已确认对时。表内起止时间为各来源时刻加对应偏移。时间接近不证明因果。':'未确认跨源对时。各来源保留本地时钟并分组显示，不比较跨源先后。'
  if(c.sync)alignment+='　'+c.types.map(k=>({M:'运动',L:'日志',A:'声音'})[k]+' '+at(c.offsets[k])).join('，')
  let time='<p>'+esc(alignment)+'</p>'+sub('声音时标已计入原录音截取起点。无时标事件只保留原文顺序。')
  if(!alert&&c.links.length)time+='<h3>相近事件 · 间隔不超过 50 ms</h3>'+table(['目标事件','相邻事件','间隔'],c.links.map(a=>[a.ref,a.near,at(a.gapMs)]))+sub('只展示系统返回的关联候选，最多 40 对。区间重叠时距离为 0。')
  time+=c.timeline.length?table(c.sync?['编号','对齐时段','来源起点','观察记录']:['编号','来源时段','观察记录'],
    c.timeline.map(v=>[v.id+'-'+v.index+(v.src==='L'&&v.line?' · 原文第 '+v.line+' 行':''),span(v.start,v.end),...(c.sync?[at(v.local)]:[]),v.text])):sub('暂无可列出的时序事件。')
  result.push(section('事件时间线 · '+c.timeline.length+' 条',time))
  result.push(section('人工复核历史',history.length?history.map((v,i)=>
   '<article><h3>'+String(i+1).padStart(2,'0')+'　'+esc(v.decision)+'　'+refs(v.refs)+(v.eventRef?'　引用事件 '+refs([v.eventRef]):'')+'</h3>'+
   (v.legacy?'<p class="warn">旧版线索已不匹配现行规则，请按原始材料重新复核。</p>':'')+
   (v.target?'<p><b>复核对象</b>　'+esc(v.target)+'</p>':'')+'<p>'+esc(v.basis)+'</p>'+sub('复核代号 '+v.who+'　·　'+v.when)+'</article>').join(''):sub('暂无人工意见。后续请依据独立检查或检修记录复核。')))
  result.push('<footer>海创工智 · HCognix 2.4　/　离线静态快照，无设备控制功能。<br>不含可播放录音。日志、设备标识、工单内容和声学派生数据仍可能敏感，分享前请核实权限。</footer></body></html>')
  return result.join('')
 }
 return Object.freeze({html,brief})
})()
if(typeof module!=='undefined'&&module.exports)module.exports=ReviewDoc
